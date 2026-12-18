import { describe, expect, it, vi } from 'vitest';

import {
  BOARD_MID_MIP_MAX_EDGE,
  BoardViewportBus,
  computeCardViewportSlice,
  computeCoverCropMapping,
  isEligibleForLargeImagePyramid,
  isSliceStillCoveringViewport,
  sourcePointToCardLocal,
} from '../src/ui/canvas/large-image-cache';
import {
  clampZoom,
  MAX_ZOOM,
  MIN_ZOOM,
  worldToScreen,
  zoomAtScreenPoint,
} from '../src/ui/canvas/viewport';

describe('6400% high-zoom viewport range', () => {
  it('supports zooming up to 64x (6400%) while anchoring cursor world coordinates', () => {
    expect(MIN_ZOOM).toBe(0.05);
    expect(MAX_ZOOM).toBe(64);
    expect(clampZoom(100)).toBe(64);
    expect(clampZoom(0.001)).toBe(0.05);

    let vp = { x: 120, y: 80, zoom: 1 };
    const anchorScreen = { x: 420, y: 300 };
    // World point at (420, 300) when x=120, y=80, zoom=1 is (300, 220)
    vp = zoomAtScreenPoint(vp, 16, anchorScreen.x, anchorScreen.y);
    expect(vp.zoom).toBe(16);
    expect(worldToScreen(vp, 300, 220)).toEqual(anchorScreen);

    vp = zoomAtScreenPoint(vp, 64, anchorScreen.x, anchorScreen.y);
    expect(vp.zoom).toBe(64);
    const projected = worldToScreen(vp, 300, 220);
    expect(projected.x).toBeCloseTo(anchorScreen.x, 5);
    expect(projected.y).toBeCloseTo(anchorScreen.y, 5);

    // Clamps cleanly above 64x
    const overZoomed = zoomAtScreenPoint(vp, 128, anchorScreen.x, anchorScreen.y);
    expect(overZoomed.zoom).toBe(64);
  });
});

describe('BoardViewportBus', () => {
  it('emits distinct snapshots and deduplicates identical updates', () => {
    const bus = new BoardViewportBus();
    const listener = vi.fn();
    const unsub = bus.subscribe(listener);

    bus.emit({ viewport: { x: 10, y: 20, zoom: 4 }, stageWidth: 1200, stageHeight: 800 });
    expect(listener).toHaveBeenCalledTimes(1);

    // Identical emit is a no-op
    bus.emit({ viewport: { x: 10, y: 20, zoom: 4 }, stageWidth: 1200, stageHeight: 800 });
    expect(listener).toHaveBeenCalledTimes(1);

    bus.emit({ viewport: { x: 15, y: 20, zoom: 4 }, stageWidth: 1200, stageHeight: 800 });
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
    bus.emit({ viewport: { x: 30, y: 40, zoom: 8 }, stageWidth: 1200, stageHeight: 800 });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('large-image viewport slicing and cover-crop mapping', () => {
  it('clamps zoomed-in card slice to visible viewport + pan cushion and culls off-screen cards', () => {
    // A 300×240 card at (0, 0) viewed at 40x zoom (12000×9600 screen px) in a 1200×800 stage
    const slice = computeCardViewportSlice({
      cardX: 0,
      cardY: 0,
      cardW: 300,
      cardH: 240,
      rotationDeg: 0,
      viewport: { x: -4000, y: -3200, zoom: 40 },
      stageWidth: 1200,
      stageHeight: 800,
      cushionScreenPx: 200,
    });
    expect(slice).not.toBeNull();
    // Padded screen X is [-200..1400] -> world X = ([-200..1400] + 4000) / 40 = [95..135]
    expect(slice!.x).toBeCloseTo(95, 4);
    expect(slice!.w).toBeCloseTo(40, 4);
    // Padded screen Y is [-200..1000] -> world Y = ([-200..1000] + 3200) / 40 = [75..105]
    expect(slice!.y).toBeCloseTo(75, 4);
    expect(slice!.h).toBeCloseTo(30, 4);

    // Small pan within the 200px screen cushion does not require re-blitting
    expect(
      isSliceStillCoveringViewport(
        slice!,
        {
          viewport: { x: -4120, y: -3280, zoom: 40 },
          stageWidth: 1200,
          stageHeight: 800,
        },
        { cardX: 0, cardY: 0, cardW: 300, cardH: 240, rotationDeg: 0 },
      ),
    ).toBe(true);

    // Panning beyond the 200px cushion triggers a fresh slice
    expect(
      isSliceStillCoveringViewport(
        slice!,
        {
          viewport: { x: -4300, y: -3200, zoom: 40 },
          stageWidth: 1200,
          stageHeight: 800,
        },
        { cardX: 0, cardY: 0, cardW: 300, cardH: 240, rotationDeg: 0 },
      ),
    ).toBe(false);

    // Completely off-screen card returns null
    const offscreen = computeCardViewportSlice({
      cardX: 0,
      cardY: 0,
      cardW: 300,
      cardH: 240,
      rotationDeg: 0,
      viewport: { x: -20000, y: -20000, zoom: 40 },
      stageWidth: 1200,
      stageHeight: 800,
      cushionScreenPx: 200,
    });
    expect(offscreen).toBeNull();
  });

  it('computes accurate local slices for rotated cards', () => {
    const slice = computeCardViewportSlice({
      cardX: 100,
      cardY: 100,
      cardW: 300,
      cardH: 200,
      rotationDeg: 90,
      viewport: { x: -250 * 20 + 500, y: -200 * 20 + 400, zoom: 20 },
      stageWidth: 1000,
      stageHeight: 800,
      cushionScreenPx: 100,
    });
    expect(slice).not.toBeNull();
    expect(slice!.x).toBeGreaterThanOrEqual(0);
    expect(slice!.y).toBeGreaterThanOrEqual(0);
    expect(slice!.x + slice!.w).toBeLessThanOrEqual(300);
    expect(slice!.y + slice!.h).toBeLessThanOrEqual(200);
  });

  it('maps full-res source pixels identically to CSS crop + object-fit: cover + flip', () => {
    // Exact aspect ratio (10000×8000 on 300×240 card), cropped to center half [0.25..0.75]
    const mapping = computeCoverCropMapping({
      cardW: 300,
      cardH: 240,
      naturalW: 10000,
      naturalH: 8000,
      crop: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
    });
    expect(mapping.imgBoxW).toBeCloseTo(600);
    expect(mapping.imgBoxH).toBeCloseTo(480);
    expect(mapping.imgBoxLeft).toBeCloseTo(-150);
    expect(mapping.imgBoxTop).toBeCloseTo(-120);

    // Top-left of cropped region (2500, 2000) maps to (0, 0) of card
    const topLeft = sourcePointToCardLocal(2500, 2000, mapping, false, false);
    expect(topLeft.lx).toBeCloseTo(0, 4);
    expect(topLeft.ly).toBeCloseTo(0, 4);

    // Bottom-right of cropped region (7500, 6000) maps to (300, 240) of card
    const bottomRight = sourcePointToCardLocal(7500, 6000, mapping, false, false);
    expect(bottomRight.lx).toBeCloseTo(300, 4);
    expect(bottomRight.ly).toBeCloseTo(240, 4);

    // With flipX=true, flipY=true, (2500, 2000) maps to (300, 240)
    const flipped = sourcePointToCardLocal(2500, 2000, mapping, true, true);
    expect(flipped.lx).toBeCloseTo(300, 4);
    expect(flipped.ly).toBeCloseTo(240, 4);
  });

  it('identifies raster images > 2048px for pyramid caching while excluding GIF and SVG', () => {
    expect(BOARD_MID_MIP_MAX_EDGE).toBe(2048);
    expect(
      isEligibleForLargeImagePyramid({
        naturalWidth: 10800,
        naturalHeight: 8400,
        isGif: false,
        fileName: 'concept-art.png',
        src: 'serpent-plugin://com.dolag.serpentboard/main/__library-media__/preview/a1',
      }),
    ).toBe(true);
    expect(
      isEligibleForLargeImagePyramid({
        naturalWidth: 1920,
        naturalHeight: 1080,
        isGif: false,
        fileName: 'hd.jpg',
        src: 'blob:serpent-plugin://123',
      }),
    ).toBe(false);
    expect(
      isEligibleForLargeImagePyramid({
        naturalWidth: 4096,
        naturalHeight: 4096,
        isGif: true,
        fileName: 'anim.gif',
        src: 'blob:serpent-plugin://123',
      }),
    ).toBe(false);
    expect(
      isEligibleForLargeImagePyramid({
        naturalWidth: 8000,
        naturalHeight: 8000,
        isGif: false,
        fileName: 'vector.svg',
        src: 'blob:serpent-plugin://123',
      }),
    ).toBe(false);
  });
});
