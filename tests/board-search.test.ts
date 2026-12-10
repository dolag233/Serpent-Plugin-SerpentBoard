import { describe, expect, it } from 'vitest';

import { getBoardSearchSections, searchBoardItems } from '../src/ui/canvas/board-search';
import type { BoardItem, FrameBoardItem, ImageBoardItem, StickyBoardItem, TextBoardItem } from '../src/ui/types';

const frame: FrameBoardItem = {
  id: 'section-style',
  kind: 'frame',
  title: 'Style References',
  x: 0,
  y: 0,
  w: 600,
  h: 420,
  backgroundColor: 'transparent',
  borderColor: '#888888',
  zIndex: 1,
  createdAt: '2026-12-09T00:00:00.000Z',
};

const text: TextBoardItem = {
  id: 'text-note',
  kind: 'text',
  text: 'Warm sunset palette',
  x: 20,
  y: 20,
  w: 160,
  h: 32,
  fontSize: 16,
  fontWeight: 'normal',
  align: 'left',
  color: '#111111',
  showBackground: false,
  zIndex: 2,
  frameId: frame.id,
  createdAt: '2026-12-09T00:00:01.000Z',
};

const sticky: StickyBoardItem = {
  id: 'sticky-note',
  kind: 'sticky',
  text: 'Try a paper texture',
  x: 30,
  y: 80,
  w: 160,
  h: 110,
  colorTheme: 'yellow',
  fontSize: 14,
  zIndex: 3,
  frameId: frame.id,
  createdAt: '2026-12-09T00:00:02.000Z',
};

const image: ImageBoardItem = {
  id: 'asset-node',
  kind: 'image',
  x: 240,
  y: 20,
  w: 200,
  h: 120,
  rotation: 0,
  opacity: 1,
  flipX: false,
  flipY: false,
  source: { kind: 'asset', assetId: 'asset-sunset' },
  zIndex: 4,
  frameId: frame.id,
  createdAt: '2026-12-09T00:00:03.000Z',
};

describe('board-local search', () => {
  const items: BoardItem[] = [frame, text, sticky, image];

  it('lists all section frames independently from an empty text query', () => {
    expect(getBoardSearchSections(items).map((section) => [section.id, section.title])).toEqual([
      [frame.id, 'Style References'],
    ]);
    expect(searchBoardItems('', items)).toEqual([]);
  });

  it('searches section titles, text and sticky contents, media names, and tags by stable item ID', () => {
    expect(searchBoardItems('STYLE', items).map((result) => result.id)).toEqual([frame.id]);
    expect(searchBoardItems('sunset palette', items).map((result) => result.id)).toEqual([text.id]);
    expect(searchBoardItems('paper texture', items).map((result) => result.id)).toEqual([sticky.id]);
    expect(
      searchBoardItems('sunset.png', items, {
        'asset-sunset': { displayName: 'sunset.png', tags: ['golden hour'] },
      }).map((result) => result.id),
    ).toEqual([image.id]);
    expect(
      searchBoardItems('golden', items, {
        'asset-sunset': { displayName: 'sunset.png', tags: ['golden hour'] },
      }).map((result) => result.id),
    ).toEqual([image.id]);
  });

  it('omits hidden nodes from search results', () => {
    expect(searchBoardItems('sunset', [{ ...text, hidden: true }])).toEqual([]);
  });
});
