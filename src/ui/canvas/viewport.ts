import type { BoardItem, BoardViewport } from '../types';

export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.05;
/**
 * 64× (6400%) zoom ceiling: a 10000×8000+ reference image placed at default
 * 300px board width reaches 1:1 native pixels around ~3333% (33.3×) and ~200%
 * pixel-level inspection at 6400% (64×).
 */
export const MAX_ZOOM = 64;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToWorld(
  viewport: BoardViewport,
  screenX: number,
  screenY: number,
): { x: number; y: number } {
  return {
    x: (screenX - viewport.x) / viewport.zoom,
    y: (screenY - viewport.y) / viewport.zoom,
  };
}

export function worldToScreen(
  viewport: BoardViewport,
  worldX: number,
  worldY: number,
): { x: number; y: number } {
  return {
    x: worldX * viewport.zoom + viewport.x,
    y: worldY * viewport.zoom + viewport.y,
  };
}

export function zoomAtScreenPoint(
  viewport: BoardViewport,
  nextZoomRaw: number,
  screenX: number,
  screenY: number,
): BoardViewport {
  const nextZoom = clampZoom(nextZoomRaw);
  const world = screenToWorld(viewport, screenX, screenY);
  return {
    zoom: nextZoom,
    x: screenX - world.x * nextZoom,
    y: screenY - world.y * nextZoom,
  };
}

export function getItemBounds(item: BoardItem): WorldBounds {
  switch (item.kind) {
    case 'image':
    case 'video':
    case 'audio':
    case 'sticky':
    case 'swatch':
    case 'frame':
      return {
        minX: item.x,
        minY: item.y,
        maxX: item.x + item.w,
        maxY: item.y + item.h,
        width: item.w,
        height: item.h,
      };
    case 'text': {
      const effectiveHeight = Math.max(item.h, Math.ceil(item.fontSize * 1.4) + 12);
      return {
        minX: item.x,
        minY: item.y,
        maxX: item.x + item.w,
        maxY: item.y + effectiveHeight,
        width: item.w,
        height: effectiveHeight,
      };
    }
    case 'shape': {
      let minX = Math.min(item.x, item.x + item.w);
      let minY = Math.min(item.y, item.y + item.h);
      let maxX = Math.max(item.x, item.x + item.w);
      let maxY = Math.max(item.y, item.y + item.h);
      if (item.controlPoint && (item.shape === 'line' || item.shape === 'arrow' || item.shape === 'double-arrow')) {
        const midX = 0.25 * item.x + 0.5 * item.controlPoint.x + 0.25 * (item.x + item.w);
        const midY = 0.25 * item.y + 0.5 * item.controlPoint.y + 0.25 * (item.y + item.h);
        minX = Math.min(minX, item.controlPoint.x, midX);
        minY = Math.min(minY, item.controlPoint.y, midY);
        maxX = Math.max(maxX, item.controlPoint.x, midX);
        maxY = Math.max(maxY, item.controlPoint.y, midY);
      }
      return {
        minX,
        minY,
        maxX,
        maxY,
        width: Math.max(1, maxX - minX),
        height: Math.max(1, maxY - minY),
      };
    }
    case 'stroke': {
      if (item.points.length === 0) {
        return { minX: 0, minY: 0, maxX: 1, maxY: 1, width: 1, height: 1 };
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const [px, py] of item.points) {
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
      const pad = Math.max(4, item.strokeWidth);
      return {
        minX: minX - pad,
        minY: minY - pad,
        maxX: maxX + pad,
        maxY: maxY + pad,
        width: Math.max(1, maxX - minX + pad * 2),
        height: Math.max(1, maxY - minY + pad * 2),
      };
    }
    case 'connector': {
      let minX = Math.min(item.from.x, item.to.x);
      let minY = Math.min(item.from.y, item.to.y);
      let maxX = Math.max(item.from.x, item.to.x);
      let maxY = Math.max(item.from.y, item.to.y);
      if (item.controlPoint) {
        const midX = 0.25 * item.from.x + 0.5 * item.controlPoint.x + 0.25 * item.to.x;
        const midY = 0.25 * item.from.y + 0.5 * item.controlPoint.y + 0.25 * item.to.y;
        minX = Math.min(minX, item.controlPoint.x, midX);
        minY = Math.min(minY, item.controlPoint.y, midY);
        maxX = Math.max(maxX, item.controlPoint.x, midX);
        maxY = Math.max(maxY, item.controlPoint.y, midY);
      }
      return {
        minX: minX - 8,
        minY: minY - 8,
        maxX: maxX + 8,
        maxY: maxY + 8,
        width: Math.max(16, maxX - minX + 16),
        height: Math.max(16, maxY - minY + 16),
      };
    }
    case 'pin': {
      return {
        minX: item.x - 16,
        minY: item.y - 16,
        maxX: item.x + 16,
        maxY: item.y + 16,
        width: 32,
        height: 32,
      };
    }
  }
}

export function getCombinedBounds(items: readonly BoardItem[]): WorldBounds | null {
  if (items.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const item of items) {
    if (item.hidden) continue;
    const b = getItemBounds(item);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  if (!Number.isFinite(minX)) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function fitBoundsInViewport(
  bounds: WorldBounds,
  canvasWidth: number,
  canvasHeight: number,
  paddingPx = 64,
): BoardViewport {
  const usableW = Math.max(120, canvasWidth - paddingPx * 2);
  const usableH = Math.max(120, canvasHeight - paddingPx * 2);
  const zoom = clampZoom(Math.min(usableW / bounds.width, usableH / bounds.height, 1.5));
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  return {
    zoom,
    x: canvasWidth / 2 - centerX * zoom,
    y: canvasHeight / 2 - centerY * zoom,
  };
}

export function rectsIntersect(a: WorldBounds, b: WorldBounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export interface BoardWheelSample {
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly deltaX: number;
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly wheelDeltaY?: number;
}

export interface BoardWheelSessionState {
  lastIntent: 'pan' | 'zoom' | null;
  lastEventAt: number;
}

const WHEEL_SESSION_LOCK_MS = 200;

/**
 * Distinguish trackpad two-finger pan / pinch-zoom from discrete mouse wheel zoom.
 * On macOS, an active two-finger pan stream stays locked to `pan` for a short window
 * so high-velocity inertial vertical flings do not suddenly flip into zoom.
 */
export function classifyBoardWheelGesture(
  sample: BoardWheelSample,
  state: BoardWheelSessionState,
  isMac: boolean,
  nowMs: number = Date.now(),
): 'pan' | 'zoom' {
  const absX = Math.abs(sample.deltaX);
  const absY = Math.abs(sample.deltaY);
  let intent: 'pan' | 'zoom';

  if (sample.ctrlKey || sample.metaKey) {
    intent = absX > absY * 2 ? 'pan' : 'zoom';
  } else if (sample.deltaMode !== 0) {
    intent = 'zoom';
  } else if (isMac && state.lastIntent === 'pan' && nowMs - state.lastEventAt <= WHEEL_SESSION_LOCK_MS) {
    intent = 'pan';
  } else if (isMac) {
    const hasTrackpadWheelDelta = typeof sample.wheelDeltaY === 'number'
      && Number.isFinite(sample.wheelDeltaY)
      && sample.wheelDeltaY !== 0
      && (Math.abs(sample.wheelDeltaY) < 120 || sample.wheelDeltaY % 120 !== 0);
    const isPan = sample.deltaX !== 0
      || !Number.isInteger(sample.deltaX)
      || !Number.isInteger(sample.deltaY)
      || absY < 40
      || hasTrackpadWheelDelta;
    intent = isPan ? 'pan' : 'zoom';
  } else {
    const isPan = sample.deltaX !== 0
      || !Number.isInteger(sample.deltaX)
      || !Number.isInteger(sample.deltaY);
    intent = isPan ? 'pan' : 'zoom';
  }

  state.lastIntent = intent;
  state.lastEventAt = nowMs;
  return intent;
}
