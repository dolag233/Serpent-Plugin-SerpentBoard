import type { BoardItem, StrokeBoardItem } from '../types';

export interface EraseResult {
  items: BoardItem[];
  changed: boolean;
}

function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function segmentIntersectsStrokeBbox(
  points: ReadonlyArray<[number, number]>,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  pad: number,
): boolean {
  if (points.length === 0) return false;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [px, py] of points) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  const segMinX = Math.min(x1, x2) - pad;
  const segMinY = Math.min(y1, y2) - pad;
  const segMaxX = Math.max(x1, x2) + pad;
  const segMaxY = Math.max(y1, y2) + pad;
  return !(maxX < segMinX || minX > segMaxX || maxY < segMinY || minY > segMaxY);
}

function splitStrokeAlongEraser(
  stroke: StrokeBoardItem,
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  radius: number,
  nextId: () => string,
): { replacement: StrokeBoardItem[]; erased: boolean } {
  const threshold = radius + stroke.strokeWidth * 0.5;
  if (!segmentIntersectsStrokeBbox(stroke.points, p0.x, p0.y, p1.x, p1.y, threshold)) {
    return { replacement: [stroke], erased: false };
  }

  // Sub-divide long point-to-point spans so erasing cleanly cuts straight fast strokes too.
  const sampled: Array<[number, number]> = [];
  const stepMax = Math.max(4, radius * 0.6);
  for (let i = 0; i < stroke.points.length; i += 1) {
    const cur = stroke.points[i]!;
    sampled.push(cur);
    if (i < stroke.points.length - 1) {
      const nxt = stroke.points[i + 1]!;
      const dist = Math.hypot(nxt[0] - cur[0], nxt[1] - cur[1]);
      if (dist > stepMax) {
        const steps = Math.min(32, Math.floor(dist / stepMax));
        for (let s = 1; s <= steps; s += 1) {
          const t = s / (steps + 1);
          sampled.push([cur[0] + (nxt[0] - cur[0]) * t, cur[1] + (nxt[1] - cur[1]) * t]);
        }
      }
    }
  }

  const runs: Array<Array<[number, number]>> = [];
  let currentRun: Array<[number, number]> = [];
  let hitAny = false;

  for (const pt of sampled) {
    const d = pointToSegmentDistance(pt[0], pt[1], p0.x, p0.y, p1.x, p1.y);
    if (d <= threshold) {
      hitAny = true;
      if (currentRun.length >= 2) runs.push(currentRun);
      currentRun = [];
    } else {
      currentRun.push(pt);
    }
  }
  if (currentRun.length >= 2) runs.push(currentRun);

  if (!hitAny) {
    return { replacement: [stroke], erased: false };
  }

  const replacement = runs.map((pts, index) => ({
    ...stroke,
    id: index === 0 ? stroke.id : nextId(),
    points: pts,
  }));
  return { replacement, erased: true };
}

/**
 * Erases intersecting segments of unlocked freehand strokes (splitting strokes
 * around the erased gap rather than deleting whole items on click).
 */
export function eraseStrokesAlongSegment(
  items: readonly BoardItem[],
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  radius: number,
  nextId: () => string = () => crypto.randomUUID(),
): EraseResult {
  let changed = false;
  const nextItems: BoardItem[] = [];
  for (const item of items) {
    if (item.kind !== 'stroke' || item.locked || item.hidden) {
      nextItems.push(item);
      continue;
    }
    const { replacement, erased } = splitStrokeAlongEraser(item, p0, p1, radius, nextId);
    if (erased) {
      changed = true;
      nextItems.push(...replacement);
    } else {
      nextItems.push(item);
    }
  }
  return { items: nextItems, changed };
}
