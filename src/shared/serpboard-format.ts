import { randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';

import { crc32, createZipBuffer, readZipEntries, type ZipEntryInput } from './zip';

export const SERPBOARD_FORMAT_VERSION = 1 as const;
export const SERPBOARD_EXTENSION = '.serpboard' as const;

export interface BoardViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface BoardBackground {
  pattern: 'dots' | 'grid' | 'none';
  color?: string;
}

export type MediaSourceRef =
  | {
      kind: 'asset';
      assetId: string;
    }
  | {
      kind: 'embedded';
      attachmentId: string;
      fileName: string;
      mimeType: string;
      byteSize: number;
    };

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type StickyColorTheme = 'yellow' | 'blue' | 'green' | 'pink' | 'purple' | 'gray';

export interface AnchorRef {
  itemId?: string;
  x: number;
  y: number;
  side?: 'top' | 'right' | 'bottom' | 'left' | 'center';
}

interface BaseBoardItem {
  id: string;
  locked?: boolean;
  hidden?: boolean;
  zIndex: number;
  frameId?: string | null;
  createdAt: string;
}

export interface ImageBoardItem extends BaseBoardItem {
  kind: 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  flipX: boolean;
  flipY: boolean;
  crop?: CropRect;
  autoPlay?: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
  source: MediaSourceRef;
}

export interface VideoBoardItem extends BaseBoardItem {
  kind: 'video';
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  posterTime: number;
  muted: boolean;
  loop: boolean;
  autoPlay?: boolean;
  playbackRate: number;
  naturalWidth?: number;
  naturalHeight?: number;
  durationMs?: number;
  source: MediaSourceRef;
}

export interface AudioBoardItem extends BaseBoardItem {
  kind: 'audio';
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  muted: boolean;
  loop: boolean;
  playbackRate: number;
  durationMs?: number;
  source: MediaSourceRef;
}

export interface StickyBoardItem extends BaseBoardItem {
  kind: 'sticky';
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  colorTheme: StickyColorTheme;
  fontSize: number;
  rotation?: number;
}

export interface TextBoardItem extends BaseBoardItem {
  kind: 'text';
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  fontSize: number;
  fontWeight: 'normal' | 'semibold' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textDecoration?: 'none' | 'underline';
  fontFamily?: 'sans' | 'serif' | 'mono' | 'display';
  align: 'left' | 'center' | 'right';
  color: string;
  strokeColor?: string;
  strokeWidth?: number;
  showBackground: boolean;
  backgroundColor?: string;
}

export interface StrokeBoardItem extends BaseBoardItem {
  kind: 'stroke';
  tool: 'pen' | 'highlighter';
  points: Array<[number, number]>;
  color: string;
  strokeWidth: number;
  opacity: number;
  /** Straight polyline segments (`M`/`L`) instead of quadratic curve smoothing. */
  linear?: boolean;
}

export type LineEndStyle = 'none' | 'arrow' | 'dot' | 'diamond';
export type LineDashStyle = 'solid' | 'dashed-tight' | 'dashed' | 'dashed-wide' | 'dotted';

export interface ShapeBoardItem extends BaseBoardItem {
  kind: 'shape';
  shape: 'rect' | 'ellipse' | 'line' | 'arrow' | 'double-arrow';
  x: number;
  y: number;
  w: number;
  h: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  dashed?: boolean;
  lineStyle?: LineDashStyle;
  startHead?: LineEndStyle;
  endHead?: LineEndStyle;
  controlPoint?: { x: number; y: number } | null;
}

export interface ConnectorBoardItem extends BaseBoardItem {
  kind: 'connector';
  from: AnchorRef;
  to: AnchorRef;
  strokeColor: string;
  strokeWidth: number;
  arrowEnd: boolean;
  arrowStart?: boolean;
  startHead?: LineEndStyle;
  endHead?: LineEndStyle;
  lineStyle?: LineDashStyle;
  controlPoint?: { x: number; y: number } | null;
  label?: string;
}

export interface PinBoardItem extends BaseBoardItem {
  kind: 'pin';
  x: number;
  y: number;
  number: number;
  note: string;
  color: string;
}

export interface SwatchBoardItem extends BaseBoardItem {
  kind: 'swatch';
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  colors: string[];
}

export type FrameTitlePosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export interface FrameBoardItem extends BaseBoardItem {
  kind: 'frame';
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  backgroundColor: string;
  borderColor: string;
  opacity?: number;
  titleFontSize?: number;
  titleColor?: string;
  titleFontWeight?: 'normal' | 'semibold' | 'bold';
  titleFontStyle?: 'normal' | 'italic';
  titleTextDecoration?: 'none' | 'underline';
  titleFontFamily?: 'sans' | 'serif' | 'mono' | 'display';
  titlePosition?: FrameTitlePosition;
}

export type BoardItem =
  | ImageBoardItem
  | VideoBoardItem
  | AudioBoardItem
  | StickyBoardItem
  | TextBoardItem
  | StrokeBoardItem
  | ShapeBoardItem
  | ConnectorBoardItem
  | PinBoardItem
  | SwatchBoardItem
  | FrameBoardItem;

export interface SerpboardDocument {
  formatVersion: 1;
  id: string;
  title: string;
  viewport: BoardViewport;
  background: BoardBackground;
  items: BoardItem[];
  createdAt: string;
  updatedAt: string;
}

export function createEmptyBoardDocument(title: string, id: string = randomUUID()): SerpboardDocument {
  const now = new Date().toISOString();
  return {
    formatVersion: SERPBOARD_FORMAT_VERSION,
    id,
    title: title.trim() || 'Untitled Board',
    viewport: { x: 0, y: 0, zoom: 1 },
    background: { pattern: 'dots' },
    items: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function sanitizeAttachmentId(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._-]/g, '_');
  if (cleaned.length === 0 || cleaned === '.' || cleaned === '..') {
    throw new Error(`Invalid attachment id: ${raw}`);
  }
  return cleaned;
}

export function attachmentExtensionFromMimeOrName(mimeType: string, fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot > 0 && dot < fileName.length - 1) {
    const ext = fileName.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (ext.length > 0 && ext.length <= 10) return ext;
  }
  const map: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/flac': 'flac',
    'audio/aac': 'aac',
    'audio/webm': 'webm',
  };
  return map[mimeType.toLowerCase()] ?? 'bin';
}

const COMPRESSED_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mov', 'mp3', 'm4a', 'ogg', 'aac', 'flac',
]);

export function packSerpboardArchive(input: {
  document: SerpboardDocument;
  attachments?: Record<string, { data: Buffer; extension: string }>;
  previewPng?: Buffer | null;
}): Buffer {
  const entries: ZipEntryInput[] = [];
  const docJson = Buffer.from(JSON.stringify(input.document, null, 2), 'utf8');
  entries.push({ name: 'board.json', data: docJson, compress: true });

  if (input.previewPng && input.previewPng.length > 0) {
    entries.push({ name: 'preview.png', data: input.previewPng, compress: false });
  }

  if (input.attachments) {
    for (const [rawId, item] of Object.entries(input.attachments)) {
      const id = sanitizeAttachmentId(rawId);
      const ext = item.extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
      entries.push({
        name: `attachments/${id}.${ext}`,
        data: item.data,
        compress: !COMPRESSED_EXTENSIONS.has(ext),
      });
    }
  }

  return createZipBuffer(entries);
}

export function unpackSerpboardArchive(buffer: Buffer): {
  document: SerpboardDocument;
  attachments: Record<string, Buffer>;
  previewPng: Buffer | null;
} {
  const entries = readZipEntries(buffer);
  const boardBytes = entries.get('board.json');
  if (!boardBytes) {
    throw new Error('Invalid .serpboard archive: missing board.json.');
  }
  const parsed = JSON.parse(boardBytes.toString('utf8')) as SerpboardDocument;
  if (parsed?.formatVersion !== SERPBOARD_FORMAT_VERSION || !Array.isArray(parsed.items)) {
    throw new Error('Unsupported or malformed .serpboard formatVersion.');
  }
  const attachments: Record<string, Buffer> = {};
  for (const [name, data] of entries) {
    if (!name.startsWith('attachments/')) continue;
    const base = name.slice('attachments/'.length);
    const dot = base.lastIndexOf('.');
    const attachmentId = dot > 0 ? base.slice(0, dot) : base;
    if (attachmentId.length > 0) {
      attachments[attachmentId] = data;
    }
  }
  return {
    document: parsed,
    attachments,
    previewPng: entries.get('preview.png') ?? null,
  };
}

export function extractSerpboardPreviewPng(buffer: Buffer): Buffer | null {
  try {
    const entries = readZipEntries(buffer);
    return entries.get('preview.png') ?? null;
  } catch {
    return null;
  }
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBytes, data, crcBuf]);
}

/**
 * Generates a clean 128x96 minimalist whiteboard grid PNG icon in pure Node
 * when a newly created .serpboard file has no rendered preview.png yet.
 */
export function createFallbackBoardPng(): Buffer {
  const width = 128;
  const height = 96;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + 1 + x * 4;
      const isDot = x % 16 === 8 && y % 16 === 8;
      const isCardA = x >= 18 && x <= 62 && y >= 18 && y <= 58;
      const isCardB = x >= 68 && x <= 110 && y >= 32 && y <= 76;
      if (isCardA) {
        raw[idx] = 88;
        raw[idx + 1] = 148;
        raw[idx + 2] = 242;
        raw[idx + 3] = 255;
      } else if (isCardB) {
        raw[idx] = 236;
        raw[idx + 1] = 198;
        raw[idx + 2] = 92;
        raw[idx + 3] = 255;
      } else if (isDot) {
        raw[idx] = 92;
        raw[idx + 1] = 98;
        raw[idx + 2] = 110;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 34;
        raw[idx + 1] = 37;
        raw[idx + 2] = 43;
        raw[idx + 3] = 255;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
