import type { AnchorRef, BoardItem } from '../types';
import { getItemBounds, type WorldBounds } from './viewport';

export interface SnapGuide {
  axis: 'x' | 'y';
  position: number;
  start: number;
  end: number;
}

export function computeSnapDelta(
  movingBounds: WorldBounds,
  otherItems: readonly BoardItem[],
  thresholdWorld: number,
): { dx: number; dy: number; guides: SnapGuide[] } {
  const movingX = [movingBounds.minX, (movingBounds.minX + movingBounds.maxX) / 2, movingBounds.maxX];
  const movingY = [movingBounds.minY, (movingBounds.minY + movingBounds.maxY) / 2, movingBounds.maxY];

  let bestDx = 0;
  let bestDistX = thresholdWorld + 1;
  let snapXLine: { position: number; bounds: WorldBounds } | null = null;

  let bestDy = 0;
  let bestDistY = thresholdWorld + 1;
  let snapYLine: { position: number; bounds: WorldBounds } | null = null;

  for (const other of otherItems) {
    if (other.hidden) continue;
    const ob = getItemBounds(other);
    const otherX = [ob.minX, (ob.minX + ob.maxX) / 2, ob.maxX];
    const otherY = [ob.minY, (ob.minY + ob.maxY) / 2, ob.maxY];

    for (const mx of movingX) {
      for (const ox of otherX) {
        const dist = Math.abs(ox - mx);
        if (dist <= thresholdWorld && dist < bestDistX) {
          bestDistX = dist;
          bestDx = ox - mx;
          snapXLine = { position: ox, bounds: ob };
        }
      }
    }

    for (const my of movingY) {
      for (const oy of otherY) {
        const dist = Math.abs(oy - my);
        if (dist <= thresholdWorld && dist < bestDistY) {
          bestDistY = dist;
          bestDy = oy - my;
          snapYLine = { position: oy, bounds: ob };
        }
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (snapXLine) {
    guides.push({
      axis: 'x',
      position: snapXLine.position,
      start: Math.min(movingBounds.minY + bestDy, snapXLine.bounds.minY) - 24,
      end: Math.max(movingBounds.maxY + bestDy, snapXLine.bounds.maxY) + 24,
    });
  }
  if (snapYLine) {
    guides.push({
      axis: 'y',
      position: snapYLine.position,
      start: Math.min(movingBounds.minX + bestDx, snapYLine.bounds.minX) - 24,
      end: Math.max(movingBounds.maxX + bestDx, snapYLine.bounds.maxX) + 24,
    });
  }

  return { dx: bestDx, dy: bestDy, guides };
}

export function computeResizeSnap(
  bounds: WorldBounds,
  edges: { left: boolean; right: boolean; top: boolean; bottom: boolean },
  otherItems: readonly BoardItem[],
  thresholdWorld: number,
  minSize = 24,
): { bounds: WorldBounds; guides: SnapGuide[] } {
  let minX = bounds.minX;
  let maxX = bounds.maxX;
  let minY = bounds.minY;
  let maxY = bounds.maxY;

  let bestDx = 0;
  let bestDistX = thresholdWorld + 1;
  let snapXLine: { position: number; edge: 'left' | 'right'; bounds: WorldBounds } | null = null;

  let bestDy = 0;
  let bestDistY = thresholdWorld + 1;
  let snapYLine: { position: number; edge: 'top' | 'bottom'; bounds: WorldBounds } | null = null;

  for (const other of otherItems) {
    if (other.hidden) continue;
    const ob = getItemBounds(other);
    const otherX = [ob.minX, (ob.minX + ob.maxX) / 2, ob.maxX];
    const otherY = [ob.minY, (ob.minY + ob.maxY) / 2, ob.maxY];

    if (edges.left) {
      for (const ox of otherX) {
        const dist = Math.abs(ox - bounds.minX);
        if (dist <= thresholdWorld && dist < bestDistX && bounds.maxX - ox >= minSize) {
          bestDistX = dist;
          bestDx = ox - bounds.minX;
          snapXLine = { position: ox, edge: 'left', bounds: ob };
        }
      }
    }
    if (edges.right) {
      for (const ox of otherX) {
        const dist = Math.abs(ox - bounds.maxX);
        if (dist <= thresholdWorld && dist < bestDistX && ox - bounds.minX >= minSize) {
          bestDistX = dist;
          bestDx = ox - bounds.maxX;
          snapXLine = { position: ox, edge: 'right', bounds: ob };
        }
      }
    }
    if (edges.top) {
      for (const oy of otherY) {
        const dist = Math.abs(oy - bounds.minY);
        if (dist <= thresholdWorld && dist < bestDistY && bounds.maxY - oy >= minSize) {
          bestDistY = dist;
          bestDy = oy - bounds.minY;
          snapYLine = { position: oy, edge: 'top', bounds: ob };
        }
      }
    }
    if (edges.bottom) {
      for (const oy of otherY) {
        const dist = Math.abs(oy - bounds.maxY);
        if (dist <= thresholdWorld && dist < bestDistY && oy - bounds.minY >= minSize) {
          bestDistY = dist;
          bestDy = oy - bounds.maxY;
          snapYLine = { position: oy, edge: 'bottom', bounds: ob };
        }
      }
    }
  }

  if (snapXLine) {
    if (snapXLine.edge === 'left') minX += bestDx;
    else maxX += bestDx;
  }
  if (snapYLine) {
    if (snapYLine.edge === 'top') minY += bestDy;
    else maxY += bestDy;
  }

  const guides: SnapGuide[] = [];
  if (snapXLine) {
    guides.push({
      axis: 'x',
      position: snapXLine.position,
      start: Math.min(minY, snapXLine.bounds.minY) - 24,
      end: Math.max(maxY, snapXLine.bounds.maxY) + 24,
    });
  }
  if (snapYLine) {
    guides.push({
      axis: 'y',
      position: snapYLine.position,
      start: Math.min(minX, snapYLine.bounds.minX) - 24,
      end: Math.max(maxX, snapYLine.bounds.maxX) + 24,
    });
  }

  return {
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    },
    guides,
  };
}

export function resolveAnchorPoint(
  anchor: AnchorRef,
  itemsById: ReadonlyMap<string, BoardItem>,
): { x: number; y: number } {
  if (!anchor.itemId) return { x: anchor.x, y: anchor.y };
  const target = itemsById.get(anchor.itemId);
  if (!target) return { x: anchor.x, y: anchor.y };
  const b = getItemBounds(target);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  switch (anchor.side) {
    case 'top':
      return { x: cx, y: b.minY };
    case 'right':
      return { x: b.maxX, y: cy };
    case 'bottom':
      return { x: cx, y: b.maxY };
    case 'left':
      return { x: b.minX, y: cy };
    default:
      return { x: cx, y: cy };
  }
}

export function findNearestAnchorOnItems(
  worldX: number,
  worldY: number,
  items: readonly BoardItem[],
  maxDistWorld = 26,
): AnchorRef {
  let bestDist = maxDistWorld;
  let best: AnchorRef = { x: worldX, y: worldY };

  for (const item of items) {
    if (item.hidden || item.kind === 'stroke' || item.kind === 'connector') continue;
    const b = getItemBounds(item);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const candidates: Array<{ side: AnchorRef['side']; x: number; y: number }> = [
      { side: 'top', x: cx, y: b.minY },
      { side: 'right', x: b.maxX, y: cy },
      { side: 'bottom', x: cx, y: b.maxY },
      { side: 'left', x: b.minX, y: cy },
    ];
    for (const c of candidates) {
      const dist = Math.hypot(worldX - c.x, worldY - c.y);
      if (dist <= bestDist) {
        bestDist = dist;
        best = { itemId: item.id, side: c.side, x: c.x, y: c.y };
      }
    }
  }
  return best;
}

export function moveItemBy(item: BoardItem, dx: number, dy: number): BoardItem {
  switch (item.kind) {
    case 'shape':
      return {
        ...item,
        x: item.x + dx,
        y: item.y + dy,
        ...(item.controlPoint
          ? { controlPoint: { x: item.controlPoint.x + dx, y: item.controlPoint.y + dy } }
          : {}),
      };
    case 'image':
    case 'video':
    case 'audio':
    case 'sticky':
    case 'text':
    case 'swatch':
    case 'frame':
    case 'pin':
      return { ...item, x: item.x + dx, y: item.y + dy };
    case 'stroke':
      return {
        ...item,
        points: item.points.map(([px, py]) => [px + dx, py + dy]),
      };
    case 'connector':
      return {
        ...item,
        from: item.from.itemId ? item.from : { ...item.from, x: item.from.x + dx, y: item.from.y + dy },
        to: item.to.itemId ? item.to : { ...item.to, x: item.to.x + dx, y: item.to.y + dy },
        ...(item.controlPoint
          ? { controlPoint: { x: item.controlPoint.x + dx, y: item.controlPoint.y + dy } }
          : {}),
      };
  }
}

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export function alignItems(
  items: readonly BoardItem[],
  selectedIds: ReadonlySet<string>,
  mode: AlignMode,
): BoardItem[] {
  const targets = items.filter((it) => selectedIds.has(it.id) && !it.locked);
  if (targets.length < 2) return [...items];

  const boundsList = targets.map((it) => ({ item: it, bounds: getItemBounds(it) }));
  const overallMinX = Math.min(...boundsList.map((e) => e.bounds.minX));
  const overallMaxX = Math.max(...boundsList.map((e) => e.bounds.maxX));
  const overallMinY = Math.min(...boundsList.map((e) => e.bounds.minY));
  const overallMaxY = Math.max(...boundsList.map((e) => e.bounds.maxY));
  const overallCx = (overallMinX + overallMaxX) / 2;
  const overallCy = (overallMinY + overallMaxY) / 2;

  const deltaById = new Map<string, { dx: number; dy: number }>();
  for (const { item, bounds } of boundsList) {
    let dx = 0;
    let dy = 0;
    if (mode === 'left') dx = overallMinX - bounds.minX;
    if (mode === 'right') dx = overallMaxX - bounds.maxX;
    if (mode === 'center') dx = overallCx - (bounds.minX + bounds.maxX) / 2;
    if (mode === 'top') dy = overallMinY - bounds.minY;
    if (mode === 'bottom') dy = overallMaxY - bounds.maxY;
    if (mode === 'middle') dy = overallCy - (bounds.minY + bounds.maxY) / 2;
    deltaById.set(item.id, { dx, dy });
  }

  return items.map((it) => {
    const d = deltaById.get(it.id);
    return d ? moveItemBy(it, d.dx, d.dy) : it;
  });
}

export type UniformScaleMode = 'width' | 'height' | 'area';

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1]! + sorted[middle]!) / 2
    : sorted[middle]!;
}

/**
 * Rescales unlocked image/video nodes to a common visual dimension while
 * preserving each node's current aspect ratio and center point. The median
 * target avoids one unusually large or small selection dominating the result.
 */
export function scaleMediaItemsUniform(
  items: readonly BoardItem[],
  selectedIds: ReadonlySet<string>,
  mode: UniformScaleMode,
): BoardItem[] {
  const targets = items.filter((item): item is Extract<BoardItem, { kind: 'image' | 'video' }> =>
    selectedIds.has(item.id)
    && !item.locked
    && !item.hidden
    && (item.kind === 'image' || item.kind === 'video')
    && Number.isFinite(item.w)
    && Number.isFinite(item.h)
    && item.w > 0
    && item.h > 0,
  );
  if (targets.length < 2) return [...items];

  const measures = targets.map((item) => {
    if (mode === 'width') return item.w;
    if (mode === 'height') return item.h;
    return item.w * item.h;
  });
  const reference = median(measures);
  const scaled = new Map<string, { x: number; y: number; w: number; h: number }>();

  for (const item of targets) {
    const factor = mode === 'width'
      ? reference / item.w
      : mode === 'height'
        ? reference / item.h
        : Math.sqrt(reference / (item.w * item.h));
    const w = item.w * factor;
    const h = item.h * factor;
    const centerX = item.x + item.w / 2;
    const centerY = item.y + item.h / 2;
    scaled.set(item.id, { x: centerX - w / 2, y: centerY - h / 2, w, h });
  }

  return items.map((item) => {
    const dimensions = scaled.get(item.id);
    if (!dimensions) return item;
    if (
      (item.kind === 'image' || item.kind === 'video')
      && dimensions.x === item.x
      && dimensions.y === item.y
      && dimensions.w === item.w
      && dimensions.h === item.h
    ) return item;
    return { ...item, ...dimensions };
  });
}

export function distributeItems(
  items: readonly BoardItem[],
  selectedIds: ReadonlySet<string>,
  axis: 'horizontal' | 'vertical',
): BoardItem[] {
  const targets = items.filter((it) => selectedIds.has(it.id) && !it.locked);
  if (targets.length < 3) return [...items];

  const entries = targets
    .map((item) => ({ item, bounds: getItemBounds(item) }))
    .sort((a, b) =>
      axis === 'horizontal' ? a.bounds.minX - b.bounds.minX : a.bounds.minY - b.bounds.minY,
    );

  const first = entries[0]!;
  const last = entries[entries.length - 1]!;
  const span = axis === 'horizontal'
    ? last.bounds.maxX - first.bounds.minX
    : last.bounds.maxY - first.bounds.minY;
  const totalSize = entries.reduce(
    (sum, entry) => sum + (axis === 'horizontal' ? entry.bounds.width : entry.bounds.height),
    0,
  );
  const gap = (span - totalSize) / (entries.length - 1);

  const deltaById = new Map<string, { dx: number; dy: number }>();
  let cursor = axis === 'horizontal' ? first.bounds.minX : first.bounds.minY;
  for (const entry of entries) {
    if (axis === 'horizontal') {
      deltaById.set(entry.item.id, { dx: cursor - entry.bounds.minX, dy: 0 });
      cursor += entry.bounds.width + gap;
    } else {
      deltaById.set(entry.item.id, { dx: 0, dy: cursor - entry.bounds.minY });
      cursor += entry.bounds.height + gap;
    }
  }

  return items.map((it) => {
    const d = deltaById.get(it.id);
    return d ? moveItemBy(it, d.dx, d.dy) : it;
  });
}

/**
 * PureRef-style one-click auto arrangement (Grid or Masonry) for selected items
 * or all top-level media/note cards when nothing is selected.
 */
export function arrangeItemsAuto(
  items: readonly BoardItem[],
  selectedIds: ReadonlySet<string>,
  style: 'grid' | 'masonry',
  gap = 24,
): BoardItem[] {
  const targets = items.filter((it) => {
    if (it.locked || it.hidden) return false;
    if (selectedIds.size > 0) return selectedIds.has(it.id);
    return it.kind === 'image' || it.kind === 'video' || it.kind === 'audio' || it.kind === 'sticky' || it.kind === 'swatch';
  });
  if (targets.length < 2) return [...items];

  const entries = targets.map((item) => ({ item, bounds: getItemBounds(item) }));
  const originX = Math.min(...entries.map((e) => e.bounds.minX));
  const originY = Math.min(...entries.map((e) => e.bounds.minY));
  const cols = Math.max(2, Math.ceil(Math.sqrt(entries.length)));

  const deltaById = new Map<string, { dx: number; dy: number }>();

  if (style === 'grid') {
    const cellW = Math.max(...entries.map((e) => e.bounds.width));
    const cellH = Math.max(...entries.map((e) => e.bounds.height));
    entries.forEach((entry, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const targetX = originX + col * (cellW + gap) + (cellW - entry.bounds.width) / 2;
      const targetY = originY + row * (cellH + gap) + (cellH - entry.bounds.height) / 2;
      deltaById.set(entry.item.id, {
        dx: targetX - entry.bounds.minX,
        dy: targetY - entry.bounds.minY,
      });
    });
  } else {
    const targetColWidth = entries.reduce((sum, e) => sum + e.bounds.width, 0) / entries.length;
    const colHeights = new Array<number>(cols).fill(originY);
    for (const entry of entries) {
      let bestCol = 0;
      for (let c = 1; c < cols; c += 1) {
        if (colHeights[c]! < colHeights[bestCol]!) bestCol = c;
      }
      const targetX = originX + bestCol * (targetColWidth + gap);
      const targetY = colHeights[bestCol]!;
      deltaById.set(entry.item.id, {
        dx: targetX - entry.bounds.minX,
        dy: targetY - entry.bounds.minY,
      });
      colHeights[bestCol] = targetY + entry.bounds.height + gap;
    }
  }

  return items.map((it) => {
    const d = deltaById.get(it.id);
    return d ? moveItemBy(it, d.dx, d.dy) : it;
  });
}

export function reorderZIndex(
  items: readonly BoardItem[],
  selectedIds: ReadonlySet<string>,
  action: 'front' | 'back' | 'forward' | 'backward',
): BoardItem[] {
  const sorted = [...items].sort((a, b) => a.zIndex - b.zIndex);
  const selected = sorted.filter((it) => selectedIds.has(it.id));
  const others = sorted.filter((it) => !selectedIds.has(it.id));
  if (selected.length === 0) return [...items];

  let nextOrder: BoardItem[];
  if (action === 'front') {
    nextOrder = [...others, ...selected];
  } else if (action === 'back') {
    nextOrder = [...selected, ...others];
  } else if (action === 'forward') {
    nextOrder = [...sorted];
    for (let i = nextOrder.length - 2; i >= 0; i -= 1) {
      if (selectedIds.has(nextOrder[i]!.id) && !selectedIds.has(nextOrder[i + 1]!.id)) {
        const tmp = nextOrder[i]!;
        nextOrder[i] = nextOrder[i + 1]!;
        nextOrder[i + 1] = tmp;
      }
    }
  } else {
    nextOrder = [...sorted];
    for (let i = 1; i < nextOrder.length; i += 1) {
      if (selectedIds.has(nextOrder[i]!.id) && !selectedIds.has(nextOrder[i - 1]!.id)) {
        const tmp = nextOrder[i]!;
        nextOrder[i] = nextOrder[i - 1]!;
        nextOrder[i - 1] = tmp;
      }
    }
  }

  const zMap = new Map<string, number>();
  nextOrder.forEach((it, idx) => zMap.set(it.id, idx + 1));
  return items.map((it) => ({ ...it, zIndex: zMap.get(it.id) ?? it.zIndex }));
}
