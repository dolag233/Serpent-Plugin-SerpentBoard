import type { AssetSummary, BoardItem } from '../types';
import { computeSnapDelta, type SnapGuide } from './layout';
import type { WorldBounds } from './viewport';

export interface BoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Compute Photoshop-style shape/frame bounds from anchor `(start)` and cursor `(current)`.
 * - `constrainAspect` (`Shift`): forces 1:1 square / perfect circle in the drag quadrant.
 * - `fromCenter` (`Alt`): treats `start` as the center instead of a corner.
 */
export function computeModifiedBoxDraw(
  start: { x: number; y: number },
  current: { x: number; y: number },
  options: { constrainAspect: boolean; fromCenter: boolean },
): BoxRect {
  let dx = current.x - start.x;
  let dy = current.y - start.y;

  if (options.constrainAspect) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = (dx >= 0 ? 1 : -1) * side;
    dy = (dy >= 0 ? 1 : -1) * side;
  }

  if (options.fromCenter) {
    const hw = Math.abs(dx);
    const hh = Math.abs(dy);
    return {
      x: start.x - hw,
      y: start.y - hh,
      w: hw * 2,
      h: hh * 2,
    };
  }

  return {
    x: dx >= 0 ? start.x : start.x + dx,
    y: dy >= 0 ? start.y : start.y + dy,
    w: Math.abs(dx),
    h: Math.abs(dy),
  };
}

/**
 * Compute line/arrow endpoints with optional 15° angle snap (`Shift`) and
 * center-out symmetry (`Alt`).
 */
export function computeModifiedLineSegment(
  start: { x: number; y: number },
  current: { x: number; y: number },
  options: { snapAngle: boolean; fromCenter: boolean },
): { x1: number; y1: number; dx: number; dy: number } {
  let vx = current.x - start.x;
  let vy = current.y - start.y;

  if (options.snapAngle) {
    const angle = Math.atan2(vy, vx);
    const snapped = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
    const dist = Math.hypot(vx, vy);
    vx = Math.cos(snapped) * dist;
    vy = Math.sin(snapped) * dist;
  }

  if (options.fromCenter) {
    return {
      x1: start.x - vx,
      y1: start.y - vy,
      dx: vx * 2,
      dy: vy * 2,
    };
  }

  return {
    x1: start.x,
    y1: start.y,
    dx: vx,
    dy: vy,
  };
}

/**
 * Resize a rectangular bounding box cleanly across all 8 handles with optional
 * Photoshop-style aspect lock (`Shift`) and center-out symmetry (`Alt`).
 */
export function computeModifiedResizeBox(
  orig: { x: number; y: number; w: number; h: number },
  handle: string,
  dx: number,
  dy: number,
  minW: number,
  minH: number,
  options: { keepAspect: boolean; fromCenter: boolean },
): BoxRect {
  const hasW = handle.includes('w');
  const hasE = handle.includes('e');
  const hasN = handle.includes('n');
  const hasS = handle.includes('s');
  const origCx = orig.x + orig.w / 2;
  const origCy = orig.y + orig.h / 2;
  const ratio = Math.max(0.05, orig.w / Math.max(1, orig.h));

  let minX = orig.x;
  let maxX = orig.x + orig.w;
  let minY = orig.y;
  let maxY = orig.y + orig.h;

  if (options.fromCenter) {
    if (hasE || hasW) {
      const signed = hasE ? dx : -dx;
      const halfW = Math.max(minW / 2, orig.w / 2 + signed);
      minX = origCx - halfW;
      maxX = origCx + halfW;
    }
    if (hasN || hasS) {
      const signed = hasS ? dy : -dy;
      const halfH = Math.max(minH / 2, orig.h / 2 + signed);
      minY = origCy - halfH;
      maxY = origCy + halfH;
    }
  } else {
    if (hasE) maxX = Math.max(minX + minW, orig.x + orig.w + dx);
    if (hasS) maxY = Math.max(minY + minH, orig.y + orig.h + dy);
    if (hasW) minX = Math.min(maxX - minW, orig.x + dx);
    if (hasN) minY = Math.min(maxY - minH, orig.y + dy);
  }

  let w = maxX - minX;
  let h = maxY - minY;

  if (options.keepAspect) {
    const horizScale = Math.abs(dx) / Math.max(1, orig.w);
    const vertScale = Math.abs(dy) / Math.max(1, orig.h);
    const useHeightPrimary = !hasE && !hasW
      ? true
      : (hasN || hasS) && vertScale > horizScale;
    if (useHeightPrimary) {
      w = Math.max(minW, h * ratio);
      h = w / ratio;
    } else {
      h = Math.max(minH, w / ratio);
      w = h * ratio;
    }
    if (h < minH) {
      h = minH;
      w = h * ratio;
    }
    if (w < minW) {
      w = minW;
      h = w / ratio;
    }

    if (options.fromCenter) {
      minX = origCx - w / 2;
      minY = origCy - h / 2;
    } else {
      minX = hasW ? maxX - w : hasE ? minX : origCx - w / 2;
      minY = hasN ? maxY - h : hasS ? minY : origCy - h / 2;
    }
  }

  return { x: minX, y: minY, w, h };
}

/**
 * Constrain a drag delta to horizontal or vertical when `Shift` is held.
 */
export function constrainDragDeltaAxis(
  dx: number,
  dy: number,
  constrainAxis: boolean,
): { dx: number; dy: number } {
  if (!constrainAxis) return { dx, dy };
  return Math.abs(dx) >= Math.abs(dy) ? { dx, dy: 0 } : { dx: 0, dy };
}

/**
 * Collect only unlocked item ids from a candidate selection set so dragging an
 * unlocked node alongside locked nodes never moves locked items.
 */
export function filterUnlockedSelectionIds(
  items: readonly BoardItem[],
  candidateIds: ReadonlySet<string>,
): Set<string> {
  const dragIds = new Set<string>();
  for (const item of items) {
    if (candidateIds.has(item.id) && !item.locked) {
      dragIds.add(item.id);
    }
  }
  return dragIds;
}

export interface LinkedDropSlot {
  asset: AssetSummary;
  bounds: WorldBounds;
}

/**
 * Compute world-space placement slots for inserted library assets so the
 * drag-drop translucent preview matches the final dropped coordinates exactly.
 */
export function computeLinkedInsertSlots(
  assets: readonly AssetSummary[],
  origin: { x: number; y: number },
): LinkedDropSlot[] {
  if (assets.length === 0) return [];
  if (assets.length === 1) {
    const asset = assets[0]!;
    const isAudio = asset.mediaType === 'audio';
    const ratio = asset.width && asset.height ? asset.width / asset.height : 16 / 10;
    const w = isAudio ? 360 : 300;
    const h = isAudio ? 78 : Math.max(120, Math.min(480, Math.round(w / ratio)));
    const x = Math.round(origin.x - w / 2);
    const y = Math.round(origin.y - h / 2);
    return [{ asset, bounds: { minX: x, minY: y, maxX: x + w, maxY: y + h, width: w, height: h } }];
  }

  const cols = Math.max(1, Math.ceil(Math.sqrt(assets.length)));
  const cellW = 320;
  const gap = 24;
  const startX = origin.x - ((Math.min(cols, assets.length) * (cellW + gap)) - gap) / 2;
  let cursorY = origin.y - 160;
  let rowMaxH = 0;

  return assets.map((asset, idx) => {
    const col = idx % cols;
    if (col === 0 && idx > 0) {
      cursorY += rowMaxH + gap;
      rowMaxH = 0;
    }
    const isAudio = asset.mediaType === 'audio';
    const ratio = asset.width && asset.height ? asset.width / asset.height : 16 / 10;
    const w = isAudio ? 360 : 300;
    const h = isAudio ? 78 : Math.max(120, Math.min(480, Math.round(w / ratio)));
    rowMaxH = Math.max(rowMaxH, h);
    const x = Math.round(startX + col * (cellW + gap));
    const y = Math.round(cursorY);
    return {
      asset,
      bounds: { minX: x, minY: y, maxX: x + w, maxY: y + h, width: w, height: h },
    };
  });
}

/**
 * Compute world-space placement bounds for external dropped/pasted media files.
 */
export function computeExternalFileBounds(
  count: number,
  index: number,
  origin: { x: number; y: number },
  kind: 'image' | 'video' | 'audio' = 'image',
): BoxRect {
  const w = kind === 'audio' ? 360 : kind === 'video' ? 320 : 300;
  const h = kind === 'audio' ? 78 : kind === 'video' ? 200 : 220;
  if (count <= 1) {
    return {
      x: Math.round(origin.x - w / 2),
      y: Math.round(origin.y - h / 2),
      w,
      h,
    };
  }
  const cols = Math.min(3, count);
  const rows = Math.ceil(count / 3);
  const stepX = 320;
  const stepY = 240;
  const totalW = (cols - 1) * stepX + w;
  const totalH = (rows - 1) * stepY + h;
  const col = index % 3;
  const row = Math.floor(index / 3);
  return {
    x: Math.round(origin.x - totalW / 2 + col * stepX),
    y: Math.round(origin.y - totalH / 2 + row * stepY),
    w,
    h,
  };
}

/**
 * Computes snapped world origin and alignment guides when dragging an asset or
 * external media file(s) onto the board canvas.
 */
export function computeSnappedDropPlacement(input: {
  origin: { x: number; y: number };
  otherItems: readonly BoardItem[];
  thresholdWorld: number;
  snapEnabled: boolean;
  asset?: AssetSummary | null;
  externalCount?: number;
}): { world: { x: number; y: number }; guides: SnapGuide[] } {
  if (!input.snapEnabled || input.otherItems.length === 0) {
    return { world: input.origin, guides: [] };
  }
  let movingBounds: WorldBounds | null = null;
  if (input.asset) {
    movingBounds = computeLinkedInsertSlots([input.asset], input.origin)[0]?.bounds ?? null;
  } else if ((input.externalCount ?? 0) > 0) {
    const count = Math.min(9, input.externalCount!);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < count; i += 1) {
      const box = computeExternalFileBounds(count, i, input.origin, 'image');
      minX = Math.min(minX, box.x);
      minY = Math.min(minY, box.y);
      maxX = Math.max(maxX, box.x + box.w);
      maxY = Math.max(maxY, box.y + box.h);
    }
    movingBounds = {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    };
  }
  if (!movingBounds) {
    return { world: input.origin, guides: [] };
  }
  const snap = computeSnapDelta(movingBounds, input.otherItems, input.thresholdWorld);
  return {
    world: { x: input.origin.x + snap.dx, y: input.origin.y + snap.dy },
    guides: snap.guides,
  };
}

/**
 * Computes pixel delta for arrow-key keyboard nudging (1px default, 10px with Shift).
 */
export function computeArrowNudgeDelta(
  key: string,
  shiftKey: boolean,
): { dx: number; dy: number } | null {
  const step = shiftKey ? 10 : 1;
  switch (key) {
    case 'ArrowUp':
      return { dx: 0, dy: -step };
    case 'ArrowDown':
      return { dx: 0, dy: step };
    case 'ArrowLeft':
      return { dx: -step, dy: 0 };
    case 'ArrowRight':
      return { dx: step, dy: 0 };
    default:
      return null;
  }
}
