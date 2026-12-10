import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  attachmentExtensionFromMimeOrName,
  createEmptyBoardDocument,
  createFallbackBoardPng,
  extractSerpboardPreviewPng,
  packSerpboardArchive,
  SERPBOARD_EXTENSION,
  unpackSerpboardArchive,
  type SerpboardDocument,
} from '../shared/serpboard-format';

interface AssetSummaryLike {
  assetId: string;
  displayName: string;
  relativeFilePath: string;
  currentRevisionId: string;
  mediaType: string;
  byteSize: number;
  modifiedAt: string;
  availability: 'available' | 'missing';
  rating: number;
  favorite: boolean;
  deletedAt: string | null;
  managedFolderId: string | null;
  width: number | null;
  height: number | null;
  durationMs?: number | null;
}

interface FolderSummaryLike {
  folderId: string;
  parentFolderId: string | null;
  name: string;
  relativePath: string;
  directAssetCount: number;
  childFolderCount: number;
}

interface TagSummaryLike {
  tagId: string;
  name: string;
  assetCount: number;
}

interface CollectionSummaryLike {
  collectionId: string;
  parentId: string | null;
  name: string;
  assetCount: number;
}

interface SerpentPluginApiLike {
  assets: {
    search(input: {
      query: string | null;
      filters?: unknown[];
      scope?: unknown;
      limit?: number;
      offset?: number;
    }): Promise<{
      items: AssetSummaryLike[];
      total: number;
      hasMore: boolean;
    }>;
    list(input?: {
      limit?: number;
      offset?: number;
      folderId?: string;
      recursive?: boolean;
      assetIds?: readonly string[];
    }): Promise<{
      items: AssetSummaryLike[];
      total: number;
      hasMore: boolean;
    }>;
    getMetadata(assetId: string): Promise<{
      assetId: string;
      rating: number;
      favorite: boolean;
      tags: Array<{ tagId: string; name: string }>;
      version?: number;
    }>;
    setRating(assetIds: readonly string[], rating: number): Promise<unknown>;
    readContent(
      assetId: string,
      options?: { maxBytes?: number; offsetBytes?: number },
    ): Promise<{
      assetId: string;
      revisionId: string;
      byteSize: number;
      dataBase64: string;
      truncated: boolean;
      mimeType: string | null;
    }>;
    replaceContent(
      assetId: string,
      dataBase64: string,
      options?: { expectedRevisionId?: string; mimeHint?: string },
    ): Promise<{ assetId: string; revisionId: string; byteSize: number }>;
  };
  folders: {
    list(input?: { limit?: number; offset?: number }): Promise<{
      items: FolderSummaryLike[];
      total: number;
      hasMore: boolean;
    }>;
  };
  tags: {
    list(input?: { limit?: number; offset?: number }): Promise<{
      items: TagSummaryLike[];
      total: number;
      hasMore: boolean;
    }>;
    create(name: string): Promise<TagSummaryLike>;
    assign(assetIds: readonly string[], tagIds: readonly string[]): Promise<unknown>;
    remove(assetIds: readonly string[], tagIds: readonly string[]): Promise<unknown>;
  };
  collections?: {
    list(input?: { limit?: number; offset?: number }): Promise<{
      items: unknown[];
      total: number;
      hasMore: boolean;
    }>;
  };
  files: {
    import(input: {
      sourceKind: 'files';
      sourcePaths: string[];
      targetFolderId?: string;
    }): Promise<{
      status: string;
      completion?: { assets?: AssetSummaryLike[] };
    }>;
  };
  clipboard: {
    readAssets(): Promise<{
      libraryId: string;
      assets: AssetSummaryLike[];
      externalFilePaths?: string[];
    }>;
  };
  ui: {
    notify(input: { severity: 'info' | 'warning' | 'error'; message: string; title?: string }): Promise<unknown>;
    revealAsset(input: { assetId: string; openViewer?: boolean }): Promise<{ revealed: true }>;
  };
  storage: {
    get(key: string, options?: { scope?: 'library' | 'user' }): Promise<unknown | null>;
    set(key: string, value: unknown, options?: { scope?: 'library' | 'user' }): Promise<void>;
  };
  providers: {
    register(
      kind: 'thumbnail',
      provider: {
        id: string;
        compute: (
          batch: ReadonlyArray<{ assetId: string; extension: string }>,
        ) => Promise<Array<{ assetId: string; media: { mimeType: string; bytesBase64: string } }>>;
      },
    ): void;
  };
  commands: {
    register(
      id: string,
      handler: (context: { targetLibraryId: string; input?: unknown }) => unknown | Promise<unknown>,
    ): void;
  };
  events: {
    on(kind: '*', handler: (event: { kind: string; summary?: Record<string, unknown> }) => void): void;
  };
}

interface PluginSetupContextLike {
  serpent: SerpentPluginApiLike;
}

const MAX_PROVIDER_MEDIA_BYTES = 480 * 1024;
const READ_CHUNK_BYTES = 8 * 1024 * 1024;
const MAX_CACHED_BOARD_ARCHIVES = 6;
const MAX_EXTERNAL_PASTE_FILES = 500;
// The clipboard command returns one JSON payload. Bound the aggregate raw bytes
// so Base64 expansion and per-file metadata stay under the Host's 32 MiB limit.
const MAX_EMBEDDED_PASTE_BYTES = 20 * 1024 * 1024;
const MAX_EMBEDDED_IMAGE_BYTES = MAX_EMBEDDED_PASTE_BYTES;
const MAX_EMBEDDED_VIDEO_BYTES = MAX_EMBEDDED_PASTE_BYTES;
const MAX_EMBEDDED_AUDIO_BYTES = MAX_EMBEDDED_PASTE_BYTES;

type ExternalPasteSkipReason =
  | 'paste-limit'
  | 'unsupported-format'
  | 'not-a-file'
  | 'empty-file'
  | 'unreadable-file'
  | 'embedded-image-too-large'
  | 'embedded-video-too-large'
  | 'embedded-audio-too-large'
  | 'embedded-paste-budget-exceeded';

interface ExternalPasteSkip {
  fileName: string;
  reason: ExternalPasteSkipReason;
  byteSize?: number;
  limitBytes?: number;
}

function embeddedPasteLimitForMime(mimeType: string): {
  reason: ExternalPasteSkipReason;
  maxBytes: number;
} | null {
  if (mimeType.startsWith('image/')) {
    return { reason: 'embedded-image-too-large', maxBytes: MAX_EMBEDDED_IMAGE_BYTES };
  }
  if (mimeType.startsWith('video/')) {
    return { reason: 'embedded-video-too-large', maxBytes: MAX_EMBEDDED_VIDEO_BYTES };
  }
  if (mimeType.startsWith('audio/')) {
    return { reason: 'embedded-audio-too-large', maxBytes: MAX_EMBEDDED_AUDIO_BYTES };
  }
  return null;
}

const EXTERNAL_MEDIA_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
};

const unpackedAttachmentsCache = new Map<
  string,
  { revisionId: string; attachments: Map<string, Buffer> }
>();

function setCachedBoardAttachments(
  assetId: string,
  revisionId: string,
  attachments: Map<string, Buffer>,
): void {
  if (unpackedAttachmentsCache.has(assetId)) {
    unpackedAttachmentsCache.delete(assetId);
  }
  unpackedAttachmentsCache.set(assetId, { revisionId, attachments });
  if (unpackedAttachmentsCache.size > MAX_CACHED_BOARD_ARCHIVES) {
    const oldestKey = unpackedAttachmentsCache.keys().next().value;
    if (oldestKey !== undefined) {
      unpackedAttachmentsCache.delete(oldestKey);
    }
  }
}

function isMediaBoardItem(item: SerpboardDocument['items'][number]): item is Extract<
  SerpboardDocument['items'][number],
  { kind: 'image' | 'video' | 'audio' }
> {
  return item.kind === 'image' || item.kind === 'video' || item.kind === 'audio';
}

let activeEventRevision = 0;

async function readAllAssetBytes(
  serpent: SerpentPluginApiLike,
  assetId: string,
): Promise<{ buffer: Buffer; revisionId: string }> {
  const chunks: Buffer[] = [];
  let offsetBytes = 0;
  let revisionId = '';
  for (;;) {
    const part = await serpent.assets.readContent(assetId, {
      maxBytes: READ_CHUNK_BYTES,
      offsetBytes,
    });
    revisionId = part.revisionId;
    const buf = Buffer.from(part.dataBase64, 'base64');
    chunks.push(buf);
    if (!part.truncated || buf.length === 0) break;
    offsetBytes += buf.length;
  }
  return { buffer: Buffer.concat(chunks), revisionId };
}

function normalizeAssetSummary(raw: unknown): AssetSummaryLike | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const assetId = typeof record.assetId === 'string'
    ? record.assetId
    : typeof record.id === 'string'
      ? record.id
      : '';
  if (!assetId) return null;
  const relativeFilePath = typeof record.relativeFilePath === 'string' ? record.relativeFilePath : '';
  const fallbackName = relativeFilePath ? path.basename(relativeFilePath) : assetId;
  const displayName = typeof record.displayName === 'string' && record.displayName.length > 0
    ? record.displayName
    : typeof record.name === 'string' && record.name.length > 0
      ? record.name
      : fallbackName;
  const managedFolderId = typeof record.managedFolderId === 'string'
    ? record.managedFolderId
    : typeof record.folderId === 'string'
      ? record.folderId
      : null;
  const availability = record.availability === 'missing' ? 'missing' : 'available';
  return {
    assetId,
    displayName,
    relativeFilePath,
    currentRevisionId: typeof record.currentRevisionId === 'string' ? record.currentRevisionId : '',
    mediaType: typeof record.mediaType === 'string' ? record.mediaType : 'other',
    byteSize: typeof record.byteSize === 'number' && Number.isFinite(record.byteSize) ? record.byteSize : 0,
    modifiedAt: typeof record.modifiedAt === 'string' ? record.modifiedAt : '',
    availability,
    rating: typeof record.rating === 'number' && Number.isFinite(record.rating) ? record.rating : 0,
    favorite: record.favorite === true,
    deletedAt: typeof record.deletedAt === 'string' ? record.deletedAt : null,
    managedFolderId,
    width: typeof record.width === 'number' ? record.width : null,
    height: typeof record.height === 'number' ? record.height : null,
    ...(typeof record.durationMs === 'number' || record.durationMs === null
      ? { durationMs: record.durationMs as number | null }
      : {}),
  };
}

function normalizeFolders(rawItems: readonly unknown[]): FolderSummaryLike[] {
  const base: FolderSummaryLike[] = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const folderId = typeof record.folderId === 'string'
      ? record.folderId
      : typeof record.id === 'string'
        ? record.id
        : '';
    if (!folderId) continue;
    const parentFolderId = typeof record.parentFolderId === 'string'
      ? record.parentFolderId
      : typeof record.parentId === 'string'
        ? record.parentId
        : null;
    const name = typeof record.name === 'string' ? record.name : folderId;
    base.push({
      folderId,
      parentFolderId,
      name,
      relativePath: typeof record.relativePath === 'string' ? record.relativePath : '',
      directAssetCount: typeof record.directAssetCount === 'number' ? record.directAssetCount : 0,
      childFolderCount: typeof record.childFolderCount === 'number' ? record.childFolderCount : 0,
    });
  }
  const byId = new Map(base.map((folder) => [folder.folderId, folder]));
  const buildPath = (folder: FolderSummaryLike): string => {
    if (folder.relativePath) return folder.relativePath;
    const parts: string[] = [folder.name];
    let currentParentId = folder.parentFolderId;
    const seen = new Set<string>([folder.folderId]);
    while (currentParentId && !seen.has(currentParentId)) {
      seen.add(currentParentId);
      const parent = byId.get(currentParentId);
      if (!parent) break;
      parts.unshift(parent.name);
      currentParentId = parent.parentFolderId;
    }
    return parts.join('/');
  };
  return base.map((folder) => ({
    ...folder,
    relativePath: buildPath(folder),
  }));
}

function normalizeTag(raw: unknown): TagSummaryLike | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const tagId = typeof record.tagId === 'string'
    ? record.tagId
    : typeof record.id === 'string'
      ? record.id
      : '';
  if (!tagId) return null;
  return {
    tagId,
    name: typeof record.name === 'string' ? record.name : tagId,
    assetCount: typeof record.assetCount === 'number' ? record.assetCount : 0,
  };
}

function normalizeCollection(raw: unknown): CollectionSummaryLike | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const collectionId = typeof record.collectionId === 'string'
    ? record.collectionId
    : typeof record.id === 'string'
      ? record.id
      : '';
  if (!collectionId) return null;
  return {
    collectionId,
    parentId: typeof record.parentId === 'string' ? record.parentId : null,
    name: typeof record.name === 'string' ? record.name : collectionId,
    assetCount: typeof record.assetCount === 'number' ? record.assetCount : 0,
  };
}

function normalizeAssetMeta(raw: unknown, fallbackAssetId: string): {
  assetId: string;
  rating: number;
  favorite: boolean;
  tags: Array<{ tagId: string; name: string }>;
  palette?: string[];
  description?: string | null;
  author?: string | null;
  sourceUrl?: string | null;
  version?: number;
} {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawTags = Array.isArray(record.tags) ? record.tags : [];
  const tags: Array<{ tagId: string; name: string }> = [];
  for (const tag of rawTags) {
    const normalized = normalizeTag(tag);
    if (normalized) {
      tags.push({ tagId: normalized.tagId, name: normalized.name });
    }
  }
  const rawPalette = Array.isArray(record.palette)
    ? record.palette.filter((c): c is string => typeof c === 'string' && c.length > 0)
    : undefined;
  return {
    assetId: typeof record.assetId === 'string' ? record.assetId : fallbackAssetId,
    rating: typeof record.rating === 'number' ? record.rating : 0,
    favorite: record.favorite === true,
    tags,
    ...(rawPalette && rawPalette.length > 0 ? { palette: rawPalette } : {}),
    ...(typeof record.description === 'string' ? { description: record.description } : {}),
    ...(typeof record.author === 'string' ? { author: record.author } : {}),
    ...(typeof record.sourceUrl === 'string' ? { sourceUrl: record.sourceUrl } : {}),
    ...(typeof record.version === 'number' ? { version: record.version } : {}),
  };
}

async function listAllFolders(serpent: SerpentPluginApiLike): Promise<FolderSummaryLike[]> {
  const rawItems: unknown[] = [];
  let offset = 0;
  for (;;) {
    const page = await serpent.folders.list({ limit: 200, offset });
    rawItems.push(...page.items);
    if (!page.hasMore || page.items.length === 0) break;
    offset += page.items.length;
  }
  return normalizeFolders(rawItems);
}

async function listAllTags(serpent: SerpentPluginApiLike): Promise<TagSummaryLike[]> {
  const result: TagSummaryLike[] = [];
  let offset = 0;
  for (;;) {
    const page = await serpent.tags.list({ limit: 200, offset });
    for (const item of page.items) {
      const tag = normalizeTag(item);
      if (tag) result.push(tag);
    }
    if (!page.hasMore || page.items.length === 0) break;
    offset += page.items.length;
  }
  return result;
}

async function listAllCollections(serpent: SerpentPluginApiLike): Promise<CollectionSummaryLike[]> {
  if (!serpent.collections?.list) return [];
  const result: CollectionSummaryLike[] = [];
  let offset = 0;
  for (;;) {
    const page = await serpent.collections.list({ limit: 200, offset });
    for (const item of page.items) {
      const collection = normalizeCollection(item);
      if (collection) result.push(collection);
    }
    if (!page.hasMore || page.items.length === 0) break;
    offset += page.items.length;
  }
  return result;
}

function collectFolderSubtreeIds(folders: readonly FolderSummaryLike[], rootId: string): Set<string> {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parentFolderId && result.has(f.parentFolderId) && !result.has(f.folderId)) {
        result.add(f.folderId);
        changed = true;
      }
    }
  }
  return result;
}

async function importTempFileToLibrary(
  serpent: SerpentPluginApiLike,
  input: { fileName: string; bytes: Buffer; targetFolderId?: string | null },
): Promise<AssetSummaryLike> {
  const safeBaseName = path.basename(input.fileName).replace(/[\\/:*?"<>|\0]/g, '_').trim() || 'file';
  const tempDir = await mkdtemp(path.join(tmpdir(), 'serpentboard-import-'));
  const tempFile = path.join(tempDir, safeBaseName);
  try {
    await writeFile(tempFile, input.bytes);
    const result = await serpent.files.import({
      sourceKind: 'files',
      sourcePaths: [tempFile],
      ...(input.targetFolderId ? { targetFolderId: input.targetFolderId } : {}),
    });
    const imported = normalizeAssetSummary(result.completion?.assets?.[0]);
    if (!imported) {
      throw new Error(`Import completed without returning an asset (${result.status}).`);
    }
    return imported;
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function fetchLinkedAssetsById(
  serpent: SerpentPluginApiLike,
  assetIds: readonly string[],
): Promise<Record<string, AssetSummaryLike>> {
  const uniqueIds = [...new Set(assetIds)].filter((id) => id.length > 0);
  const map: Record<string, AssetSummaryLike> = {};
  for (let offset = 0; offset < uniqueIds.length; offset += 200) {
    const chunk = uniqueIds.slice(offset, offset + 200);
    const page = await serpent.assets.list({ assetIds: chunk, limit: 200 });
    for (const rawItem of page.items) {
      const item = normalizeAssetSummary(rawItem);
      if (item) map[item.assetId] = item;
    }
  }
  return map;
}

export async function setup(context: PluginSetupContextLike): Promise<void> {
  const { serpent } = context;

  serpent.events.on('*', (event) => {
    if (event.kind === 'asset.changed' || event.kind === 'library.changed' || event.kind === 'asset.imported') {
      activeEventRevision += 1;
    }
  });

  serpent.providers.register('thumbnail', {
    id: 'serpboard-thumbnail',
    async compute(batch) {
      const results: Array<{ assetId: string; media: { mimeType: string; bytesBase64: string } }> = [];
      for (const item of batch) {
        const normalizedExt = String(item.extension ?? '').replace(/^\./u, '').toLowerCase();
        if (normalizedExt !== 'serpboard') continue;
        let previewBuffer: Buffer | null = null;
        try {
          const { buffer } = await readAllAssetBytes(serpent, item.assetId);
          const extracted = extractSerpboardPreviewPng(buffer);
          if (extracted && extracted.length > 0 && extracted.length <= MAX_PROVIDER_MEDIA_BYTES) {
            previewBuffer = extracted;
          }
        } catch {
          previewBuffer = null;
        }
        const finalBuffer = previewBuffer ?? createFallbackBoardPng();
        results.push({
          assetId: item.assetId,
          media: {
            mimeType: 'image/png',
            bytesBase64: finalBuffer.toString('base64'),
          },
        });
      }
      return results;
    },
  });

  serpent.commands.register('board.list', async () => {
    const boards: AssetSummaryLike[] = [];
    let offset = 0;
    for (;;) {
      const page = await serpent.assets.search({ query: null, limit: 200, offset });
      for (const rawAsset of page.items) {
        const asset = normalizeAssetSummary(rawAsset);
        if (
          asset
          && !asset.deletedAt
          && (asset.relativeFilePath.toLowerCase().endsWith(SERPBOARD_EXTENSION)
            || asset.displayName.toLowerCase().endsWith(SERPBOARD_EXTENSION))
        ) {
          boards.push(asset);
        }
      }
      if (!page.hasMore || page.items.length === 0) break;
      offset += page.items.length;
    }
    const folders = await listAllFolders(serpent);
    boards.sort((a, b) => (b.modifiedAt || b.displayName).localeCompare(a.modifiedAt || a.displayName));
    return { boards, folders, eventRevision: activeEventRevision };
  });

  serpent.commands.register('board.create', async (ctx) => {
    const input = (ctx.input ?? {}) as { title?: string; folderId?: string | null };
    const title = (input.title ?? '').trim() || 'Untitled Board';
    const fileName = title.toLowerCase().endsWith(SERPBOARD_EXTENSION)
      ? title
      : `${title}${SERPBOARD_EXTENSION}`;
    const doc = createEmptyBoardDocument(title.replace(/\.serpboard$/iu, ''));
    const archive = packSerpboardArchive({
      document: doc,
      previewPng: createFallbackBoardPng(),
    });
    const imported = await importTempFileToLibrary(serpent, {
      fileName,
      bytes: archive,
      targetFolderId: input.folderId ?? null,
    });
    return { board: imported, document: doc };
  });

  serpent.commands.register('board.load', async (ctx) => {
    const input = (ctx.input ?? {}) as { assetId?: string };
    if (!input.assetId) throw new Error('assetId is required.');

    const [assetList, raw] = await Promise.all([
      serpent.assets.list({ assetIds: [input.assetId], limit: 1 }),
      readAllAssetBytes(serpent, input.assetId),
    ]);
    const asset = normalizeAssetSummary(assetList.items[0]);
    const unpacked = unpackSerpboardArchive(raw.buffer);
    setCachedBoardAttachments(
      input.assetId,
      raw.revisionId,
      new Map(Object.entries(unpacked.attachments)),
    );

    const linkedIds: string[] = [];
    for (const item of unpacked.document.items) {
      if (isMediaBoardItem(item) && item.source.kind === 'asset') {
        linkedIds.push(item.source.assetId);
      }
    }
    const linkedAssets = await fetchLinkedAssetsById(serpent, linkedIds);

    const attachments: Record<string, { base64: string; mimeType: string }> = {};
    for (const item of unpacked.document.items) {
      if (isMediaBoardItem(item) && item.source.kind === 'embedded') {
        const bytes = unpacked.attachments[item.source.attachmentId];
        if (bytes) {
          attachments[item.source.attachmentId] = {
            base64: bytes.toString('base64'),
            mimeType: item.source.mimeType,
          };
        }
      }
    }

    return {
      asset,
      revisionId: raw.revisionId,
      document: unpacked.document,
      attachments,
      linkedAssets,
      eventRevision: activeEventRevision,
    };
  });

  serpent.commands.register('board.save', async (ctx) => {
    const input = (ctx.input ?? {}) as {
      assetId?: string;
      expectedRevisionId?: string;
      document?: SerpboardDocument;
      keepAttachmentIds?: string[];
      newAttachments?: Record<string, { base64: string; fileName: string; mimeType: string }>;
      previewPngBase64?: string;
    };
    if (!input.assetId || !input.document) {
      throw new Error('assetId and document are required.');
    }

    const keepIds = new Set(input.keepAttachmentIds ?? []);
    const mergedAttachments: Record<string, { data: Buffer; extension: string }> = {};

    const attachmentMetaById = new Map<string, { fileName: string; mimeType: string }>();
    for (const item of input.document.items) {
      if (isMediaBoardItem(item) && item.source.kind === 'embedded') {
        attachmentMetaById.set(item.source.attachmentId, {
          fileName: item.source.fileName,
          mimeType: item.source.mimeType,
        });
      }
    }

    const nextCacheMap = new Map<string, Buffer>();
    if (keepIds.size > 0) {
      const cached = unpackedAttachmentsCache.get(input.assetId);
      let sourceAttachments: Map<string, Buffer> | null = null;
      if (cached && (!input.expectedRevisionId || cached.revisionId === input.expectedRevisionId)) {
        sourceAttachments = cached.attachments;
      } else {
        const current = await readAllAssetBytes(serpent, input.assetId);
        const existing = unpackSerpboardArchive(current.buffer);
        sourceAttachments = new Map(Object.entries(existing.attachments));
      }
      if (!sourceAttachments) {
        throw new Error('Failed to load existing embedded attachments for board save.');
      }
      for (const id of keepIds) {
        const bytes = sourceAttachments.get(id);
        if (!bytes) {
          throw new Error(`Missing existing embedded attachment during board save: ${id}`);
        }
        nextCacheMap.set(id, bytes);
        const meta = attachmentMetaById.get(id);
        mergedAttachments[id] = {
          data: bytes,
          extension: attachmentExtensionFromMimeOrName(meta?.mimeType ?? '', meta?.fileName ?? ''),
        };
      }
    }

    if (input.newAttachments) {
      for (const [id, entry] of Object.entries(input.newAttachments)) {
        const data = Buffer.from(entry.base64, 'base64');
        nextCacheMap.set(id, data);
        mergedAttachments[id] = {
          data,
          extension: attachmentExtensionFromMimeOrName(entry.mimeType, entry.fileName),
        };
      }
    }

    const docToSave: SerpboardDocument = {
      ...input.document,
      updatedAt: new Date().toISOString(),
    };

    const previewPng = input.previewPngBase64
      ? Buffer.from(input.previewPngBase64, 'base64')
      : createFallbackBoardPng();

    const archive = packSerpboardArchive({
      document: docToSave,
      attachments: mergedAttachments,
      previewPng,
    });

    const archiveBase64 = archive.toString('base64');
    let replaced: { assetId: string; revisionId: string; byteSize: number };
    try {
      replaced = await serpent.assets.replaceContent(
        input.assetId,
        archiveBase64,
        {
          ...(input.expectedRevisionId ? { expectedRevisionId: input.expectedRevisionId } : {}),
          mimeHint: 'application/x-serpboard',
        },
      );
    } catch (error) {
      if (!input.expectedRevisionId) throw error;
      const latestList = await serpent.assets.list({ assetIds: [input.assetId], limit: 1 });
      const latestAsset = normalizeAssetSummary(latestList.items[0]);
      if (!latestAsset?.currentRevisionId) throw error;
      replaced = await serpent.assets.replaceContent(
        input.assetId,
        archiveBase64,
        {
          expectedRevisionId: latestAsset.currentRevisionId,
          mimeHint: 'application/x-serpboard',
        },
      );
    }
    setCachedBoardAttachments(input.assetId, replaced.revisionId, nextCacheMap);

    return {
      assetId: replaced.assetId,
      revisionId: replaced.revisionId,
      byteSize: replaced.byteSize,
      updatedAt: docToSave.updatedAt,
    };
  });

  serpent.commands.register('board.paste-clipboard', async (ctx) => {
    const input = (ctx.input ?? {}) as {
      checkAssetsOnly?: boolean;
      /** Pass the current board setting explicitly to avoid a stale storage read during a paste. */
      pasteExternalAsLibraryAsset?: boolean;
      targetFolderId?: string | null;
    };
    const result = await serpent.clipboard.readAssets();
    const assets = result.assets
      .map((item) => normalizeAssetSummary(item))
      .filter((item): item is AssetSummaryLike => Boolean(item && !item.deletedAt && item.availability === 'available'));

    const externalFiles: Array<{
      fileName: string;
      mimeType: string;
      base64: string;
      byteSize: number;
    }> = [];
    const importedAssets: AssetSummaryLike[] = [];
    const externalFileSkips: ExternalPasteSkip[] = [];
    let externalFileImportStatus: string | null = null;
    let externalFileImportRequestedCount = 0;
    let externalFileSkipCount = 0;
    let embeddedBytesTotal = 0;
    const recordSkip = (skip: ExternalPasteSkip): void => {
      externalFileSkipCount += 1;
      // Keep command responses bounded even if a clipboard provider returns an unexpectedly large list.
      if (externalFileSkips.length < MAX_EXTERNAL_PASTE_FILES) externalFileSkips.push(skip);
    };

    if (!input.checkAssetsOnly && assets.length === 0 && Array.isArray(result.externalFilePaths) && result.externalFilePaths.length > 0) {
      const asLibraryAsset = typeof input.pasteExternalAsLibraryAsset === 'boolean'
        ? input.pasteExternalAsLibraryAsset
        : await serpent.storage.get('setting.paste-external-as-library-asset', { scope: 'library' })
          .then((value) => value === true)
          .catch(() => false);
      const filePaths = result.externalFilePaths;
      const librarySourcePaths: string[] = [];

      for (let index = 0; index < filePaths.length; index += 1) {
        const filePath = filePaths[index];
        if (index >= MAX_EXTERNAL_PASTE_FILES) {
          recordSkip({
            fileName: typeof filePath === 'string' && filePath ? path.basename(filePath) : `第 ${index + 1} 个文件`,
            reason: 'paste-limit',
          });
          continue;
        }
        if (typeof filePath !== 'string' || !filePath) {
          recordSkip({ fileName: `第 ${index + 1} 个文件`, reason: 'unreadable-file' });
          continue;
        }

        const fileName = path.basename(filePath);
        const ext = path.extname(filePath).toLowerCase();
        const mimeType = EXTERNAL_MEDIA_MIME_BY_EXT[ext];
        if (!mimeType) {
          recordSkip({ fileName, reason: 'unsupported-format' });
          continue;
        }
        try {
          const info = await stat(filePath);
          if (!info.isFile()) {
            recordSkip({ fileName, reason: 'not-a-file' });
            continue;
          }
          if (info.size <= 0) {
            recordSkip({ fileName, reason: 'empty-file', byteSize: info.size });
            continue;
          }
          if (asLibraryAsset) {
            // Delegate the source file directly to Serpent's import pipeline. This keeps
            // large link-mode media out of the plugin's base64 IPC payload.
            librarySourcePaths.push(filePath);
            continue;
          }
          const limit = embeddedPasteLimitForMime(mimeType);
          if (limit && info.size > limit.maxBytes) {
            recordSkip({
              fileName,
              reason: limit.reason,
              byteSize: info.size,
              limitBytes: limit.maxBytes,
            });
            continue;
          }
          if (embeddedBytesTotal + info.size > MAX_EMBEDDED_PASTE_BYTES) {
            recordSkip({
              fileName,
              reason: 'embedded-paste-budget-exceeded',
              byteSize: info.size,
              limitBytes: MAX_EMBEDDED_PASTE_BYTES - embeddedBytesTotal,
            });
            continue;
          }
          const bytes = await readFile(filePath);
          // Recheck the bytes read in case the clipboard source changed after stat().
          if (limit && bytes.length > limit.maxBytes) {
            recordSkip({
              fileName,
              reason: limit.reason,
              byteSize: bytes.length,
              limitBytes: limit.maxBytes,
            });
            continue;
          }
          if (bytes.length === 0) {
            recordSkip({ fileName, reason: 'empty-file', byteSize: 0 });
            continue;
          }
          if (embeddedBytesTotal + bytes.length > MAX_EMBEDDED_PASTE_BYTES) {
            recordSkip({
              fileName,
              reason: 'embedded-paste-budget-exceeded',
              byteSize: bytes.length,
              limitBytes: MAX_EMBEDDED_PASTE_BYTES - embeddedBytesTotal,
            });
            continue;
          }
          embeddedBytesTotal += bytes.length;
          externalFiles.push({
            fileName,
            mimeType,
            base64: bytes.toString('base64'),
            byteSize: bytes.length,
          });
        } catch {
          recordSkip({ fileName, reason: 'unreadable-file' });
        }
      }

      if (asLibraryAsset && librarySourcePaths.length > 0) {
        externalFileImportRequestedCount = librarySourcePaths.length;
        const importResult = await serpent.files.import({
          sourceKind: 'files',
          sourcePaths: librarySourcePaths,
          ...(input.targetFolderId ? { targetFolderId: input.targetFolderId } : {}),
        });
        externalFileImportStatus = importResult.status;
        for (const rawAsset of importResult.completion?.assets ?? []) {
          const imported = normalizeAssetSummary(rawAsset);
          if (imported && !imported.deletedAt && imported.availability === 'available') {
            importedAssets.push(imported);
          }
        }
      }
    }

    return {
      libraryId: result.libraryId,
      assets,
      externalFiles,
      importedAssets,
      externalFileImportStatus,
      externalFileImportRequestedCount,
      externalFileSkips,
      externalFileSkipCount,
    };
  });

  serpent.commands.register('board.embed-to-library', async (ctx) => {
    const input = (ctx.input ?? {}) as {
      dataBase64?: string;
      fileName?: string;
      targetFolderId?: string | null;
    };
    if (!input.dataBase64 || !input.fileName) {
      throw new Error('dataBase64 and fileName are required.');
    }
    const bytes = Buffer.from(input.dataBase64, 'base64');
    const asset = await importTempFileToLibrary(serpent, {
      fileName: input.fileName,
      bytes,
      targetFolderId: input.targetFolderId ?? null,
    });
    return { asset };
  });

  serpent.commands.register('board.export-to-library', async (ctx) => {
    const input = (ctx.input ?? {}) as {
      dataBase64?: string;
      fileName?: string;
      targetFolderId?: string | null;
    };
    if (!input.dataBase64 || !input.fileName) {
      throw new Error('dataBase64 and fileName are required.');
    }
    const bytes = Buffer.from(input.dataBase64, 'base64');
    const asset = await importTempFileToLibrary(serpent, {
      fileName: input.fileName,
      bytes,
      targetFolderId: input.targetFolderId ?? null,
    });
    return { asset };
  });

  serpent.commands.register('board.search-assets', async (ctx) => {
    const input = (ctx.input ?? {}) as {
      query?: string | null;
      folderId?: string | null;
      collectionId?: string | null;
      tagName?: string | null;
      tagId?: string | null;
      limit?: number;
      offset?: number;
    };
    let tagName = input.tagName && input.tagName.trim().length > 0 ? input.tagName.trim() : null;
    if (!tagName && input.tagId) {
      const allTags = await listAllTags(serpent);
      tagName = allTags.find((t) => t.tagId === input.tagId)?.name ?? null;
    }
    const filters: unknown[] = [];
    if (tagName) {
      filters.push({ field: 'tag', exclude: false, values: [tagName] });
    }
    let scope: unknown;
    if (input.collectionId) {
      scope = { kind: 'collection', collectionId: input.collectionId, recursive: true };
    } else if (input.folderId) {
      scope = { kind: 'folder', folderId: input.folderId, recursive: true };
    }
    const limit = Math.min(Math.max(1, input.limit ?? 60), 200);
    const page = await serpent.assets.search({
      query: input.query && input.query.trim().length > 0 ? input.query.trim() : null,
      ...(filters.length > 0 ? { filters } : {}),
      ...(scope !== undefined ? { scope } : {}),
      limit,
      offset: Math.max(0, input.offset ?? 0),
    });
    let items = page.items
      .map((item) => normalizeAssetSummary(item))
      .filter((item): item is AssetSummaryLike => Boolean(item && !item.deletedAt));
    if (input.collectionId && input.folderId) {
      const folders = await listAllFolders(serpent);
      const allowedFolders = collectFolderSubtreeIds(folders, input.folderId);
      items = items.filter((item) => item.managedFolderId && allowedFolders.has(item.managedFolderId));
    }
    return {
      items,
      total: input.collectionId && input.folderId ? items.length : page.total,
      hasMore: page.hasMore,
    };
  });

  serpent.commands.register('board.list-folders', async () => {
    const folders = await listAllFolders(serpent);
    return { folders };
  });

  serpent.commands.register('board.list-collections', async () => {
    const collections = await listAllCollections(serpent);
    return { collections };
  });

  serpent.commands.register('board.list-tags', async () => {
    const tags = await listAllTags(serpent);
    return { tags };
  });

  serpent.commands.register('board.get-asset-meta', async (ctx) => {
    const input = (ctx.input ?? {}) as { assetId?: string };
    if (!input.assetId) throw new Error('assetId is required.');
    const [listPage, meta] = await Promise.all([
      serpent.assets.list({ assetIds: [input.assetId], limit: 1 }),
      serpent.assets.getMetadata(input.assetId),
    ]);
    return {
      asset: normalizeAssetSummary(listPage.items[0]),
      metadata: normalizeAssetMeta(meta, input.assetId),
    };
  });

  serpent.commands.register('board.update-asset-meta', async (ctx) => {
    const input = (ctx.input ?? {}) as {
      assetId?: string;
      rating?: number;
      addTagName?: string;
      removeTagId?: string;
    };
    if (!input.assetId) throw new Error('assetId is required.');
    if (typeof input.rating === 'number') {
      await serpent.assets.setRating([input.assetId], Math.max(0, Math.min(5, Math.round(input.rating))));
    }
    if (typeof input.addTagName === 'string' && input.addTagName.trim().length > 0) {
      const targetName = input.addTagName.trim();
      const existingTags = await listAllTags(serpent);
      let tag = existingTags.find((t) => t.name.toLowerCase() === targetName.toLowerCase()) ?? null;
      if (!tag) {
        tag = normalizeTag(await serpent.tags.create(targetName));
      }
      if (tag) {
        await serpent.tags.assign([input.assetId], [tag.tagId]);
      }
    }
    if (typeof input.removeTagId === 'string' && input.removeTagId.length > 0) {
      await serpent.tags.remove([input.assetId], [input.removeTagId]);
    }
    const meta = await serpent.assets.getMetadata(input.assetId);
    return { metadata: normalizeAssetMeta(meta, input.assetId) };
  });

  serpent.commands.register('board.reveal-asset', async (ctx) => {
    const input = (ctx.input ?? {}) as { assetId?: string; openViewer?: boolean };
    if (!input.assetId) throw new Error('assetId is required.');
    return serpent.ui.revealAsset({
      assetId: input.assetId,
      openViewer: Boolean(input.openViewer),
    });
  });

  serpent.commands.register('board.get-settings', async () => {
    const [showGrid, snapToGuides, autoSaveOnEdit, pasteExternalAsLibraryAsset] = await Promise.all([
      serpent.storage.get('setting.show-grid', { scope: 'library' }).catch(() => null),
      serpent.storage.get('setting.snap-to-guides', { scope: 'library' }).catch(() => null),
      serpent.storage.get('setting.auto-save-on-edit', { scope: 'library' }).catch(() => null),
      serpent.storage.get('setting.paste-external-as-library-asset', { scope: 'library' }).catch(() => null),
    ]);
    return {
      showGrid: typeof showGrid === 'boolean' ? showGrid : true,
      snapToGuides: typeof snapToGuides === 'boolean' ? snapToGuides : true,
      autoSaveOnEdit: typeof autoSaveOnEdit === 'boolean' ? autoSaveOnEdit : false,
      pasteExternalAsLibraryAsset: typeof pasteExternalAsLibraryAsset === 'boolean' ? pasteExternalAsLibraryAsset : false,
    };
  });
}

export async function dispose(_reason: unknown): Promise<void> {
  void _reason;
}
