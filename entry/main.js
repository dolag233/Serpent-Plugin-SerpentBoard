"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main/index.ts
var index_exports = {};
__export(index_exports, {
  dispose: () => dispose,
  setup: () => setup
});
module.exports = __toCommonJS(index_exports);
var import_promises = require("node:fs/promises");
var import_node_os = require("node:os");
var import_node_path = __toESM(require("node:path"));

// src/shared/serpboard-format.ts
var import_node_crypto = require("node:crypto");
var import_node_zlib2 = require("node:zlib");

// src/shared/zip.ts
var import_node_zlib = require("node:zlib");
var CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let crc = 4294967295;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 255] ^ crc >>> 8;
  }
  return (crc ^ 4294967295) >>> 0;
}
function normalizeEntryName(name) {
  const normalized = name.replace(/\\/g, "/").replace(/^\/+/u, "");
  if (normalized.length === 0 || normalized.includes("\0") || normalized.split("/").some((seg) => seg === ".." || seg === ".")) {
    throw new Error(`Invalid ZIP entry name: ${name}`);
  }
  return normalized;
}
function createZipBuffer(entries) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  for (const entry of entries) {
    const name = normalizeEntryName(entry.name);
    const nameBytes = Buffer.from(name, "utf8");
    const uncompressed = entry.data;
    const checksum = crc32(uncompressed);
    const shouldCompress = entry.compress ?? true;
    let method = 0;
    let payload = uncompressed;
    if (shouldCompress && uncompressed.length > 64) {
      const deflated = (0, import_node_zlib.deflateRawSync)(uncompressed);
      if (deflated.length < uncompressed.length) {
        method = 8;
        payload = deflated;
      }
    }
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(67324752, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(2048, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(21537, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localChunks.push(localHeader, nameBytes, payload);
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(33639248, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(2048, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(21537, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralChunks.push(centralHeader, nameBytes);
    offset += localHeader.length + nameBytes.length + payload.length;
  }
  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(101010256, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localChunks, centralDir, eocd]);
}
function readZipEntries(buffer) {
  if (buffer.length < 22) {
    throw new Error("Archive is too small to be a valid ZIP file.");
  }
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === 101010256) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("ZIP End-of-Central-Directory record not found.");
  }
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (centralOffset + centralSize > eocdOffset) {
    throw new Error("ZIP Central Directory exceeds archive bounds.");
  }
  const result = /* @__PURE__ */ new Map();
  let cursor = centralOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 33639248) {
      throw new Error("Corrupt ZIP Central Directory entry.");
    }
    const method = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const rawName = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString("utf8");
    cursor += 46 + nameLen + extraLen + commentLen;
    if (rawName.endsWith("/")) continue;
    const name = normalizeEntryName(rawName);
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 67324752) {
      throw new Error(`Corrupt local file header for ${name}.`);
    }
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      throw new Error(`Compressed payload out of bounds for ${name}.`);
    }
    const slice = buffer.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      data = Buffer.from(slice);
    } else if (method === 8) {
      data = (0, import_node_zlib.inflateRawSync)(slice);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}.`);
    }
    if (crc32(data) !== expectedCrc) {
      throw new Error(`CRC-32 mismatch for ${name}.`);
    }
    result.set(name, data);
  }
  return result;
}

// src/shared/serpboard-format.ts
var SERPBOARD_FORMAT_VERSION = 1;
var SERPBOARD_EXTENSION = ".serpboard";
function createEmptyBoardDocument(title, id = (0, import_node_crypto.randomUUID)()) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return {
    formatVersion: SERPBOARD_FORMAT_VERSION,
    id,
    title: title.trim() || "Untitled Board",
    viewport: { x: 0, y: 0, zoom: 1 },
    background: { pattern: "dots" },
    items: [],
    createdAt: now,
    updatedAt: now
  };
}
function sanitizeAttachmentId(raw) {
  const cleaned = raw.replace(/[^A-Za-z0-9._-]/g, "_");
  if (cleaned.length === 0 || cleaned === "." || cleaned === "..") {
    throw new Error(`Invalid attachment id: ${raw}`);
  }
  return cleaned;
}
function attachmentExtensionFromMimeOrName(mimeType, fileName) {
  const dot = fileName.lastIndexOf(".");
  if (dot > 0 && dot < fileName.length - 1) {
    const ext = fileName.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (ext.length > 0 && ext.length <= 10) return ext;
  }
  const map = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/ogg": "ogg",
    "audio/mp4": "m4a",
    "audio/flac": "flac",
    "audio/aac": "aac",
    "audio/webm": "webm"
  };
  return map[mimeType.toLowerCase()] ?? "bin";
}
var COMPRESSED_EXTENSIONS = /* @__PURE__ */ new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "mp4",
  "webm",
  "mov",
  "mp3",
  "m4a",
  "ogg",
  "aac",
  "flac"
]);
function packSerpboardArchive(input) {
  const entries = [];
  const docJson = Buffer.from(JSON.stringify(input.document, null, 2), "utf8");
  entries.push({ name: "board.json", data: docJson, compress: true });
  if (input.previewPng && input.previewPng.length > 0) {
    entries.push({ name: "preview.png", data: input.previewPng, compress: false });
  }
  if (input.attachments) {
    for (const [rawId, item] of Object.entries(input.attachments)) {
      const id = sanitizeAttachmentId(rawId);
      const ext = item.extension.replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin";
      entries.push({
        name: `attachments/${id}.${ext}`,
        data: item.data,
        compress: !COMPRESSED_EXTENSIONS.has(ext)
      });
    }
  }
  return createZipBuffer(entries);
}
function unpackSerpboardArchive(buffer) {
  const entries = readZipEntries(buffer);
  const boardBytes = entries.get("board.json");
  if (!boardBytes) {
    throw new Error("Invalid .serpboard archive: missing board.json.");
  }
  const parsed = JSON.parse(boardBytes.toString("utf8"));
  if (parsed?.formatVersion !== SERPBOARD_FORMAT_VERSION || !Array.isArray(parsed.items)) {
    throw new Error("Unsupported or malformed .serpboard formatVersion.");
  }
  const attachments = {};
  for (const [name, data] of entries) {
    if (!name.startsWith("attachments/")) continue;
    const base = name.slice("attachments/".length);
    const dot = base.lastIndexOf(".");
    const attachmentId = dot > 0 ? base.slice(0, dot) : base;
    if (attachmentId.length > 0) {
      attachments[attachmentId] = data;
    }
  }
  return {
    document: parsed,
    attachments,
    previewPng: entries.get("preview.png") ?? null
  };
}
function extractSerpboardPreviewPng(buffer) {
  try {
    const entries = readZipEntries(buffer);
    return entries.get("preview.png") ?? null;
  } catch {
    return null;
  }
}
function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBytes, data, crcBuf]);
}
function createFallbackBoardPng() {
  const width = 128;
  const height = 96;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0;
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
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = (0, import_node_zlib2.deflateSync)(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

// src/main/index.ts
var MAX_PROVIDER_MEDIA_BYTES = 480 * 1024;
var READ_CHUNK_BYTES = 8 * 1024 * 1024;
var MAX_CACHED_BOARD_ARCHIVES = 6;
var MAX_EXTERNAL_PASTE_FILES = 500;
var MAX_EMBEDDED_PASTE_BYTES = 20 * 1024 * 1024;
var MAX_EMBEDDED_IMAGE_BYTES = MAX_EMBEDDED_PASTE_BYTES;
var MAX_EMBEDDED_VIDEO_BYTES = MAX_EMBEDDED_PASTE_BYTES;
var MAX_EMBEDDED_AUDIO_BYTES = MAX_EMBEDDED_PASTE_BYTES;
function embeddedPasteLimitForMime(mimeType) {
  if (mimeType.startsWith("image/")) {
    return { reason: "embedded-image-too-large", maxBytes: MAX_EMBEDDED_IMAGE_BYTES };
  }
  if (mimeType.startsWith("video/")) {
    return { reason: "embedded-video-too-large", maxBytes: MAX_EMBEDDED_VIDEO_BYTES };
  }
  if (mimeType.startsWith("audio/")) {
    return { reason: "embedded-audio-too-large", maxBytes: MAX_EMBEDDED_AUDIO_BYTES };
  }
  return null;
}
var EXTERNAL_MEDIA_MIME_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".aac": "audio/aac"
};
var unpackedAttachmentsCache = /* @__PURE__ */ new Map();
function setCachedBoardAttachments(assetId, revisionId, attachments) {
  if (unpackedAttachmentsCache.has(assetId)) {
    unpackedAttachmentsCache.delete(assetId);
  }
  unpackedAttachmentsCache.set(assetId, { revisionId, attachments });
  if (unpackedAttachmentsCache.size > MAX_CACHED_BOARD_ARCHIVES) {
    const oldestKey = unpackedAttachmentsCache.keys().next().value;
    if (oldestKey !== void 0) {
      unpackedAttachmentsCache.delete(oldestKey);
    }
  }
}
function isMediaBoardItem(item) {
  return item.kind === "image" || item.kind === "video" || item.kind === "audio";
}
var activeEventRevision = 0;
async function readAllAssetBytes(serpent, assetId) {
  const chunks = [];
  let offsetBytes = 0;
  let revisionId = "";
  for (; ; ) {
    const part = await serpent.assets.readContent(assetId, {
      maxBytes: READ_CHUNK_BYTES,
      offsetBytes
    });
    revisionId = part.revisionId;
    const buf = Buffer.from(part.dataBase64, "base64");
    chunks.push(buf);
    if (!part.truncated || buf.length === 0) break;
    offsetBytes += buf.length;
  }
  return { buffer: Buffer.concat(chunks), revisionId };
}
function normalizeAssetSummary(raw) {
  if (!raw || typeof raw !== "object") return null;
  const record = raw;
  const assetId = typeof record.assetId === "string" ? record.assetId : typeof record.id === "string" ? record.id : "";
  if (!assetId) return null;
  const relativeFilePath = typeof record.relativeFilePath === "string" ? record.relativeFilePath : "";
  const fallbackName = relativeFilePath ? import_node_path.default.basename(relativeFilePath) : assetId;
  const displayName = typeof record.displayName === "string" && record.displayName.length > 0 ? record.displayName : typeof record.name === "string" && record.name.length > 0 ? record.name : fallbackName;
  const managedFolderId = typeof record.managedFolderId === "string" ? record.managedFolderId : typeof record.folderId === "string" ? record.folderId : null;
  const availability = record.availability === "missing" ? "missing" : "available";
  return {
    assetId,
    displayName,
    relativeFilePath,
    currentRevisionId: typeof record.currentRevisionId === "string" ? record.currentRevisionId : "",
    mediaType: typeof record.mediaType === "string" ? record.mediaType : "other",
    byteSize: typeof record.byteSize === "number" && Number.isFinite(record.byteSize) ? record.byteSize : 0,
    modifiedAt: typeof record.modifiedAt === "string" ? record.modifiedAt : "",
    availability,
    rating: typeof record.rating === "number" && Number.isFinite(record.rating) ? record.rating : 0,
    favorite: record.favorite === true,
    deletedAt: typeof record.deletedAt === "string" ? record.deletedAt : null,
    managedFolderId,
    width: typeof record.width === "number" ? record.width : null,
    height: typeof record.height === "number" ? record.height : null,
    ...typeof record.durationMs === "number" || record.durationMs === null ? { durationMs: record.durationMs } : {}
  };
}
function normalizeFolders(rawItems) {
  const base = [];
  for (const item of rawItems) {
    if (!item || typeof item !== "object") continue;
    const record = item;
    const folderId = typeof record.folderId === "string" ? record.folderId : typeof record.id === "string" ? record.id : "";
    if (!folderId) continue;
    const parentFolderId = typeof record.parentFolderId === "string" ? record.parentFolderId : typeof record.parentId === "string" ? record.parentId : null;
    const name = typeof record.name === "string" ? record.name : folderId;
    base.push({
      folderId,
      parentFolderId,
      name,
      relativePath: typeof record.relativePath === "string" ? record.relativePath : "",
      directAssetCount: typeof record.directAssetCount === "number" ? record.directAssetCount : 0,
      childFolderCount: typeof record.childFolderCount === "number" ? record.childFolderCount : 0
    });
  }
  const byId = new Map(base.map((folder) => [folder.folderId, folder]));
  const buildPath = (folder) => {
    if (folder.relativePath) return folder.relativePath;
    const parts = [folder.name];
    let currentParentId = folder.parentFolderId;
    const seen = /* @__PURE__ */ new Set([folder.folderId]);
    while (currentParentId && !seen.has(currentParentId)) {
      seen.add(currentParentId);
      const parent = byId.get(currentParentId);
      if (!parent) break;
      parts.unshift(parent.name);
      currentParentId = parent.parentFolderId;
    }
    return parts.join("/");
  };
  return base.map((folder) => ({
    ...folder,
    relativePath: buildPath(folder)
  }));
}
function normalizeTag(raw) {
  if (!raw || typeof raw !== "object") return null;
  const record = raw;
  const tagId = typeof record.tagId === "string" ? record.tagId : typeof record.id === "string" ? record.id : "";
  if (!tagId) return null;
  return {
    tagId,
    name: typeof record.name === "string" ? record.name : tagId,
    assetCount: typeof record.assetCount === "number" ? record.assetCount : 0
  };
}
function normalizeCollection(raw) {
  if (!raw || typeof raw !== "object") return null;
  const record = raw;
  const collectionId = typeof record.collectionId === "string" ? record.collectionId : typeof record.id === "string" ? record.id : "";
  if (!collectionId) return null;
  return {
    collectionId,
    parentId: typeof record.parentId === "string" ? record.parentId : null,
    name: typeof record.name === "string" ? record.name : collectionId,
    assetCount: typeof record.assetCount === "number" ? record.assetCount : 0
  };
}
function normalizeAssetMeta(raw, fallbackAssetId) {
  const record = raw && typeof raw === "object" ? raw : {};
  const rawTags = Array.isArray(record.tags) ? record.tags : [];
  const tags = [];
  for (const tag of rawTags) {
    const normalized = normalizeTag(tag);
    if (normalized) {
      tags.push({ tagId: normalized.tagId, name: normalized.name });
    }
  }
  const rawPalette = Array.isArray(record.palette) ? record.palette.filter((c) => typeof c === "string" && c.length > 0) : void 0;
  return {
    assetId: typeof record.assetId === "string" ? record.assetId : fallbackAssetId,
    rating: typeof record.rating === "number" ? record.rating : 0,
    favorite: record.favorite === true,
    tags,
    ...rawPalette && rawPalette.length > 0 ? { palette: rawPalette } : {},
    ...typeof record.description === "string" ? { description: record.description } : {},
    ...typeof record.author === "string" ? { author: record.author } : {},
    ...typeof record.sourceUrl === "string" ? { sourceUrl: record.sourceUrl } : {},
    ...typeof record.version === "number" ? { version: record.version } : {}
  };
}
async function listAllFolders(serpent) {
  const rawItems = [];
  let offset = 0;
  for (; ; ) {
    const page = await serpent.folders.list({ limit: 200, offset });
    rawItems.push(...page.items);
    if (!page.hasMore || page.items.length === 0) break;
    offset += page.items.length;
  }
  return normalizeFolders(rawItems);
}
async function listAllTags(serpent) {
  const result = [];
  let offset = 0;
  for (; ; ) {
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
async function listAllCollections(serpent) {
  if (!serpent.collections?.list) return [];
  const result = [];
  let offset = 0;
  for (; ; ) {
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
function collectFolderSubtreeIds(folders, rootId) {
  const result = /* @__PURE__ */ new Set([rootId]);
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
async function importTempFileToLibrary(serpent, input) {
  const safeBaseName = import_node_path.default.basename(input.fileName).replace(/[\\/:*?"<>|\0]/g, "_").trim() || "file";
  const tempDir = await (0, import_promises.mkdtemp)(import_node_path.default.join((0, import_node_os.tmpdir)(), "serpentboard-import-"));
  const tempFile = import_node_path.default.join(tempDir, safeBaseName);
  try {
    await (0, import_promises.writeFile)(tempFile, input.bytes);
    const result = await serpent.files.import({
      sourceKind: "files",
      sourcePaths: [tempFile],
      ...input.targetFolderId ? { targetFolderId: input.targetFolderId } : {}
    });
    const imported = normalizeAssetSummary(result.completion?.assets?.[0]);
    if (!imported) {
      throw new Error(`Import completed without returning an asset (${result.status}).`);
    }
    return imported;
  } finally {
    await (0, import_promises.rm)(tempDir, { recursive: true, force: true });
  }
}
async function fetchLinkedAssetsById(serpent, assetIds) {
  const uniqueIds = [...new Set(assetIds)].filter((id) => id.length > 0);
  const map = {};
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
async function setup(context) {
  const { serpent } = context;
  serpent.events.on("*", (event) => {
    if (event.kind === "asset.changed" || event.kind === "library.changed" || event.kind === "asset.imported") {
      activeEventRevision += 1;
    }
  });
  serpent.providers.register("thumbnail", {
    id: "serpboard-thumbnail",
    async compute(batch) {
      const results = [];
      for (const item of batch) {
        const normalizedExt = String(item.extension ?? "").replace(/^\./u, "").toLowerCase();
        if (normalizedExt !== "serpboard") continue;
        let previewBuffer = null;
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
            mimeType: "image/png",
            bytesBase64: finalBuffer.toString("base64")
          }
        });
      }
      return results;
    }
  });
  serpent.commands.register("board.list", async () => {
    const boards = [];
    let offset = 0;
    for (; ; ) {
      const page = await serpent.assets.search({ query: null, limit: 200, offset });
      for (const rawAsset of page.items) {
        const asset = normalizeAssetSummary(rawAsset);
        if (asset && !asset.deletedAt && (asset.relativeFilePath.toLowerCase().endsWith(SERPBOARD_EXTENSION) || asset.displayName.toLowerCase().endsWith(SERPBOARD_EXTENSION))) {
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
  serpent.commands.register("board.create", async (ctx) => {
    const input = ctx.input ?? {};
    const title = (input.title ?? "").trim() || "Untitled Board";
    const fileName = title.toLowerCase().endsWith(SERPBOARD_EXTENSION) ? title : `${title}${SERPBOARD_EXTENSION}`;
    const doc = createEmptyBoardDocument(title.replace(/\.serpboard$/iu, ""));
    const archive = packSerpboardArchive({
      document: doc,
      previewPng: createFallbackBoardPng()
    });
    const imported = await importTempFileToLibrary(serpent, {
      fileName,
      bytes: archive,
      targetFolderId: input.folderId ?? null
    });
    return { board: imported, document: doc };
  });
  serpent.commands.register("board.load", async (ctx) => {
    const input = ctx.input ?? {};
    if (!input.assetId) throw new Error("assetId is required.");
    const [assetList, raw] = await Promise.all([
      serpent.assets.list({ assetIds: [input.assetId], limit: 1 }),
      readAllAssetBytes(serpent, input.assetId)
    ]);
    const asset = normalizeAssetSummary(assetList.items[0]);
    const unpacked = unpackSerpboardArchive(raw.buffer);
    setCachedBoardAttachments(
      input.assetId,
      raw.revisionId,
      new Map(Object.entries(unpacked.attachments))
    );
    const linkedIds = [];
    for (const item of unpacked.document.items) {
      if (isMediaBoardItem(item) && item.source.kind === "asset") {
        linkedIds.push(item.source.assetId);
      }
    }
    const linkedAssets = await fetchLinkedAssetsById(serpent, linkedIds);
    const attachments = {};
    for (const item of unpacked.document.items) {
      if (isMediaBoardItem(item) && item.source.kind === "embedded") {
        const bytes = unpacked.attachments[item.source.attachmentId];
        if (bytes) {
          attachments[item.source.attachmentId] = {
            base64: bytes.toString("base64"),
            mimeType: item.source.mimeType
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
      eventRevision: activeEventRevision
    };
  });
  serpent.commands.register("board.save", async (ctx) => {
    const input = ctx.input ?? {};
    if (!input.assetId || !input.document) {
      throw new Error("assetId and document are required.");
    }
    const keepIds = new Set(input.keepAttachmentIds ?? []);
    const mergedAttachments = {};
    const attachmentMetaById = /* @__PURE__ */ new Map();
    for (const item of input.document.items) {
      if (isMediaBoardItem(item) && item.source.kind === "embedded") {
        attachmentMetaById.set(item.source.attachmentId, {
          fileName: item.source.fileName,
          mimeType: item.source.mimeType
        });
      }
    }
    const nextCacheMap = /* @__PURE__ */ new Map();
    if (keepIds.size > 0) {
      const cached = unpackedAttachmentsCache.get(input.assetId);
      let sourceAttachments = null;
      if (cached && (!input.expectedRevisionId || cached.revisionId === input.expectedRevisionId)) {
        sourceAttachments = cached.attachments;
      } else {
        const current = await readAllAssetBytes(serpent, input.assetId);
        const existing = unpackSerpboardArchive(current.buffer);
        sourceAttachments = new Map(Object.entries(existing.attachments));
      }
      if (!sourceAttachments) {
        throw new Error("Failed to load existing embedded attachments for board save.");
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
          extension: attachmentExtensionFromMimeOrName(meta?.mimeType ?? "", meta?.fileName ?? "")
        };
      }
    }
    if (input.newAttachments) {
      for (const [id, entry] of Object.entries(input.newAttachments)) {
        const data = Buffer.from(entry.base64, "base64");
        nextCacheMap.set(id, data);
        mergedAttachments[id] = {
          data,
          extension: attachmentExtensionFromMimeOrName(entry.mimeType, entry.fileName)
        };
      }
    }
    const docToSave = {
      ...input.document,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const previewPng = input.previewPngBase64 ? Buffer.from(input.previewPngBase64, "base64") : createFallbackBoardPng();
    const archive = packSerpboardArchive({
      document: docToSave,
      attachments: mergedAttachments,
      previewPng
    });
    const archiveBase64 = archive.toString("base64");
    let replaced;
    try {
      replaced = await serpent.assets.replaceContent(
        input.assetId,
        archiveBase64,
        {
          ...input.expectedRevisionId ? { expectedRevisionId: input.expectedRevisionId } : {},
          mimeHint: "application/x-serpboard"
        }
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
          mimeHint: "application/x-serpboard"
        }
      );
    }
    setCachedBoardAttachments(input.assetId, replaced.revisionId, nextCacheMap);
    return {
      assetId: replaced.assetId,
      revisionId: replaced.revisionId,
      byteSize: replaced.byteSize,
      updatedAt: docToSave.updatedAt
    };
  });
  serpent.commands.register("board.paste-clipboard", async (ctx) => {
    const input = ctx.input ?? {};
    const result = await serpent.clipboard.readAssets();
    const assets = result.assets.map((item) => normalizeAssetSummary(item)).filter((item) => Boolean(item && !item.deletedAt && item.availability === "available"));
    const externalFiles = [];
    const importedAssets = [];
    const externalFileSkips = [];
    let externalFileImportStatus = null;
    let externalFileImportRequestedCount = 0;
    let externalFileSkipCount = 0;
    let embeddedBytesTotal = 0;
    const recordSkip = (skip) => {
      externalFileSkipCount += 1;
      if (externalFileSkips.length < MAX_EXTERNAL_PASTE_FILES) externalFileSkips.push(skip);
    };
    if (!input.checkAssetsOnly && assets.length === 0 && Array.isArray(result.externalFilePaths) && result.externalFilePaths.length > 0) {
      const asLibraryAsset = typeof input.pasteExternalAsLibraryAsset === "boolean" ? input.pasteExternalAsLibraryAsset : await serpent.storage.get("setting.paste-external-as-library-asset", { scope: "library" }).then((value) => value === true).catch(() => false);
      const filePaths = result.externalFilePaths;
      const librarySourcePaths = [];
      for (let index = 0; index < filePaths.length; index += 1) {
        const filePath = filePaths[index];
        if (index >= MAX_EXTERNAL_PASTE_FILES) {
          recordSkip({
            fileName: typeof filePath === "string" && filePath ? import_node_path.default.basename(filePath) : `\u7B2C ${index + 1} \u4E2A\u6587\u4EF6`,
            reason: "paste-limit"
          });
          continue;
        }
        if (typeof filePath !== "string" || !filePath) {
          recordSkip({ fileName: `\u7B2C ${index + 1} \u4E2A\u6587\u4EF6`, reason: "unreadable-file" });
          continue;
        }
        const fileName = import_node_path.default.basename(filePath);
        const ext = import_node_path.default.extname(filePath).toLowerCase();
        const mimeType = EXTERNAL_MEDIA_MIME_BY_EXT[ext];
        if (!mimeType) {
          recordSkip({ fileName, reason: "unsupported-format" });
          continue;
        }
        try {
          const info = await (0, import_promises.stat)(filePath);
          if (!info.isFile()) {
            recordSkip({ fileName, reason: "not-a-file" });
            continue;
          }
          if (info.size <= 0) {
            recordSkip({ fileName, reason: "empty-file", byteSize: info.size });
            continue;
          }
          if (asLibraryAsset) {
            librarySourcePaths.push(filePath);
            continue;
          }
          const limit = embeddedPasteLimitForMime(mimeType);
          if (limit && info.size > limit.maxBytes) {
            recordSkip({
              fileName,
              reason: limit.reason,
              byteSize: info.size,
              limitBytes: limit.maxBytes
            });
            continue;
          }
          if (embeddedBytesTotal + info.size > MAX_EMBEDDED_PASTE_BYTES) {
            recordSkip({
              fileName,
              reason: "embedded-paste-budget-exceeded",
              byteSize: info.size,
              limitBytes: MAX_EMBEDDED_PASTE_BYTES - embeddedBytesTotal
            });
            continue;
          }
          const bytes = await (0, import_promises.readFile)(filePath);
          if (limit && bytes.length > limit.maxBytes) {
            recordSkip({
              fileName,
              reason: limit.reason,
              byteSize: bytes.length,
              limitBytes: limit.maxBytes
            });
            continue;
          }
          if (bytes.length === 0) {
            recordSkip({ fileName, reason: "empty-file", byteSize: 0 });
            continue;
          }
          if (embeddedBytesTotal + bytes.length > MAX_EMBEDDED_PASTE_BYTES) {
            recordSkip({
              fileName,
              reason: "embedded-paste-budget-exceeded",
              byteSize: bytes.length,
              limitBytes: MAX_EMBEDDED_PASTE_BYTES - embeddedBytesTotal
            });
            continue;
          }
          embeddedBytesTotal += bytes.length;
          externalFiles.push({
            fileName,
            mimeType,
            base64: bytes.toString("base64"),
            byteSize: bytes.length
          });
        } catch {
          recordSkip({ fileName, reason: "unreadable-file" });
        }
      }
      if (asLibraryAsset && librarySourcePaths.length > 0) {
        externalFileImportRequestedCount = librarySourcePaths.length;
        const importResult = await serpent.files.import({
          sourceKind: "files",
          sourcePaths: librarySourcePaths,
          ...input.targetFolderId ? { targetFolderId: input.targetFolderId } : {}
        });
        externalFileImportStatus = importResult.status;
        for (const rawAsset of importResult.completion?.assets ?? []) {
          const imported = normalizeAssetSummary(rawAsset);
          if (imported && !imported.deletedAt && imported.availability === "available") {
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
      externalFileSkipCount
    };
  });
  serpent.commands.register("board.embed-to-library", async (ctx) => {
    const input = ctx.input ?? {};
    if (!input.dataBase64 || !input.fileName) {
      throw new Error("dataBase64 and fileName are required.");
    }
    const bytes = Buffer.from(input.dataBase64, "base64");
    const asset = await importTempFileToLibrary(serpent, {
      fileName: input.fileName,
      bytes,
      targetFolderId: input.targetFolderId ?? null
    });
    return { asset };
  });
  serpent.commands.register("board.export-to-library", async (ctx) => {
    const input = ctx.input ?? {};
    if (!input.dataBase64 || !input.fileName) {
      throw new Error("dataBase64 and fileName are required.");
    }
    const bytes = Buffer.from(input.dataBase64, "base64");
    const asset = await importTempFileToLibrary(serpent, {
      fileName: input.fileName,
      bytes,
      targetFolderId: input.targetFolderId ?? null
    });
    return { asset };
  });
  serpent.commands.register("board.search-assets", async (ctx) => {
    const input = ctx.input ?? {};
    let tagName = input.tagName && input.tagName.trim().length > 0 ? input.tagName.trim() : null;
    if (!tagName && input.tagId) {
      const allTags = await listAllTags(serpent);
      tagName = allTags.find((t) => t.tagId === input.tagId)?.name ?? null;
    }
    const filters = [];
    if (tagName) {
      filters.push({ field: "tag", exclude: false, values: [tagName] });
    }
    let scope;
    if (input.collectionId) {
      scope = { kind: "collection", collectionId: input.collectionId, recursive: true };
    } else if (input.folderId) {
      scope = { kind: "folder", folderId: input.folderId, recursive: true };
    }
    const limit = Math.min(Math.max(1, input.limit ?? 60), 200);
    const page = await serpent.assets.search({
      query: input.query && input.query.trim().length > 0 ? input.query.trim() : null,
      ...filters.length > 0 ? { filters } : {},
      ...scope !== void 0 ? { scope } : {},
      limit,
      offset: Math.max(0, input.offset ?? 0)
    });
    let items = page.items.map((item) => normalizeAssetSummary(item)).filter((item) => Boolean(item && !item.deletedAt));
    if (input.collectionId && input.folderId) {
      const folders = await listAllFolders(serpent);
      const allowedFolders = collectFolderSubtreeIds(folders, input.folderId);
      items = items.filter((item) => item.managedFolderId && allowedFolders.has(item.managedFolderId));
    }
    return {
      items,
      total: input.collectionId && input.folderId ? items.length : page.total,
      hasMore: page.hasMore
    };
  });
  serpent.commands.register("board.list-folders", async () => {
    const folders = await listAllFolders(serpent);
    return { folders };
  });
  serpent.commands.register("board.list-collections", async () => {
    const collections = await listAllCollections(serpent);
    return { collections };
  });
  serpent.commands.register("board.list-tags", async () => {
    const tags = await listAllTags(serpent);
    return { tags };
  });
  serpent.commands.register("board.get-asset-meta", async (ctx) => {
    const input = ctx.input ?? {};
    if (!input.assetId) throw new Error("assetId is required.");
    const [listPage, meta] = await Promise.all([
      serpent.assets.list({ assetIds: [input.assetId], limit: 1 }),
      serpent.assets.getMetadata(input.assetId)
    ]);
    return {
      asset: normalizeAssetSummary(listPage.items[0]),
      metadata: normalizeAssetMeta(meta, input.assetId)
    };
  });
  serpent.commands.register("board.update-asset-meta", async (ctx) => {
    const input = ctx.input ?? {};
    if (!input.assetId) throw new Error("assetId is required.");
    if (typeof input.rating === "number") {
      await serpent.assets.setRating([input.assetId], Math.max(0, Math.min(5, Math.round(input.rating))));
    }
    if (typeof input.addTagName === "string" && input.addTagName.trim().length > 0) {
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
    if (typeof input.removeTagId === "string" && input.removeTagId.length > 0) {
      await serpent.tags.remove([input.assetId], [input.removeTagId]);
    }
    const meta = await serpent.assets.getMetadata(input.assetId);
    return { metadata: normalizeAssetMeta(meta, input.assetId) };
  });
  serpent.commands.register("board.reveal-asset", async (ctx) => {
    const input = ctx.input ?? {};
    if (!input.assetId) throw new Error("assetId is required.");
    return serpent.ui.revealAsset({
      assetId: input.assetId,
      openViewer: Boolean(input.openViewer)
    });
  });
  serpent.commands.register("board.get-settings", async () => {
    const [showGrid, snapToGuides, autoSaveOnEdit, pasteExternalAsLibraryAsset] = await Promise.all([
      serpent.storage.get("setting.show-grid", { scope: "library" }).catch(() => null),
      serpent.storage.get("setting.snap-to-guides", { scope: "library" }).catch(() => null),
      serpent.storage.get("setting.auto-save-on-edit", { scope: "library" }).catch(() => null),
      serpent.storage.get("setting.paste-external-as-library-asset", { scope: "library" }).catch(() => null)
    ]);
    return {
      showGrid: typeof showGrid === "boolean" ? showGrid : true,
      snapToGuides: typeof snapToGuides === "boolean" ? snapToGuides : true,
      autoSaveOnEdit: typeof autoSaveOnEdit === "boolean" ? autoSaveOnEdit : false,
      pasteExternalAsLibraryAsset: typeof pasteExternalAsLibraryAsset === "boolean" ? pasteExternalAsLibraryAsset : false
    };
  });
}
async function dispose(_reason) {
  void _reason;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  dispose,
  setup
});
