import { describe, expect, it } from 'vitest';

import { scaleMediaItemsUniform } from '../src/ui/canvas/layout';
import type { BoardItem, ImageBoardItem, VideoBoardItem } from '../src/ui/types';

function image(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  overrides: Partial<ImageBoardItem> = {},
): ImageBoardItem {
  return {
    id,
    kind: 'image',
    x,
    y,
    w,
    h,
    rotation: 0,
    opacity: 1,
    flipX: false,
    flipY: false,
    source: { kind: 'asset', assetId: `asset-${id}` },
    zIndex: 1,
    createdAt: '2026-12-09T00:00:00.000Z',
    ...overrides,
  };
}

function video(id: string, x: number, y: number, w: number, h: number): VideoBoardItem {
  return {
    id,
    kind: 'video',
    x,
    y,
    w,
    h,
    rotation: 0,
    opacity: 1,
    posterTime: 0,
    muted: true,
    loop: false,
    playbackRate: 1,
    source: { kind: 'asset', assetId: `asset-${id}` },
    zIndex: 2,
    createdAt: '2026-12-09T00:00:00.000Z',
  };
}

function rect(item: BoardItem) {
  if (!('x' in item) || !('y' in item) || !('w' in item) || !('h' in item)) {
    throw new Error(`Expected a rectangular item: ${item.id}`);
  }
  return { x: item.x, y: item.y, w: item.w, h: item.h };
}

describe('scaleMediaItemsUniform', () => {
  it('uses the median width and preserves each aspect ratio and center', () => {
    const input: BoardItem[] = [
      image('portrait', 0, 0, 100, 200),
      video('landscape', 300, 100, 300, 100),
      image('square', 700, 0, 200, 200),
    ];

    const result = scaleMediaItemsUniform(input, new Set(input.map((item) => item.id)), 'width');
    expect(result.map((item) => rect(item).w)).toEqual([200, 200, 200]);
    const heights = result.map((item) => rect(item).h);
    expect(heights[0]).toBe(400);
    expect(heights[1]).toBeCloseTo(200 / 3, 6);
    expect(heights[2]).toBe(200);
    expect(result.map((item) => rect(item).x + rect(item).w / 2)).toEqual([50, 450, 800]);
    expect(result.map((item) => rect(item).y + rect(item).h / 2)).toEqual([100, 150, 100]);
  });

  it('uses median height or area and leaves locked, hidden, and unselected nodes unchanged', () => {
    const portrait = image('portrait', 0, 0, 100, 200);
    const landscape = video('landscape', 300, 100, 300, 100);
    const square = image('square', 700, 0, 200, 200);
    const locked = image('locked', 900, 10, 20, 10, { locked: true });
    const hidden = image('hidden', 950, 10, 30, 10, { hidden: true });
    const input: BoardItem[] = [portrait, landscape, square, locked, hidden];
    const selected = new Set(input.map((item) => item.id));

    const byHeight = scaleMediaItemsUniform(input, selected, 'height');
    expect(byHeight.map((item) => rect(item).h)).toEqual([200, 200, 200, 10, 10]);
    expect(rect(byHeight[0]!).w).toBe(100);
    expect(rect(byHeight[1]!).w).toBe(600);
    expect(rect(byHeight[2]!).w).toBe(200);

    const byArea = scaleMediaItemsUniform(input, new Set(['portrait', 'landscape', 'square']), 'area');
    expect(rect(byArea[0]!).w * rect(byArea[0]!).h).toBeCloseTo(30000);
    expect(rect(byArea[1]!).w * rect(byArea[1]!).h).toBeCloseTo(30000);
    expect(rect(byArea[2]!).w * rect(byArea[2]!).h).toBeCloseTo(30000);
    expect(byArea[3]).toBe(locked);
    expect(byArea[4]).toBe(hidden);
  });

  it('returns a copy without changing items when fewer than two scalable items are selected', () => {
    const only = image('only', 0, 0, 80, 60);
    const input = [only];
    const result = scaleMediaItemsUniform(input, new Set([only.id]), 'width');
    expect(result).toEqual([only]);
    expect(result).not.toBe(input);
    expect(result[0]).toBe(only);
  });
});
