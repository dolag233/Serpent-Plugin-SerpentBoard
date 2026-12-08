function toHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`.toUpperCase();
}

export function extractDominantColorsFromImage(img: HTMLImageElement, count = 5): string[] {
  const canvas = document.createElement('canvas');
  const size = 48;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;

  const buckets = new Map<string, { r: number; g: number; b: number; weight: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] ?? 0;
    if (a < 96) continue;
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    // Quantize into 24-step buckets for perceptual clustering
    const qr = Math.round(r / 28) * 28;
    const qg = Math.round(g / 28) * 28;
    const qb = Math.round(b / 28) * 28;
    const key = `${qr},${qg},${qb}`;
    const prev = buckets.get(key);
    if (prev) {
      prev.r += r;
      prev.g += g;
      prev.b += b;
      prev.weight += 1;
    } else {
      buckets.set(key, { r, g, b, weight: 1 });
    }
  }

  const ranked = [...buckets.values()].sort((a, b) => b.weight - a.weight);
  const chosen: Array<{ r: number; g: number; b: number; hex: string }> = [];
  for (const bucket of ranked) {
    const r = bucket.r / bucket.weight;
    const g = bucket.g / bucket.weight;
    const b = bucket.b / bucket.weight;
    const distinct = chosen.every((c) => Math.hypot(c.r - r, c.g - g, c.b - b) >= 42);
    if (distinct || chosen.length === 0) {
      chosen.push({ r, g, b, hex: toHex(r, g, b) });
      if (chosen.length >= count) break;
    }
  }
  return chosen.map((c) => c.hex);
}

export function samplePixelHexFromCanvasImage(
  img: HTMLImageElement,
  normX: number,
  normY: number,
): string | null {
  if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const sx = Math.max(0, Math.min(img.naturalWidth - 1, Math.floor(normX * img.naturalWidth)));
  const sy = Math.max(0, Math.min(img.naturalHeight - 1, Math.floor(normY * img.naturalHeight)));
  ctx.drawImage(img, sx, sy, 1, 1, 0, 0, 1, 1);
  const px = ctx.getImageData(0, 0, 1, 1).data;
  return toHex(px[0] ?? 0, px[1] ?? 0, px[2] ?? 0);
}
