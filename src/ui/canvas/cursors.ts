export type CircleCursorVariant = 'pen' | 'highlighter' | 'eraser';

/**
 * Builds a high-contrast circular SVG data-URI cursor centered on `(r, r)` so
 * pen, highlighter, and eraser visually reflect their active stroke diameter.
 */
export function buildCircleCursor(
  diameterPx: number,
  variant: CircleCursorVariant,
  color = '#3B82F6',
): string {
  const clamped = Math.max(8, Math.min(84, Math.round(diameterPx)));
  const svgSize = clamped + 6;
  const center = svgSize / 2;
  const radius = Math.max(2.5, clamped / 2);

  let innerSvg: string;
  if (variant === 'eraser') {
    innerSvg =
      `<circle cx="${center}" cy="${center}" r="${radius}" fill="rgba(255,255,255,0.22)" stroke="#ffffff" stroke-width="2" />` +
      `<circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="#1e293b" stroke-width="1" stroke-dasharray="3 2" />`;
  } else if (variant === 'highlighter') {
    innerSvg =
      `<circle cx="${center}" cy="${center}" r="${radius}" fill="${color}" fill-opacity="0.28" stroke="#ffffff" stroke-width="1.8" />` +
      `<circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="${color}" stroke-width="1.2" />`;
  } else {
    const dotR = Math.max(1.5, Math.min(4, radius * 0.35));
    innerSvg =
      `<circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="#ffffff" stroke-width="2" />` +
      `<circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="#0f172a" stroke-width="1" />` +
      `<circle cx="${center}" cy="${center}" r="${dotR}" fill="${color}" />`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgSize}" height="${svgSize}" viewBox="0 0 ${svgSize} ${svgSize}">${innerSvg}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(center)} ${Math.round(center)}, crosshair`;
}

/**
 * Builds a classic dual-pointer ("Alt+drag duplicate") SVG cursor with a crisp
 * dark primary pointer paired with an offset light duplicate pointer.
 */
export function buildDuplicateCursor(): string {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">' +
    '<path d="M10 8v15l3.6-3.4 2.4 4.8 2.1-1-2.4-4.7 4.7-.5L10 8Z" fill="#ffffff" stroke="#0f172a" stroke-width="1.4" stroke-linejoin="round" />' +
    '<path d="M3 2v16l4-3.8 2.6 5.2 2.2-1-2.6-5.2 5-.5L3 2Z" fill="#0f172a" stroke="#ffffff" stroke-width="1.4" stroke-linejoin="round" />' +
    '</svg>';
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 3 2, copy`;
}
