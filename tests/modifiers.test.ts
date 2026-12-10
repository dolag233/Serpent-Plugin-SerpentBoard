import { describe, expect, it } from 'vitest';

import {
  computeArrowNudgeDelta,
  computeExternalFileBounds,
  computeLinkedInsertSlots,
  computeModifiedBoxDraw,
  computeModifiedLineSegment,
  computeModifiedResizeBox,
  computeSnappedDropPlacement,
  constrainDragDeltaAxis,
  filterUnlockedSelectionIds,
} from '../src/ui/canvas/modifiers';
import { buildDuplicateCursor } from '../src/ui/canvas/cursors';
import { computeOriginalResolutionScale } from '../src/ui/canvas/export';
import { classifyBoardWheelGesture, getItemBounds, type BoardWheelSessionState } from '../src/ui/canvas/viewport';
import type { AssetSummary, BoardItem } from '../src/ui/types';

describe('SerpentBoard modifier geometry & selection helpers', () => {
  it('draws 1:1 square/circle with Shift and center-out with Alt', () => {
    expect(
      computeModifiedBoxDraw({ x: 100, y: 100 }, { x: 160, y: 130 }, {
        constrainAspect: true,
        fromCenter: false,
      }),
    ).toEqual({ x: 100, y: 100, w: 60, h: 60 });

    expect(
      computeModifiedBoxDraw({ x: 100, y: 100 }, { x: 60, y: 70 }, {
        constrainAspect: true,
        fromCenter: false,
      }),
    ).toEqual({ x: 60, y: 60, w: 40, h: 40 });

    expect(
      computeModifiedBoxDraw({ x: 100, y: 100 }, { x: 150, y: 120 }, {
        constrainAspect: false,
        fromCenter: true,
      }),
    ).toEqual({ x: 50, y: 80, w: 100, h: 40 });

    expect(
      computeModifiedBoxDraw({ x: 100, y: 100 }, { x: 150, y: 120 }, {
        constrainAspect: true,
        fromCenter: true,
      }),
    ).toEqual({ x: 50, y: 50, w: 100, h: 100 });
  });

  it('snaps line segments with Shift and mirrors around start center with Alt', () => {
    const seg = computeModifiedLineSegment({ x: 100, y: 100 }, { x: 150, y: 102 }, {
      snapAngle: true,
      fromCenter: true,
    });
    expect(Math.round(seg.x1)).toBe(50);
    expect(Math.round(seg.y1)).toBe(100);
    expect(Math.round(seg.dx)).toBe(100);
    expect(Math.round(seg.dy)).toBe(0);
  });

  it('resizes boxes symmetrically with Alt and preserves aspect ratio with Shift', () => {
    expect(
      computeModifiedResizeBox({ x: 100, y: 100, w: 100, h: 60 }, 'se', 20, 10, 16, 16, {
        keepAspect: false,
        fromCenter: true,
      }),
    ).toEqual({ x: 80, y: 90, w: 140, h: 80 });

    const aspectBox = computeModifiedResizeBox(
      { x: 0, y: 0, w: 100, h: 50 },
      'se',
      50,
      10,
      16,
      16,
      { keepAspect: true, fromCenter: false },
    );
    expect(aspectBox.x).toBe(0);
    expect(aspectBox.y).toBe(0);
    expect(aspectBox.w).toBeCloseTo(150);
    expect(aspectBox.h).toBeCloseTo(75);
  });

  it('excludes locked items from multi-selection drags', () => {
    const itemA: BoardItem = {
      id: 'a',
      kind: 'shape',
      shape: 'rect',
      x: 0,
      y: 0,
      w: 50,
      h: 50,
      strokeColor: '#fff',
      fillColor: 'transparent',
      strokeWidth: 2,
      locked: true,
      zIndex: 1,
      createdAt: '',
    };
    const itemB: BoardItem = { ...itemA, id: 'b', locked: false, zIndex: 2 };
    const dragIds = filterUnlockedSelectionIds([itemA, itemB], new Set(['a', 'b']));
    expect([...dragIds]).toEqual(['b']);
  });

  it('constrains drag axis when Shift is held', () => {
    expect(constrainDragDeltaAxis(42, 12, true)).toEqual({ dx: 42, dy: 0 });
    expect(constrainDragDeltaAxis(8, -35, true)).toEqual({ dx: 0, dy: -35 });
    expect(constrainDragDeltaAxis(8, -35, false)).toEqual({ dx: 8, dy: -35 });
  });

  it('centers single dropped/pasted linked asset and external files on pointer world coordinates', () => {
    const asset: AssetSummary = {
      assetId: 'asset-1',
      displayName: 'hero.png',
      relativeFilePath: 'hero.png',
      currentRevisionId: 'rev-1',
      mediaType: 'image',
      byteSize: 1000,
      modifiedAt: '',
      availability: 'available',
      rating: 0,
      favorite: false,
      deletedAt: null,
      managedFolderId: null,
      width: 600,
      height: 400,
    };
    const [slot] = computeLinkedInsertSlots([asset], { x: 500, y: 400 });
    expect(slot?.bounds).toEqual({
      minX: 350,
      minY: 300,
      maxX: 650,
      maxY: 500,
      width: 300,
      height: 200,
    });

    expect(computeExternalFileBounds(1, 0, { x: 500, y: 400 }, 'image')).toEqual({
      x: 350,
      y: 290,
      w: 300,
      h: 220,
    });
  });

  it('computes 1px and 10px arrow-key nudge deltas', () => {
    expect(computeArrowNudgeDelta('ArrowUp', false)).toEqual({ dx: 0, dy: -1 });
    expect(computeArrowNudgeDelta('ArrowDown', false)).toEqual({ dx: 0, dy: 1 });
    expect(computeArrowNudgeDelta('ArrowLeft', false)).toEqual({ dx: -1, dy: 0 });
    expect(computeArrowNudgeDelta('ArrowRight', false)).toEqual({ dx: 1, dy: 0 });
    expect(computeArrowNudgeDelta('ArrowUp', true)).toEqual({ dx: 0, dy: -10 });
    expect(computeArrowNudgeDelta('ArrowDown', true)).toEqual({ dx: 0, dy: 10 });
    expect(computeArrowNudgeDelta('ArrowLeft', true)).toEqual({ dx: -10, dy: 0 });
    expect(computeArrowNudgeDelta('ArrowRight', true)).toEqual({ dx: 10, dy: 0 });
    expect(computeArrowNudgeDelta('Enter', false)).toBeNull();
  });

  it('computes snapped coordinates and alignment guides when dragging library assets or external files over existing items', () => {
    const existing: BoardItem = {
      id: 'existing-1',
      kind: 'shape',
      shape: 'rect',
      x: 100,
      y: 100,
      w: 200,
      h: 150,
      strokeColor: '#fff',
      fillColor: 'transparent',
      strokeWidth: 2,
      zIndex: 1,
      createdAt: '',
    };
    const asset: AssetSummary = {
      assetId: 'asset-drag',
      displayName: 'ref.png',
      relativeFilePath: 'ref.png',
      currentRevisionId: 'rev-1',
      mediaType: 'image',
      byteSize: 1000,
      modifiedAt: '',
      availability: 'available',
      rating: 0,
      favorite: false,
      deletedAt: null,
      managedFolderId: null,
      width: 600,
      height: 400,
    };
    // Center at (253, 400) puts left edge (minX) at 103, within 8px of existing minX=100
    const snapped = computeSnappedDropPlacement({
      origin: { x: 253, y: 400 },
      otherItems: [existing],
      thresholdWorld: 8,
      snapEnabled: true,
      asset,
    });
    expect(snapped.world).toEqual({ x: 250, y: 400 });
    expect(snapped.guides.some((guide) => guide.axis === 'x' && guide.position === 100)).toBe(true);
  });

  it('computes text bounds dynamically for large fonts without permanently altering stored text height', () => {
    const textItem: BoardItem = {
      id: 'text-1',
      kind: 'text',
      x: 50,
      y: 60,
      w: 220,
      h: 36,
      text: 'Title',
      fontSize: 180,
      fontWeight: 'bold',
      color: '#fff',
      align: 'left',
      showBackground: false,
      zIndex: 1,
      createdAt: '',
    };
    expect(getItemBounds(textItem).height).toBe(Math.ceil(180 * 1.4) + 12);
    expect(textItem.h).toBe(36);
    const shrunk = { ...textItem, fontSize: 18 };
    expect(getItemBounds(shrunk).height).toBe(38);
  });

  it('distinguishes macOS trackpad pan/pinch from discrete mouse wheel zoom and locks active pan inertia', () => {
    const macState: BoardWheelSessionState = { lastIntent: null, lastEventAt: 0 };
    expect(
      classifyBoardWheelGesture(
        { ctrlKey: false, metaKey: false, deltaX: 0, deltaY: 12, deltaMode: 0, wheelDeltaY: -36 },
        macState,
        true,
        1000,
      ),
    ).toBe('pan');

    // High-velocity inertial vertical fling within 200ms stays locked to pan
    expect(
      classifyBoardWheelGesture(
        { ctrlKey: false, metaKey: false, deltaX: 0, deltaY: 64, deltaMode: 0, wheelDeltaY: -120 },
        macState,
        true,
        1050,
      ),
    ).toBe('pan');

    // Trackpad pinch still zooms even right after pan
    expect(
      classifyBoardWheelGesture(
        { ctrlKey: true, metaKey: false, deltaX: 0, deltaY: -14, deltaMode: 0 },
        macState,
        true,
        1080,
      ),
    ).toBe('zoom');

    // Fresh discrete mouse wheel tick after idle zooms on both macOS and Windows
    expect(
      classifyBoardWheelGesture(
        { ctrlKey: false, metaKey: false, deltaX: 0, deltaY: 120, deltaMode: 0, wheelDeltaY: -120 },
        macState,
        true,
        1400,
      ),
    ).toBe('zoom');

    const winState: BoardWheelSessionState = { lastIntent: null, lastEventAt: 0 };
    expect(
      classifyBoardWheelGesture(
        { ctrlKey: false, metaKey: false, deltaX: 0, deltaY: 100, deltaMode: 0, wheelDeltaY: -120 },
        winState,
        false,
        1000,
      ),
    ).toBe('zoom');
  });

  it('computes original resolution scale from native image dimensions and builds duplicate cursor', () => {
    const imgItem: BoardItem = {
      id: 'img-1',
      kind: 'image',
      x: 0,
      y: 0,
      w: 500,
      h: 250,
      rotation: 0,
      opacity: 1,
      flipX: false,
      flipY: false,
      source: { kind: 'asset', assetId: 'a1' },
      zIndex: 1,
      createdAt: '',
    };
    const fakeImages = new Map<string, HTMLImageElement>([
      ['img-1', { complete: true, naturalWidth: 2000, naturalHeight: 1000 } as HTMLImageElement],
    ]);
    const scale = computeOriginalResolutionScale({
      items: [imgItem],
      imageElements: fakeImages,
      bounds: { minX: 0, minY: 0, maxX: 500, maxY: 250, width: 500, height: 250 },
      padding: 16,
    });
    expect(scale).toBeCloseTo(4);
    expect(buildDuplicateCursor()).toContain('data:image/svg+xml');
  });
});
