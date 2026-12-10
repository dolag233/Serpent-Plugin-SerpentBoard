import { describe, expect, it } from 'vitest';

import { isPointerInSmallItemCenter } from '../src/ui/canvas/hit-testing';

describe('small-item handle hit testing', () => {
  it('keeps the center of tiny items available for moving', () => {
    expect(isPointerInSmallItemCenter({ left: 40, top: 20, width: 20, height: 16 }, 50, 28)).toBe(true);
    expect(isPointerInSmallItemCenter({ left: 40, top: 20, width: 20, height: 16 }, 40, 20)).toBe(false);
  });

  it('does not redirect handles away from the center on ordinary-sized items', () => {
    expect(isPointerInSmallItemCenter({ left: 0, top: 0, width: 64, height: 64 }, 32, 32)).toBe(false);
  });

  it('preserves the center of a narrow item even when its other axis is large', () => {
    expect(isPointerInSmallItemCenter({ left: 10, top: 0, width: 12, height: 120 }, 16, 60)).toBe(true);
    expect(isPointerInSmallItemCenter({ left: 10, top: 0, width: 12, height: 120 }, 28, 60)).toBe(false);
  });
});
