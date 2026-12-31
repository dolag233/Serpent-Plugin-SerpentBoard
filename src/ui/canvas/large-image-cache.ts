import type { BoardViewport, CropRect } from '../types';

/**
 * Maximum edge (px) for the lightweight overview/mid-zoom mip `blob:` URL.
 * A 2048×2048 RGBA8 bitmap occupies at most 16 MiB (< 7% of Chromium's ~256 MiB
 * `cc::GpuImageDecodeCache`), keeping 15+ high-res board cards GPU-cached
 * simultaneously without triggering at-raster PNG/JPEG CPU re-decoding.
 */
export const BOARD_MID_MIP_MAX_EDGE = 2048;

/**
 * Tile edge (px) for full-resolution `ImageBitmap` pyramids used when zooming
 * deep (up to 6400%) into 4K / 8K / 10000×8000+ images.
 */
export const BOARD_DETAIL_TILE_EDGE = 2048;

/**
 * Keep the resampling footprint inside the tile even at 1:8 downsampling.
 * A power-of-two skirt aligns the interior mip levels with the source grid.
 */
export const BOARD_DETAIL_TILE_SKIRT = 16;

/**
 * Maximum physical backing resolution per edge for a card's viewport-clamped
 * detail `<canvas>`. Because the slice is already clamped to the screen
 * viewport (+ 256px pan cushion), 2560px covers 1080p/1440p viewports at 1:1
 * device pixels while bounding canvas memory to <= 25 MiB.
 */
export const MAX_DETAIL_CANVAS_EDGE = 2560;

/**
 * Screen-space pixel margin around the viewport when slicing a zoomed-in card,
 * allowing continuous panning within the cushion at 0 ms via GPU `translate3d`.
 */
export const DETAIL_SLICE_SCREEN_CUSHION_PX = 256;

/**
 * Total uncompressed RGBA8 byte budget (~512 MiB) for cached `ImageBitmap` tile
 * pyramids across zoomed-in large images. Evicted pyramids call `bitmap.close()`
 * while retaining their lightweight `2048px` mid-mip `blob:` URLs.
 */
const MAX_CACHED_PYRAMID_BYTES = 512 * 1024 * 1024;
const MAX_CACHED_ENTRIES = 64;

export interface BoardViewportSnapshot {
  readonly viewport: BoardViewport;
  readonly stageWidth: number;
  readonly stageHeight: number;
}

export class BoardViewportBus {
  private snapshot: BoardViewportSnapshot = {
    viewport: { x: 0, y: 0, zoom: 1 },
    stageWidth: 960,
    stageHeight: 640,
  };

  private readonly listeners = new Set<(snap: BoardViewportSnapshot) => void>();

  getSnapshot(): BoardViewportSnapshot {
    return this.snapshot;
  }

  emit(next: BoardViewportSnapshot): void {
    const prev = this.snapshot;
    if (
      prev.viewport.x === next.viewport.x &&
      prev.viewport.y === next.viewport.y &&
      prev.viewport.zoom === next.viewport.zoom &&
      prev.stageWidth === next.stageWidth &&
      prev.stageHeight === next.stageHeight
    ) {
      return;
    }
    this.snapshot = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  subscribe(listener: (snap: BoardViewportSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export interface CardViewportSlice {
  /** Local unrotated card coordinates `[0..cardW, 0..cardH]`. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Zoom level at which this slice was computed. */
  readonly zoom: number;
  /** Viewport translation `(x, y)` at which this slice was computed. */
  readonly viewportX: number;
  readonly viewportY: number;
  readonly stageWidth: number;
  readonly stageHeight: number;
}

/**
 * Projects the screen viewport (`[-cushion .. stageW + cushion] × [-cushion .. stageH + cushion]`)
 * into a potentially rotated card's local `[0..cardW, 0..cardH]` coordinate space,
 * returning `null` if the card does not intersect the padded viewport.
 */
export function computeCardViewportSlice(input: {
  readonly cardX: number;
  readonly cardY: number;
  readonly cardW: number;
  readonly cardH: number;
  readonly rotationDeg: number;
  readonly viewport: BoardViewport;
  readonly stageWidth: number;
  readonly stageHeight: number;
  readonly cushionScreenPx?: number;
}): CardViewportSlice | null {
  const { cardX, cardY, cardW, cardH, rotationDeg, viewport, stageWidth, stageHeight } = input;
  const zoom = viewport.zoom;
  if (cardW <= 0 || cardH <= 0 || stageWidth <= 0 || stageHeight <= 0 || !(zoom > 0)) {
    return null;
  }

  const cushion = input.cushionScreenPx ?? DETAIL_SLICE_SCREEN_CUSHION_PX;
  const sx0 = -cushion;
  const sy0 = -cushion;
  const sx1 = stageWidth + cushion;
  const sy1 = stageHeight + cushion;

  const cx = cardX + cardW / 2;
  const cy = cardY + cardH / 2;
  const rad = (-rotationDeg * Math.PI) / 180;
  const cos = rotationDeg ? Math.cos(rad) : 1;
  const sin = rotationDeg ? Math.sin(rad) : 0;

  const screenCorners: readonly [number, number][] = [
    [sx0, sy0],
    [sx1, sy0],
    [sx0, sy1],
    [sx1, sy1],
  ];

  let minLX = Infinity;
  let minLY = Infinity;
  let maxLX = -Infinity;
  let maxLY = -Infinity;

  for (const [sx, sy] of screenCorners) {
    const wx = (sx - viewport.x) / zoom;
    const wy = (sy - viewport.y) / zoom;
    const dx = wx - cx;
    const dy = wy - cy;
    const lx = cardW / 2 + dx * cos - dy * sin;
    const ly = cardH / 2 + dx * sin + dy * cos;
    if (lx < minLX) minLX = lx;
    if (ly < minLY) minLY = ly;
    if (lx > maxLX) maxLX = lx;
    if (ly > maxLY) maxLY = ly;
  }

  const x0 = Math.max(0, minLX);
  const y0 = Math.max(0, minLY);
  const x1 = Math.min(cardW, maxLX);
  const y1 = Math.min(cardH, maxLY);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0.01 || h <= 0.01) {
    return null;
  }

  return {
    x: x0,
    y: y0,
    w,
    h,
    zoom,
    viewportX: viewport.x,
    viewportY: viewport.y,
    stageWidth,
    stageHeight,
  };
}

/**
 * Checks whether an already-rendered `CardViewportSlice` still covers the live
 * unpadded screen viewport with tolerable zoom drift, allowing zero-cost GPU
 * compositor panning/zooming between re-blits.
 */
export function isSliceStillCoveringViewport(
  rendered: CardViewportSlice,
  live: BoardViewportSnapshot,
  card: {
    readonly cardX: number;
    readonly cardY: number;
    readonly cardW: number;
    readonly cardH: number;
    readonly rotationDeg: number;
  },
): boolean {
  const liveZoom = live.viewport.zoom;
  if (!(liveZoom > 0) || !(rendered.zoom > 0)) return false;
  const zoomRatio = liveZoom / rendered.zoom;
  if (zoomRatio > 1.35 || zoomRatio < 1 / 1.35) {
    return false;
  }

  // Require the current visible viewport (+ 32px safety margin) to lie inside `rendered`
  const required = computeCardViewportSlice({
    ...card,
    viewport: live.viewport,
    stageWidth: live.stageWidth,
    stageHeight: live.stageHeight,
    cushionScreenPx: 32,
  });
  if (!required) return true;

  const eps = 0.25 / Math.max(1, liveZoom);
  return (
    required.x >= rendered.x - eps &&
    required.y >= rendered.y - eps &&
    required.x + required.w <= rendered.x + rendered.w + eps &&
    required.y + required.h <= rendered.y + rendered.h + eps
  );
}

export interface CoverCropMapping {
  readonly imgBoxLeft: number;
  readonly imgBoxTop: number;
  readonly imgBoxW: number;
  readonly imgBoxH: number;
  readonly coverScale: number;
  readonly srcOffsetX: number;
  readonly srcOffsetY: number;
}

export function computeCoverCropMapping(input: {
  readonly cardW: number;
  readonly cardH: number;
  readonly naturalW: number;
  readonly naturalH: number;
  readonly crop: CropRect;
}): CoverCropMapping {
  const cw = Math.max(0.05, input.crop.w);
  const ch = Math.max(0.05, input.crop.h);
  const imgBoxW = input.cardW / cw;
  const imgBoxH = input.cardH / ch;
  const imgBoxLeft = (-input.crop.x / cw) * input.cardW;
  const imgBoxTop = (-input.crop.y / ch) * input.cardH;

  const coverScale = Math.max(
    imgBoxW / Math.max(1, input.naturalW),
    imgBoxH / Math.max(1, input.naturalH),
  );
  const visSrcW = imgBoxW / coverScale;
  const visSrcH = imgBoxH / coverScale;
  const srcOffsetX = (input.naturalW - visSrcW) / 2;
  const srcOffsetY = (input.naturalH - visSrcH) / 2;

  return {
    imgBoxLeft,
    imgBoxTop,
    imgBoxW,
    imgBoxH,
    coverScale,
    srcOffsetX,
    srcOffsetY,
  };
}

export function sourcePointToCardLocal(
  sx: number,
  sy: number,
  mapping: CoverCropMapping,
  flipX: boolean,
  flipY: boolean,
): { lx: number; ly: number } {
  const ubx = (sx - mapping.srcOffsetX) * mapping.coverScale;
  const uby = (sy - mapping.srcOffsetY) * mapping.coverScale;
  return {
    lx: flipX ? mapping.imgBoxLeft + mapping.imgBoxW - ubx : mapping.imgBoxLeft + ubx,
    ly: flipY ? mapping.imgBoxTop + mapping.imgBoxH - uby : mapping.imgBoxTop + uby,
  };
}

/** Keep the browser layout box integral. Project its pixels into the exact
 * card rectangle, including negative extents for mirrored overviews. */
export function rasterToCardTransform(
  rect: Pick<CardViewportSlice, 'x' | 'y' | 'w' | 'h'>,
  width: number,
  height: number,
): string {
  return `matrix(${rect.w / width},0,0,${rect.h / height},${rect.x},${rect.y})`;
}

export interface ImageDetailTile {
  /** Core non-overlapping source rectangle in `[0..naturalW, 0..naturalH]`. */
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
  /** Offset of `(sx, sy)` inside `bitmap` (accounts for interior overlap skirt). */
  readonly innerX: number;
  readonly innerY: number;
  readonly bitmapWidth: number;
  readonly bitmapHeight: number;
  readonly bitmap: ImageBitmap;
}

export interface LargeImageMidMipResult {
  readonly isLarge: boolean;
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  /** Either the lightweight `<= 2048px` `blob:` URL (for large images) or original `sourceUrl`. */
  readonly displayUrl: string;
}

export interface LargeImageDetailPyramid {
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly tiles: readonly ImageDetailTile[];
  readonly totalBytes: number;
}

interface CacheEntry {
  readonly key: string;
  sourceUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  isLarge: boolean;
  midMipUrl: string | null;
  ownBlobUrl: boolean;
  midMipPromise: Promise<LargeImageMidMipResult> | null;
  pyramid: LargeImageDetailPyramid | null;
  pyramidPromise: Promise<LargeImageDetailPyramid | null> | null;
  refCount: number;
  lastUsedAt: number;
}

export function isEligibleForLargeImagePyramid(input: {
  readonly naturalWidth: number;
  readonly naturalHeight: number;
  readonly isGif: boolean;
  readonly fileName: string;
  readonly src: string;
}): boolean {
  if (input.isGif) return false;
  if (/\.svg$/iu.test(input.fileName.trim())) return false;
  const cleanSrc = input.src.split(/[?#]/u, 1)[0] ?? '';
  if (/\.svg$/iu.test(cleanSrc) || /^data:image\/svg\+xml/iu.test(input.src)) {
    return false;
  }
  return (
    input.naturalWidth > BOARD_MID_MIP_MAX_EDGE ||
    input.naturalHeight > BOARD_MID_MIP_MAX_EDGE
  );
}

function decodeHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => resolve(img), () => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img);
          else reject(new Error('Image decode failed'));
        });
      } else {
        resolve(img);
      }
    };
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = url;
  });
}

function canvasToBlobWithFallback(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (webpBlob) => {
        if (webpBlob && webpBlob.size > 0) {
          resolve(webpBlob);
          return;
        }
        canvas.toBlob((pngBlob) => resolve(pngBlob), 'image/png');
      },
      'image/webp',
      0.92,
    );
  });
}

async function buildMidMipBlobUrl(
  source: ImageBitmap | HTMLImageElement,
  nw: number,
  nh: number,
  maxEdge = BOARD_MID_MIP_MAX_EDGE,
): Promise<string | null> {
  if (nw <= 0 || nh <= 0) return null;
  const scale = Math.min(1, maxEdge / Math.max(nw, nh));
  const targetW = Math.max(1, Math.round(nw * scale));
  const targetH = Math.max(1, Math.round(nh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, targetW, targetH);

  const blob = await canvasToBlobWithFallback(canvas);
  canvas.width = 1;
  canvas.height = 1;
  if (!blob) return null;

  const blobUrl = URL.createObjectURL(blob);
  // Pre-decode the lightweight mip before handing it to <img> so LOD swaps never flash.
  try {
    const warm = await decodeHtmlImage(blobUrl);
    warm.src = '';
  } catch {
    URL.revokeObjectURL(blobUrl);
    return null;
  }
  return blobUrl;
}

/**
 * Slices an ALREADY-decoded monolithic `ImageBitmap` (or fallback `HTMLImageElement`)
 * into `2048×2048` (+ overlap skirt) `ImageBitmap` tiles.
 * Decoding into a single `ImageBitmap` first is critical: calling
 * `createImageBitmap(htmlImg, sx, sy, sw, sh)` 30 times on a 90+ MP `HTMLImageElement`
 * forces Blink to re-run PNG/JPEG decompression on every batch because 360+ MB exceeds
 * Blink's per-entry `ImageDecodingStore` cache, whereas sub-cropping an `ImageBitmap`
 * performs direct `SkImage` subsetting with zero PNG re-decoding.
 */
async function sliceDecodedSourceIntoTiles(
  decodedSource: ImageBitmap | HTMLImageElement,
  nw: number,
  nh: number,
  shouldAbort?: () => boolean,
): Promise<LargeImageDetailPyramid | null> {
  if (typeof createImageBitmap !== 'function' || nw <= 0 || nh <= 0) return null;

  const step = BOARD_DETAIL_TILE_EDGE;
  const skirt = BOARD_DETAIL_TILE_SKIRT;
  const specs: Array<{
    sx: number;
    sy: number;
    sw: number;
    sh: number;
    bx: number;
    by: number;
    bw: number;
    bh: number;
  }> = [];

  for (let sy = 0; sy < nh; sy += step) {
    const sh = Math.min(step, nh - sy);
    const by0 = Math.max(0, sy - skirt);
    const by1 = Math.min(nh, sy + sh + skirt);
    for (let sx = 0; sx < nw; sx += step) {
      const sw = Math.min(step, nw - sx);
      const bx0 = Math.max(0, sx - skirt);
      const bx1 = Math.min(nw, sx + sw + skirt);
      specs.push({
        sx,
        sy,
        sw,
        sh,
        bx: bx0,
        by: by0,
        bw: bx1 - bx0,
        bh: by1 - by0,
      });
    }
  }

  const tiles: ImageDetailTile[] = [];
  let totalBytes = 0;
  const BATCH_SIZE = 8;

  try {
    for (let i = 0; i < specs.length; i += BATCH_SIZE) {
      if (shouldAbort?.()) {
        for (const t of tiles) t.bitmap.close();
        return null;
      }
      const chunk = specs.slice(i, i + BATCH_SIZE);
      const bitmaps = await Promise.all(
        chunk.map((s) => createImageBitmap(decodedSource, s.bx, s.by, s.bw, s.bh)),
      );
      for (let j = 0; j < chunk.length; j += 1) {
        const s = chunk[j]!;
        const bitmap = bitmaps[j]!;
        totalBytes += s.bw * s.bh * 4;
        tiles.push({
          sx: s.sx,
          sy: s.sy,
          sw: s.sw,
          sh: s.sh,
          innerX: s.sx - s.bx,
          innerY: s.sy - s.by,
          bitmapWidth: s.bw,
          bitmapHeight: s.bh,
          bitmap,
        });
      }
    }
  } catch {
    for (const t of tiles) {
      try {
        t.bitmap.close();
      } catch {
        // Ignore close errors during cleanup.
      }
    }
    return null;
  }

  return {
    naturalWidth: nw,
    naturalHeight: nh,
    tiles,
    totalBytes,
  };
}

function closePyramid(pyramid: LargeImageDetailPyramid | null): void {
  if (!pyramid) return;
  for (const tile of pyramid.tiles) {
    try {
      tile.bitmap.close();
    } catch {
      // Ignore already-closed ImageBitmaps.
    }
  }
}

export function drawSliceFromTilePyramid(input: {
  readonly canvas: HTMLCanvasElement;
  readonly pyramid: LargeImageDetailPyramid;
  readonly slice: CardViewportSlice;
  readonly cardW: number;
  readonly cardH: number;
  readonly crop: CropRect;
  readonly flipX: boolean;
  readonly flipY: boolean;
  readonly zoom: number;
  readonly devicePixelRatio?: number;
}): boolean {
  const { canvas, pyramid, slice, cardW, cardH, crop, flipX, flipY, zoom } = input;
  if (slice.w <= 0 || slice.h <= 0 || !(zoom > 0) || pyramid.tiles.length === 0) {
    return false;
  }

  const dpr = Math.max(1, Math.min(3, input.devicePixelRatio ?? (window.devicePixelRatio || 1)));
  const rawW = Math.max(1, Math.round(slice.w * zoom * dpr));
  const rawH = Math.max(1, Math.round(slice.h * zoom * dpr));
  const downClamp = Math.min(1, MAX_DETAIL_CANVAS_EDGE / Math.max(rawW, rawH));
  const targetW = Math.max(1, Math.round(rawW * downClamp));
  const targetH = Math.max(1, Math.round(rawH * downClamp));

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.clearRect(0, 0, targetW, targetH);

  const mapping = computeCoverCropMapping({
    cardW,
    cardH,
    naturalW: pyramid.naturalWidth,
    naturalH: pyramid.naturalHeight,
    crop,
  });

  const scaleCanvasX = targetW / slice.w;
  const scaleCanvasY = targetH / slice.h;

  // Switch to crisp nearest-neighbor pixel inspection when 1 source pixel >= 4 canvas pixels
  const canvasPxPerSourcePx = mapping.coverScale * scaleCanvasX;
  ctx.imageSmoothingEnabled = canvasPxPerSourcePx < 4;
  if (ctx.imageSmoothingEnabled) {
    ctx.imageSmoothingQuality = 'high';
  }

  let drewAny = false;
  for (const tile of pyramid.tiles) {
    const c0 = sourcePointToCardLocal(tile.sx, tile.sy, mapping, flipX, flipY);
    const c1 = sourcePointToCardLocal(
      tile.sx + tile.sw,
      tile.sy + tile.sh,
      mapping,
      flipX,
      flipY,
    );

    const px0 = (c0.lx - slice.x) * scaleCanvasX;
    const py0 = (c0.ly - slice.y) * scaleCanvasY;
    const px1 = (c1.lx - slice.x) * scaleCanvasX;
    const py1 = (c1.ly - slice.y) * scaleCanvasY;

    // Assign each backing pixel to exactly one tile, including for flipped or
    // translucent images. Only the clip is snapped. The continuous source
    // transform and the entire skirt must survive for filtering at the join.
    const left = Math.max(0, Math.round(Math.min(px0, px1)));
    const right = Math.min(targetW, Math.round(Math.max(px0, px1)));
    const top = Math.max(0, Math.round(Math.min(py0, py1)));
    const bottom = Math.min(targetH, Math.round(Math.max(py0, py1)));
    if (right <= left || bottom <= top) continue;

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    ctx.translate(px0, py0);
    ctx.scale((px1 - px0) / tile.sw, (py1 - py0) / tile.sh);
    ctx.drawImage(tile.bitmap, -tile.innerX, -tile.innerY);
    ctx.restore();
    drewAny = true;
  }

  return drewAny;
}

class BoardLargeImageCacheManager {
  private readonly entries = new Map<string, CacheEntry>();
  private totalPyramidBytes = 0;

  retain(key: string): void {
    const entry = this.entries.get(key);
    if (entry) {
      entry.refCount += 1;
      entry.lastUsedAt = Date.now();
    }
  }

  release(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    entry.refCount = Math.max(0, entry.refCount - 1);
    entry.lastUsedAt = Date.now();
    this.evictIfNeeded();
  }

  private getOrCreateEntry(key: string, sourceUrl: string): CacheEntry {
    const existing = this.entries.get(key);
    if (existing) {
      if (existing.sourceUrl !== sourceUrl) {
        // Underlying URL upgraded (e.g. thumbnail -> full preview): reset entry.
        if (existing.ownBlobUrl && existing.midMipUrl) {
          URL.revokeObjectURL(existing.midMipUrl);
        }
        if (existing.pyramid) {
          this.totalPyramidBytes = Math.max(0, this.totalPyramidBytes - existing.pyramid.totalBytes);
          closePyramid(existing.pyramid);
        }
        existing.sourceUrl = sourceUrl;
        existing.naturalWidth = 0;
        existing.naturalHeight = 0;
        existing.isLarge = false;
        existing.midMipUrl = null;
        existing.ownBlobUrl = false;
        existing.midMipPromise = null;
        existing.pyramid = null;
        existing.pyramidPromise = null;
      }
      existing.lastUsedAt = Date.now();
      return existing;
    }

    const created: CacheEntry = {
      key,
      sourceUrl,
      naturalWidth: 0,
      naturalHeight: 0,
      isLarge: false,
      midMipUrl: null,
      ownBlobUrl: false,
      midMipPromise: null,
      pyramid: null,
      pyramidPromise: null,
      refCount: 0,
      lastUsedAt: Date.now(),
    };
    this.entries.set(key, created);
    return created;
  }

  async acquireMidMip(input: {
    readonly cacheKey: string;
    readonly sourceUrl: string;
    readonly isGif: boolean;
    readonly fileName: string;
    readonly eagerTiles?: boolean;
  }): Promise<LargeImageMidMipResult> {
    const entry = this.getOrCreateEntry(input.cacheKey, input.sourceUrl);
    if (entry.midMipUrl && entry.naturalWidth > 0) {
      if (input.eagerTiles && !entry.pyramid && !entry.pyramidPromise) {
        void this.acquireDetailPyramid(input.cacheKey, input.sourceUrl);
      }
      return {
        isLarge: entry.isLarge,
        naturalWidth: entry.naturalWidth,
        naturalHeight: entry.naturalHeight,
        displayUrl: entry.midMipUrl,
      };
    }
    if (entry.midMipPromise) {
      if (input.eagerTiles && !entry.pyramid && !entry.pyramidPromise) {
        void entry.midMipPromise
          .then(() => {
            if (!entry.pyramid && !entry.pyramidPromise && entry.isLarge) {
              void this.acquireDetailPyramid(input.cacheKey, input.sourceUrl);
            }
          })
          .catch(() => undefined);
      }
      return entry.midMipPromise;
    }

    const targetUrl = input.sourceUrl;
    const promise = (async (): Promise<LargeImageMidMipResult> => {
      const img = await decodeHtmlImage(targetUrl);
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      const large = isEligibleForLargeImagePyramid({
        naturalWidth: nw,
        naturalHeight: nh,
        isGif: input.isGif,
        fileName: input.fileName,
        src: targetUrl,
      });

      if (!large) {
        img.src = '';
        if (entry.sourceUrl === targetUrl) {
          entry.naturalWidth = nw;
          entry.naturalHeight = nh;
          entry.isLarge = false;
          entry.midMipUrl = targetUrl;
          entry.ownBlobUrl = false;
          entry.midMipPromise = null;
        }
        return {
          isLarge: false,
          naturalWidth: nw,
          naturalHeight: nh,
          displayUrl: targetUrl,
        };
      }

      let fullBitmap: ImageBitmap | null = null;
      if (typeof createImageBitmap === 'function') {
        try {
          fullBitmap = await createImageBitmap(img);
        } catch {
          fullBitmap = null;
        }
      }
      // Release raw HTMLImageElement right away once fullBitmap is materialized
      const decodeSource: ImageBitmap | HTMLImageElement = fullBitmap ?? img;
      if (fullBitmap) {
        img.src = '';
      }

      const mipBlobUrl = await buildMidMipBlobUrl(decodeSource, nw, nh);
      const estimatedBytes = nw * nh * 4;
      const shouldSliceNow =
        entry.sourceUrl === targetUrl &&
        !entry.pyramid &&
        (Boolean(input.eagerTiles) || this.totalPyramidBytes + estimatedBytes <= MAX_CACHED_PYRAMID_BYTES);

      if (shouldSliceNow) {
        const pyramid = await sliceDecodedSourceIntoTiles(
          decodeSource,
          nw,
          nh,
          () => entry.sourceUrl !== targetUrl,
        );
        if (pyramid && entry.sourceUrl === targetUrl) {
          entry.pyramid = pyramid;
          this.totalPyramidBytes += pyramid.totalBytes;
          this.evictPyramidsIfNeeded(entry.key);
        } else {
          closePyramid(pyramid);
        }
      }

      if (fullBitmap) {
        try {
          fullBitmap.close();
        } catch {
          // Ignore close errors.
        }
      } else {
        img.src = '';
      }

      if (entry.sourceUrl !== targetUrl) {
        if (mipBlobUrl) URL.revokeObjectURL(mipBlobUrl);
        return {
          isLarge: true,
          naturalWidth: nw,
          naturalHeight: nh,
          displayUrl: targetUrl,
        };
      }

      entry.naturalWidth = nw;
      entry.naturalHeight = nh;
      entry.isLarge = true;
      entry.midMipUrl = mipBlobUrl ?? targetUrl;
      entry.ownBlobUrl = Boolean(mipBlobUrl);
      entry.midMipPromise = null;
      this.evictIfNeeded();

      return {
        isLarge: true,
        naturalWidth: nw,
        naturalHeight: nh,
        displayUrl: entry.midMipUrl,
      };
    })().catch((err) => {
      if (entry.sourceUrl === targetUrl) {
        entry.midMipPromise = null;
      }
      throw err;
    });

    entry.midMipPromise = promise;
    return promise;
  }

  getCachedDetailPyramid(cacheKey: string, sourceUrl: string): LargeImageDetailPyramid | null {
    const entry = this.entries.get(cacheKey);
    if (!entry || entry.sourceUrl !== sourceUrl || !entry.pyramid) return null;
    entry.lastUsedAt = Date.now();
    return entry.pyramid;
  }

  async acquireDetailPyramid(
    cacheKey: string,
    sourceUrl: string,
  ): Promise<LargeImageDetailPyramid | null> {
    const entry = this.getOrCreateEntry(cacheKey, sourceUrl);
    if (entry.pyramid) {
      entry.lastUsedAt = Date.now();
      return entry.pyramid;
    }
    if (entry.pyramidPromise) {
      return entry.pyramidPromise;
    }

    const targetUrl = sourceUrl;
    const promise = (async (): Promise<LargeImageDetailPyramid | null> => {
      const img = await decodeHtmlImage(targetUrl);
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      let fullBitmap: ImageBitmap | null = null;
      if (typeof createImageBitmap === 'function') {
        try {
          fullBitmap = await createImageBitmap(img);
        } catch {
          fullBitmap = null;
        }
      }
      if (fullBitmap) {
        img.src = '';
      }
      const pyramid = await sliceDecodedSourceIntoTiles(
        fullBitmap ?? img,
        nw,
        nh,
        () => entry.sourceUrl !== targetUrl,
      );
      if (fullBitmap) {
        try {
          fullBitmap.close();
        } catch {
          // Ignore close errors.
        }
      } else {
        img.src = '';
      }
      if (!pyramid || entry.sourceUrl !== targetUrl) {
        closePyramid(pyramid);
        if (entry.sourceUrl === targetUrl) entry.pyramidPromise = null;
        return null;
      }
      entry.naturalWidth = pyramid.naturalWidth;
      entry.naturalHeight = pyramid.naturalHeight;
      entry.pyramid = pyramid;
      entry.pyramidPromise = null;
      entry.lastUsedAt = Date.now();
      this.totalPyramidBytes += pyramid.totalBytes;
      this.evictPyramidsIfNeeded(entry.key);
      return pyramid;
    })().catch(() => {
      if (entry.sourceUrl === targetUrl) {
        entry.pyramidPromise = null;
      }
      return null;
    });

    entry.pyramidPromise = promise;
    return promise;
  }

  private evictPyramidsIfNeeded(protectedKey?: string): void {
    if (this.totalPyramidBytes <= MAX_CACHED_PYRAMID_BYTES) return;
    const candidates = [...this.entries.values()]
      .filter((e) => e.pyramid !== null && e.key !== protectedKey)
      .sort((a, b) => a.lastUsedAt - b.lastUsedAt);

    for (const candidate of candidates) {
      if (this.totalPyramidBytes <= MAX_CACHED_PYRAMID_BYTES) break;
      if (candidate.pyramid) {
        this.totalPyramidBytes = Math.max(0, this.totalPyramidBytes - candidate.pyramid.totalBytes);
        closePyramid(candidate.pyramid);
        candidate.pyramid = null;
      }
    }
  }

  private evictIfNeeded(): void {
    this.evictPyramidsIfNeeded();
    if (this.entries.size <= MAX_CACHED_ENTRIES) return;
    const unreferenced = [...this.entries.values()]
      .filter((e) => e.refCount <= 0 && !e.midMipPromise && !e.pyramidPromise)
      .sort((a, b) => a.lastUsedAt - b.lastUsedAt);

    for (const entry of unreferenced) {
      if (this.entries.size <= MAX_CACHED_ENTRIES) break;
      if (entry.ownBlobUrl && entry.midMipUrl) {
        URL.revokeObjectURL(entry.midMipUrl);
      }
      if (entry.pyramid) {
        this.totalPyramidBytes = Math.max(0, this.totalPyramidBytes - entry.pyramid.totalBytes);
        closePyramid(entry.pyramid);
      }
      this.entries.delete(entry.key);
    }
  }
}

export const boardLargeImageCache = new BoardLargeImageCacheManager();
