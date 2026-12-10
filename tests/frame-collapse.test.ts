import { describe, expect, it } from 'vitest';

import {
  getFrameDisplayHeight,
  getFrameMemberCount,
  getFrameMemberIds,
  getVisibleBoardItems,
  isBoardItemVisible,
  toggleCollapsedFrame,
} from '../src/ui/canvas/frame-collapse';
import type { BoardItem, FrameBoardItem, StickyBoardItem } from '../src/ui/types';

function makeFrame(id: string, frameId: string | null = null, h = 300): FrameBoardItem {
  return {
    id,
    kind: 'frame',
    title: id,
    x: 0,
    y: 0,
    w: 400,
    h,
    backgroundColor: 'transparent',
    borderColor: '#888888',
    zIndex: 1,
    frameId,
    createdAt: '2026-12-09T00:00:00.000Z',
  };
}

function makeSticky(id: string, frameId: string | null = null, hidden = false): StickyBoardItem {
  return {
    id,
    kind: 'sticky',
    text: id,
    x: 10,
    y: 10,
    w: 120,
    h: 80,
    colorTheme: 'yellow',
    fontSize: 14,
    zIndex: 2,
    frameId,
    hidden,
    createdAt: '2026-12-09T00:00:00.000Z',
  };
}

describe('ephemeral frame collapse projection', () => {
  const items: BoardItem[] = [
    makeFrame('outer'),
    makeFrame('inner', 'outer'),
    makeSticky('inside-inner', 'inner'),
    makeSticky('inside-outer', 'outer'),
    makeFrame('unrelated'),
    makeSticky('inside-unrelated', 'unrelated'),
    makeSticky('manually-hidden', null, true),
  ];

  it('tracks descendants and excludes collapsed members from the visible projection', () => {
    const collapsed = new Set(['outer']);
    expect(getFrameMemberIds(items, 'outer')).toEqual(['inner', 'inside-inner', 'inside-outer']);
    expect(getFrameMemberCount(items, 'outer')).toBe(3);
    expect(getVisibleBoardItems(items, collapsed).map((item) => item.id)).toEqual([
      'outer',
      'unrelated',
      'inside-unrelated',
    ]);
    expect(isBoardItemVisible(items[2]!, collapsed, items)).toBe(false);
    expect(isBoardItemVisible(items[4]!, collapsed, items)).toBe(true);
    expect(isBoardItemVisible(items[6]!, new Set(), items)).toBe(false);
  });

  it('keeps original frame geometry while exposing the collapsed display height', () => {
    const target = items[0] as FrameBoardItem;
    expect(getFrameDisplayHeight(target, false)).toBe(300);
    expect(getFrameDisplayHeight(target, true)).toBe(40);
    expect(getFrameDisplayHeight(makeFrame('short', null, 24), true)).toBe(24);
    expect(target.h).toBe(300);
  });

  it('toggles external collapse state immutably', () => {
    const initial = new Set(['outer']);
    const expanded = toggleCollapsedFrame(initial, 'outer');
    const collapsed = toggleCollapsedFrame(expanded, 'inner');
    expect([...initial]).toEqual(['outer']);
    expect([...expanded]).toEqual([]);
    expect([...collapsed]).toEqual(['inner']);
  });
});
