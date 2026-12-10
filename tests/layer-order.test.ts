import { describe, expect, it } from 'vitest';

import { moveSelectedOneLayer } from '../src/ui/canvas/layer-order';

interface TestLayer {
  id: string;
  zIndex: number;
  hidden?: boolean;
  locked?: boolean;
}

const ids = (items: readonly TestLayer[]) =>
  [...items].sort((left, right) => left.zIndex - right.zIndex).map((item) => item.id);

describe('moveSelectedOneLayer', () => {
  it('moves one selected item across exactly one adjacent visible item', () => {
    const items: TestLayer[] = [
      { id: 'A', zIndex: 1 },
      { id: 'B', zIndex: 2 },
      { id: 'C', zIndex: 3 },
    ];

    const next = moveSelectedOneLayer(items, new Set(['C']), 'down');

    expect(ids(next)).toEqual(['A', 'C', 'B']);
  });

  it('moves a contiguous selected group by one slot and preserves its order', () => {
    const items: TestLayer[] = [
      { id: 'A', zIndex: 1 },
      { id: 'B', zIndex: 2 },
      { id: 'C', zIndex: 3 },
      { id: 'D', zIndex: 4 },
    ];

    const next = moveSelectedOneLayer(items, new Set(['B', 'C']), 'up');

    expect(ids(next)).toEqual(['A', 'D', 'B', 'C']);
  });

  it('skips hidden items when finding the adjacent visible layer', () => {
    const items: TestLayer[] = [
      { id: 'A', zIndex: 1 },
      { id: 'hidden', zIndex: 2, hidden: true },
      { id: 'B', zIndex: 3 },
      { id: 'C', zIndex: 4 },
    ];

    const next = moveSelectedOneLayer(items, new Set(['C']), 'down');

    expect(ids(next)).toEqual(['A', 'hidden', 'C', 'B']);
  });

  it('does not move locked selected items or move past either end', () => {
    const items: TestLayer[] = [
      { id: 'locked', zIndex: 1, locked: true },
      { id: 'A', zIndex: 2 },
      { id: 'B', zIndex: 3 },
    ];
    const plainItems: TestLayer[] = [
      { id: 'A', zIndex: 1 },
      { id: 'B', zIndex: 2 },
      { id: 'C', zIndex: 3 },
    ];

    expect(ids(moveSelectedOneLayer(items, new Set(['locked']), 'up'))).toEqual(['locked', 'A', 'B']);
    expect(ids(moveSelectedOneLayer(plainItems, new Set(['C']), 'up'))).toEqual(['A', 'B', 'C']);
    expect(ids(moveSelectedOneLayer(plainItems, new Set(['A']), 'down'))).toEqual(['A', 'B', 'C']);
  });

  it('uses original order as the stable tie-breaker for equal z-indexes', () => {
    const items: TestLayer[] = [
      { id: 'A', zIndex: 1 },
      { id: 'B', zIndex: 1 },
      { id: 'C', zIndex: 1 },
    ];

    const next = moveSelectedOneLayer(items, new Set(['C']), 'down');

    expect(ids(next)).toEqual(['A', 'C', 'B']);
  });
});
