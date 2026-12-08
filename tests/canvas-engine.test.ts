import { describe, expect, it } from 'vitest';

import {
  fitBoundsInViewport,
  getCombinedBounds,
  getItemBounds,
  rectsIntersect,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
} from '../src/ui/canvas/viewport';
import { buildCircleCursor } from '../src/ui/canvas/cursors';
import { eraseStrokesAlongSegment } from '../src/ui/canvas/erase';
import { createHistory, pushHistory, redoHistory, undoHistory } from '../src/ui/canvas/history';
import { exportBoardToSvgString } from '../src/ui/canvas/export';
import {
  alignItems,
  arrangeItemsAuto,
  computeResizeSnap,
  computeSnapDelta,
  distributeItems,
  findNearestAnchorOnItems,
  moveItemBy,
  reorderZIndex,
  resolveAnchorPoint,
} from '../src/ui/canvas/layout';
import type { BoardItem, BoardViewport } from '../src/ui/types';

function makeSticky(id: string, x: number, y: number, w = 100, h = 80, zIndex = 1): BoardItem {
  return {
    id,
    kind: 'sticky',
    x,
    y,
    w,
    h,
    text: id,
    colorTheme: 'yellow',
    fontSize: 14,
    zIndex,
    createdAt: '2026-12-06T00:00:00.000Z',
  };
}

describe('viewport math', () => {
  it('round-trips screen and world coordinates and anchors zoom at cursor', () => {
    const vp: BoardViewport = { x: 140, y: -60, zoom: 1.5 };
    const world = screenToWorld(vp, 440, 240);
    expect(world.x).toBeCloseTo(200);
    expect(world.y).toBeCloseTo(200);

    const screen = worldToScreen(vp, world.x, world.y);
    expect(screen.x).toBeCloseTo(440);
    expect(screen.y).toBeCloseTo(240);

    const zoomed = zoomAtScreenPoint(vp, 3.0, 440, 240);
    const anchoredScreen = worldToScreen(zoomed, world.x, world.y);
    expect(anchoredScreen.x).toBeCloseTo(440);
    expect(anchoredScreen.y).toBeCloseTo(240);
  });

  it('computes combined bounds, intersection, and fits viewport cleanly', () => {
    const a = makeSticky('a', 0, 0, 200, 100);
    const b = makeSticky('b', 400, 300, 100, 100);
    const combined = getCombinedBounds([a, b]);
    expect(combined).toEqual({
      minX: 0,
      minY: 0,
      maxX: 500,
      maxY: 400,
      width: 500,
      height: 400,
    });

    const fitted = fitBoundsInViewport(combined!, 1000, 800, 50);
    const centerScreen = worldToScreen(fitted, 250, 200);
    expect(centerScreen.x).toBeCloseTo(500);
    expect(centerScreen.y).toBeCloseTo(400);

    expect(rectsIntersect(getItemBounds(a), getItemBounds(b))).toBe(false);
    expect(rectsIntersect(getItemBounds(a), getItemBounds(makeSticky('c', 150, 50, 100, 100)))).toBe(
      true,
    );
  });
});

describe('history stack', () => {
  it('supports push, undo, redo, branch clearing, and 80-entry cap', () => {
    const item1 = makeSticky('1', 0, 0);
    const item2 = makeSticky('2', 100, 0);

    let stack = createHistory([]);
    stack = pushHistory(stack, [item1]);
    stack = pushHistory(stack, [item1, item2]);
    expect(stack.present).toHaveLength(2);

    stack = undoHistory(stack);
    expect(stack.present).toHaveLength(1);
    expect(stack.future).toHaveLength(1);

    stack = redoHistory(stack);
    expect(stack.present).toHaveLength(2);

    stack = undoHistory(stack);
    stack = pushHistory(stack, [item2]);
    expect(stack.future).toHaveLength(0);

    for (let i = 0; i < 100; i += 1) {
      stack = pushHistory(stack, [makeSticky(`k-${i}`, i, 0)]);
    }
    expect(stack.past).toHaveLength(80);
  });
});

describe('layout, snapping, alignment, and connectors', () => {
  it('computes snap delta and guide lines within threshold', () => {
    const fixed = makeSticky('fixed', 200, 100, 120, 80);
    const movingBounds = getItemBounds(makeSticky('moving', 204, 300, 120, 80));
    const snap = computeSnapDelta(movingBounds, [fixed], 8);
    expect(snap.dx).toBe(-4);
    expect(snap.guides.some((g) => g.axis === 'x' && g.position === 200)).toBe(true);
  });

  it('snaps resized edges against neighboring item bounds', () => {
    const fixed = makeSticky('fixed', 200, 100, 120, 80);
    const resizingBounds = { minX: 40, minY: 20, maxX: 205, maxY: 177, width: 165, height: 157 };
    const resized = computeResizeSnap(
      resizingBounds,
      { left: false, right: true, top: false, bottom: true },
      [fixed],
      8,
    );
    expect(resized.bounds.maxX).toBe(200);
    expect(resized.bounds.maxY).toBe(180);
    expect(resized.guides).toHaveLength(2);
  });

  it('aligns, distributes, arranges grid/masonry, and reorders z-index', () => {
    const a = makeSticky('a', 0, 0, 100, 60, 1);
    const b = makeSticky('b', 180, 40, 100, 120, 2);
    const c = makeSticky('c', 500, 10, 100, 80, 3);
    const selected = new Set(['a', 'b', 'c']);

    const alignedTop = alignItems([a, b, c], selected, 'top');
    expect(alignedTop.every((it) => 'y' in it && it.y === 0)).toBe(true);

    const distributed = distributeItems([a, b, c], selected, 'horizontal');
    const xs = distributed.map((it) => ('x' in it ? it.x : -1));
    // First x=0..100, last x=500..600 -> gap between 3 equal-width 100 items across 600 span = 150 -> x=[0, 250, 500]
    expect(xs).toEqual([0, 250, 500]);

    const grid = arrangeItemsAuto([a, b, c], selected, 'grid', 20);
    expect(grid).toHaveLength(3);
    const masonry = arrangeItemsAuto([a, b, c], new Set(), 'masonry', 20);
    expect(masonry).toHaveLength(3);

    const reordered = reorderZIndex([a, b, c], new Set(['a']), 'front');
    const zA = reordered.find((it) => it.id === 'a')?.zIndex;
    const zC = reordered.find((it) => it.id === 'c')?.zIndex;
    expect(zA).toBeGreaterThan(zC!);
  });

  it('finds nearest anchor side and resolves dynamic endpoint positions', () => {
    const box = makeSticky('box', 100, 100, 100, 80); // right center = (200, 140)
    const anchor = findNearestAnchorOnItems(196, 142, [box], 20);
    expect(anchor.itemId).toBe('box');
    expect(anchor.side).toBe('right');

    const movedBox = makeSticky('box', 300, 200, 100, 80);
    const resolved = resolveAnchorPoint(anchor, new Map([['box', movedBox]]));
    expect(resolved).toEqual({ x: 400, y: 240 });
  });

  it('erases intersecting stroke segments into split pieces and leaves locked items untouched', () => {
    const stroke: BoardItem = {
      id: 'stroke-1',
      kind: 'stroke',
      tool: 'pen',
      points: [[0, 0], [50, 0], [100, 0], [150, 0], [200, 0]],
      color: '#3B82F6',
      strokeWidth: 4,
      opacity: 1,
      zIndex: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const lockedStroke: BoardItem = {
      ...stroke,
      id: 'stroke-locked',
      locked: true,
    };
    let seq = 0;
    const res = eraseStrokesAlongSegment(
      [stroke, lockedStroke],
      { x: 100, y: -20 },
      { x: 100, y: 20 },
      12,
      () => `split-${++seq}`,
    );
    expect(res.changed).toBe(true);
    const splitPieces = res.items.filter((it) => it.kind === 'stroke' && !it.locked);
    expect(splitPieces).toHaveLength(2);
    expect(res.items.some((it) => it.id === 'stroke-locked')).toBe(true);

    const miss = eraseStrokesAlongSegment([stroke], { x: 100, y: 200 }, { x: 150, y: 200 }, 10);
    expect(miss.changed).toBe(false);
  });

  it('builds valid centered circular cursors for pen, highlighter, and eraser', () => {
    const penCursor = buildCircleCursor(12, 'pen', '#3B82F6');
    const eraserCursor = buildCircleCursor(28, 'eraser');
    expect(penCursor).toContain('data:image/svg+xml');
    expect(penCursor).toContain('crosshair');
    expect(eraserCursor).toContain('stroke-dasharray');
  });

  it('includes controlPoint in bounds and shifts controlPoint with moveItemBy', () => {
    const curvedLine: BoardItem = {
      id: 'line-1',
      kind: 'shape',
      shape: 'line',
      x: 0,
      y: 0,
      w: 200,
      h: 0,
      strokeColor: '#3B82F6',
      fillColor: 'transparent',
      strokeWidth: 3,
      controlPoint: { x: 100, y: -120 },
      zIndex: 1,
      createdAt: '2026-12-08T00:00:00.000Z',
    };
    const bounds = getItemBounds(curvedLine);
    expect(bounds.minY).toBeLessThan(-50);
    const moved = moveItemBy(curvedLine, 40, 25);
    expect(moved.kind === 'shape' && moved.controlPoint).toEqual({ x: 140, y: -95 });
  });

  it('exports text stroke attributes in SVG when strokeWidth > 0 and omits when disabled', () => {
    const strokedText: BoardItem = {
      id: 'txt-stroked',
      kind: 'text',
      x: 20,
      y: 30,
      w: 300,
      h: 180,
      text: 'Outlined',
      fontSize: 120,
      fontWeight: 'bold',
      align: 'left',
      color: '#F8FAFC',
      strokeColor: '#EF4444',
      strokeWidth: 3,
      showBackground: false,
      zIndex: 1,
      createdAt: '2026-12-08T00:00:00.000Z',
    };
    const plainText: BoardItem = {
      ...strokedText,
      id: 'txt-plain',
      text: 'Plain',
      strokeWidth: 0,
      zIndex: 2,
    };

    const svgStroked = exportBoardToSvgString({ items: [strokedText] });
    expect(svgStroked).toContain('font-size="120"');
    expect(svgStroked).toContain('stroke="#EF4444"');
    expect(svgStroked).toContain('stroke-width="6"');
    expect(svgStroked).toContain('stroke-linejoin="round"');
    expect(svgStroked).toContain('paint-order="stroke fill"');

    const svgPlain = exportBoardToSvgString({ items: [plainText] });
    expect(svgPlain).toContain('font-size="120"');
    expect(svgPlain).not.toContain('paint-order="stroke fill"');
  });

  it('exports frame opacity and custom title attributes in SVG', () => {
    const frame: BoardItem = {
      id: 'frame-styled',
      kind: 'frame',
      x: 0,
      y: 0,
      w: 400,
      h: 300,
      title: 'Concepts',
      backgroundColor: 'rgba(34, 197, 94, 0.1)',
      borderColor: '#22C55E',
      opacity: 0.65,
      titleFontSize: 20,
      titleColor: '#F8FAFC',
      titleFontWeight: 'bold',
      titleFontStyle: 'italic',
      titleTextDecoration: 'underline',
      titleFontFamily: 'serif',
      titlePosition: 'bottom-center',
      zIndex: 1,
      createdAt: '2026-12-08T00:00:00.000Z',
    };

    const svg = exportBoardToSvgString({ items: [frame] });
    expect(svg).toContain('<g opacity="0.65">');
    expect(svg).toContain('text-anchor="middle"');
    expect(svg).toContain('fill="#F8FAFC"');
    expect(svg).toContain('font-size="20"');
    expect(svg).toContain('font-weight="700"');
    expect(svg).toContain('font-style="italic"');
    expect(svg).toContain('text-decoration="underline"');
  });
});
