import type { BoardItem } from '../types';
import { resolveAnchorPoint } from './layout';
import { getCombinedBounds, getItemBounds, type WorldBounds } from './viewport';

const STICKY_BG: Record<string, string> = {
  yellow: '#FEF08A',
  blue: '#BFDBFE',
  green: '#BBF7D0',
  pink: '#FBCFE8',
  purple: '#DDD6FE',
  gray: '#E5E7EB',
};

function drawImageElement(
  ctx: CanvasRenderingContext2D,
  item: Extract<BoardItem, { kind: 'image' }>,
  el: HTMLImageElement | undefined,
): void {
  ctx.save();
  ctx.globalAlpha = item.opacity;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  ctx.translate(cx, cy);
  if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);
  ctx.scale(item.flipX ? -1 : 1, item.flipY ? -1 : 1);

  if (el && el.complete && el.naturalWidth > 0) {
    const crop = item.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const sx = crop.x * el.naturalWidth;
    const sy = crop.y * el.naturalHeight;
    const sw = Math.max(1, crop.w * el.naturalWidth);
    const sh = Math.max(1, crop.h * el.naturalHeight);
    ctx.drawImage(el, sx, sy, sw, sh, -item.w / 2, -item.h / 2, item.w, item.h);
  } else {
    ctx.fillStyle = '#2d3139';
    ctx.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
  }
  ctx.restore();
}

function drawVideoElement(
  ctx: CanvasRenderingContext2D,
  item: Extract<BoardItem, { kind: 'video' }>,
  el: HTMLVideoElement | undefined,
): void {
  ctx.save();
  ctx.globalAlpha = item.opacity;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  ctx.translate(cx, cy);
  if (item.rotation) ctx.rotate((item.rotation * Math.PI) / 180);

  if (el && el.readyState >= 2 && el.videoWidth > 0) {
    ctx.drawImage(el, -item.w / 2, -item.h / 2, item.w, item.h);
  } else {
    ctx.fillStyle = '#1f232b';
    ctx.fillRect(-item.w / 2, -item.h / 2, item.w, item.h);
    ctx.fillStyle = '#ffffffcc';
    ctx.beginPath();
    ctx.moveTo(-12, -16);
    ctx.lineTo(18, 0);
    ctx.lineTo(-12, 16);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawAudioElement(
  ctx: CanvasRenderingContext2D,
  item: Extract<BoardItem, { kind: 'audio' }>,
): void {
  ctx.save();
  ctx.globalAlpha = item.opacity;
  ctx.fillStyle = '#252830';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(item.x, item.y, item.w, item.h, 10);
  ctx.fill();
  ctx.stroke();

  const btnR = Math.min(14, (item.h - 20) / 2);
  ctx.fillStyle = '#3B82F6';
  ctx.beginPath();
  ctx.arc(item.x + 14 + btnR, item.y + item.h / 2, Math.max(8, btnR), 0, Math.PI * 2);
  ctx.fill();

  const waveX = item.x + 28 + btnR * 2;
  const waveW = Math.max(20, item.w - (28 + btnR * 2) - 16);
  const bars = 24;
  const barStep = waveW / bars;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
  for (let i = 0; i < bars; i += 1) {
    const h = Math.max(6, ((i * 7 + 5) % 11) / 11 * (item.h * 0.44));
    ctx.fillRect(waveX + i * barStep, item.y + item.h * 0.62 - h / 2, Math.max(2, barStep * 0.55), h);
  }
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  stroke?: { color: string; width: number },
): void {
  const hasStroke = Boolean(stroke && stroke.width > 0);
  if (hasStroke && stroke) {
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width * 2;
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
  }
  const drawLine = (lineText: string, lx: number, ly: number) => {
    if (hasStroke) {
      ctx.strokeText(lineText, lx, ly);
    }
    ctx.fillText(lineText, lx, ly);
  };
  const paragraphs = text.split('\n');
  let curY = y;
  for (const para of paragraphs) {
    let line = '';
    for (const ch of para) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        drawLine(line, x, curY);
        line = ch;
        curY += lineHeight;
      } else {
        line = test;
      }
    }
    drawLine(line, x, curY);
    curY += lineHeight;
  }
}

function loadOffscreenImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function computeOriginalResolutionScale(input: {
  items: readonly BoardItem[];
  imageElements: ReadonlyMap<string, HTMLImageElement>;
  bounds: WorldBounds;
  padding?: number;
  maxCanvasDim?: number;
}): number {
  const padding = input.padding ?? 16;
  const maxDim = input.maxCanvasDim ?? 16384;
  let desiredScale = 1;
  for (const item of input.items) {
    if (item.hidden || item.kind !== 'image') continue;
    const el = input.imageElements.get(item.id);
    if (!el || !el.complete || el.naturalWidth <= 0 || el.naturalHeight <= 0) continue;
    const crop = item.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const srcW = Math.max(1, crop.w * el.naturalWidth);
    const srcH = Math.max(1, crop.h * el.naturalHeight);
    const ratio = Math.max(srcW / Math.max(1, item.w), srcH / Math.max(1, item.h));
    if (Number.isFinite(ratio) && ratio > desiredScale) {
      desiredScale = ratio;
    }
  }
  const totalW = Math.max(1, input.bounds.width + padding * 2);
  const totalH = Math.max(1, input.bounds.height + padding * 2);
  const safeCap = Math.min(maxDim / totalW, maxDim / totalH);
  return Math.max(0.1, Math.min(desiredScale, safeCap));
}

export async function renderBoardToCanvas(input: {
  items: readonly BoardItem[];
  bounds?: WorldBounds | null;
  scale?: number | 'original';
  backgroundColor?: string;
  imageElements: ReadonlyMap<string, HTMLImageElement>;
  videoElements: ReadonlyMap<string, HTMLVideoElement>;
  resolveImageSrc?: (item: Extract<BoardItem, { kind: 'image' }>) => string | undefined;
  padding?: number;
}): Promise<HTMLCanvasElement> {
  const padding = input.padding ?? 32;
  const bounds = input.bounds ?? getCombinedBounds(input.items) ?? {
    minX: 0,
    minY: 0,
    maxX: 640,
    maxY: 420,
    width: 640,
    height: 420,
  };

  const resolvedImages = new Map<string, HTMLImageElement>(input.imageElements);
  if (input.resolveImageSrc) {
    const needImages = input.items.filter(
      (it): it is Extract<BoardItem, { kind: 'image' }> => {
        if (it.hidden || it.kind !== 'image') return false;
        const cur = resolvedImages.get(it.id);
        if (!cur || !cur.complete) return true;
        if (input.scale === 'original') {
          const expectedSrc = input.resolveImageSrc!(it);
          return Boolean(expectedSrc && cur.src !== expectedSrc);
        }
        return false;
      },
    );
    if (needImages.length > 0) {
      const loaded = await Promise.all(
        needImages.map(async (it) => {
          const src = input.resolveImageSrc!(it);
          if (!src) return null;
          const el = await loadOffscreenImage(src);
          return el ? ([it.id, el] as const) : null;
        }),
      );
      for (const entry of loaded) {
        if (entry) resolvedImages.set(entry[0], entry[1]);
      }
    }
  }

  const maxDim = 16384;
  const scale = input.scale === 'original'
    ? computeOriginalResolutionScale({
        items: input.items,
        imageElements: resolvedImages,
        bounds,
        padding,
        maxCanvasDim: maxDim,
      })
    : (input.scale ?? 1);
  const width = Math.max(64, Math.min(maxDim, Math.round((bounds.width + padding * 2) * scale)));
  const height = Math.max(64, Math.min(maxDim, Math.round((bounds.height + padding * 2) * scale)));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');

  ctx.fillStyle = input.backgroundColor ?? '#1b1d22';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-bounds.minX + padding, -bounds.minY + padding);

  const itemsById = new Map(input.items.map((it) => [it.id, it]));
  const sorted = [...input.items].filter((it) => !it.hidden).sort((a, b) => a.zIndex - b.zIndex);

  for (const item of sorted) {
    switch (item.kind) {
      case 'frame': {
        ctx.save();
        ctx.globalAlpha = item.opacity ?? 1;
        ctx.fillStyle = item.backgroundColor;
        ctx.strokeStyle = item.borderColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(item.x, item.y, item.w, item.h, 10);
        ctx.fill();
        ctx.stroke();
        const titleSize = item.titleFontSize ?? 13;
        const fw = item.titleFontWeight === 'bold' ? '700' : item.titleFontWeight === 'normal' ? '400' : '600';
        const fs = item.titleFontStyle === 'italic' ? 'italic ' : '';
        const ff = item.titleFontFamily === 'serif'
          ? 'Georgia, "Noto Serif SC", serif'
          : item.titleFontFamily === 'mono'
            ? 'ui-monospace, Menlo, monospace'
            : item.titleFontFamily === 'display'
              ? '"Avenir Next", "PingFang SC", system-ui, sans-serif'
              : 'system-ui, sans-serif';
        const pos = item.titlePosition ?? 'top-left';
        const isBottom = pos.startsWith('bottom-');
        const tx = pos.endsWith('-center')
          ? item.x + item.w / 2
          : pos.endsWith('-right')
            ? item.x + item.w - 10
            : item.x + 10;
        const ty = isBottom ? item.y + item.h - 6 : item.y + 6;
        const titleColor = item.titleColor || item.borderColor;
        ctx.fillStyle = titleColor;
        ctx.font = `${fs}${fw} ${titleSize}px ${ff}`;
        ctx.textAlign = pos.endsWith('-center') ? 'center' : pos.endsWith('-right') ? 'right' : 'left';
        ctx.textBaseline = isBottom ? 'bottom' : 'top';
        ctx.fillText(item.title, tx, ty);
        if (item.titleTextDecoration === 'underline') {
          const lineW = ctx.measureText(item.title).width;
          const lineX = pos.endsWith('-center') ? tx - lineW / 2 : pos.endsWith('-right') ? tx - lineW : tx;
          const lineY = isBottom ? ty - 1 : ty + titleSize + 1;
          ctx.beginPath();
          ctx.strokeStyle = titleColor;
          ctx.lineWidth = Math.max(1, titleSize / 14);
          ctx.moveTo(lineX, lineY);
          ctx.lineTo(lineX + lineW, lineY);
          ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'image':
        drawImageElement(ctx, item, resolvedImages.get(item.id));
        break;
      case 'video':
        drawVideoElement(ctx, item, input.videoElements.get(item.id));
        break;
      case 'audio':
        drawAudioElement(ctx, item);
        break;
      case 'sticky': {
        ctx.save();
        if (item.rotation) {
          const cx = item.x + item.w / 2;
          const cy = item.y + item.h / 2;
          ctx.translate(cx, cy);
          ctx.rotate((item.rotation * Math.PI) / 180);
          ctx.translate(-cx, -cy);
        }
        ctx.fillStyle = STICKY_BG[item.colorTheme] ?? STICKY_BG.yellow!;
        ctx.beginPath();
        ctx.roundRect(item.x, item.y, item.w, item.h, 8);
        ctx.fill();
        ctx.fillStyle = '#1f2328';
        ctx.font = `${item.fontSize}px system-ui, sans-serif`;
        ctx.textBaseline = 'top';
        drawWrappedText(ctx, item.text, item.x + 14, item.y + 14, item.w - 28, item.fontSize * 1.4);
        ctx.restore();
        break;
      }
      case 'text': {
        ctx.save();
        if (item.showBackground) {
          ctx.fillStyle = item.backgroundColor || 'rgba(20, 22, 27, 0.78)';
          ctx.beginPath();
          ctx.roundRect(item.x, item.y, item.w, item.h, 6);
          ctx.fill();
        }
        const fw = item.fontWeight === 'bold' ? '700' : item.fontWeight === 'semibold' ? '600' : '400';
        const fs = item.fontStyle === 'italic' ? 'italic ' : '';
        const ff = item.fontFamily === 'serif'
          ? 'Georgia, "Noto Serif SC", serif'
          : item.fontFamily === 'mono'
            ? 'ui-monospace, Menlo, monospace'
            : 'system-ui, sans-serif';
        ctx.fillStyle = item.color;
        ctx.font = `${fs}${fw} ${item.fontSize}px ${ff}`;
        ctx.textBaseline = 'top';
        drawWrappedText(
          ctx,
          item.text,
          item.x + 8,
          item.y + 8,
          item.w - 16,
          item.fontSize * 1.4,
          item.strokeWidth && item.strokeWidth > 0
            ? { color: item.strokeColor || '#000000', width: item.strokeWidth }
            : undefined,
        );
        ctx.restore();
        break;
      }
      case 'swatch': {
        ctx.save();
        ctx.fillStyle = '#252830';
        ctx.beginPath();
        ctx.roundRect(item.x, item.y, item.w, item.h, 9);
        ctx.fill();
        const count = Math.max(1, item.colors.length);
        const pad = 5;
        const gap = 4;
        const swW = Math.max(4, (item.w - pad * 2 - (count - 1) * gap) / count);
        const swH = Math.max(6, item.h - pad * 2);
        item.colors.forEach((hex, idx) => {
          ctx.fillStyle = hex;
          ctx.beginPath();
          ctx.roundRect(item.x + pad + idx * (swW + gap), item.y + pad, swW, swH, 4);
          ctx.fill();
        });
        ctx.restore();
        break;
      }
      case 'shape': {
        ctx.save();
        ctx.strokeStyle = item.strokeColor;
        ctx.fillStyle = item.fillColor;
        ctx.lineWidth = item.strokeWidth;
        if (item.lineStyle === 'dotted') ctx.setLineDash([2, 6]);
        else if (item.lineStyle === 'dashed-tight') ctx.setLineDash([4, 4]);
        else if (item.lineStyle === 'dashed-wide') ctx.setLineDash([16, 12]);
        else if (item.lineStyle === 'dashed' || item.dashed) ctx.setLineDash([9, 7]);
        const b = getItemBounds(item);
        if (item.shape === 'rect') {
          if (item.fillColor !== 'transparent') ctx.fillRect(b.minX, b.minY, b.width, b.height);
          ctx.strokeRect(b.minX, b.minY, b.width, b.height);
        } else if (item.shape === 'ellipse') {
          ctx.beginPath();
          ctx.ellipse(b.minX + b.width / 2, b.minY + b.height / 2, b.width / 2, b.height / 2, 0, 0, Math.PI * 2);
          if (item.fillColor !== 'transparent') ctx.fill();
          ctx.stroke();
        } else {
          const x1 = item.x;
          const y1 = item.y;
          const x2 = item.x + item.w;
          const y2 = item.y + item.h;
          const cp = item.controlPoint;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          if (cp) ctx.quadraticCurveTo(cp.x, cp.y, x2, y2);
          else ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.setLineDash([]);
          const startHead = item.startHead ?? (item.shape === 'double-arrow' ? 'arrow' : 'none');
          const endHead = item.endHead ?? (item.shape === 'arrow' || item.shape === 'double-arrow' ? 'arrow' : 'none');
          const sx = cp ? cp.x : x2;
          const sy = cp ? cp.y : y2;
          const ex = cp ? cp.x : x1;
          const ey = cp ? cp.y : y1;
          if (startHead === 'arrow') drawArrowHead(ctx, sx, sy, x1, y1, item.strokeWidth);
          else if (startHead === 'dot') drawDotHead(ctx, x1, y1, item.strokeWidth, item.strokeColor);
          else if (startHead === 'diamond') drawDiamondHead(ctx, sx, sy, x1, y1, item.strokeWidth, item.strokeColor);
          if (endHead === 'arrow') drawArrowHead(ctx, ex, ey, x2, y2, item.strokeWidth);
          else if (endHead === 'dot') drawDotHead(ctx, x2, y2, item.strokeWidth, item.strokeColor);
          else if (endHead === 'diamond') drawDiamondHead(ctx, ex, ey, x2, y2, item.strokeWidth, item.strokeColor);
        }
        ctx.restore();
        break;
      }
      case 'connector': {
        const p1 = resolveAnchorPoint(item.from, itemsById);
        const p2 = resolveAnchorPoint(item.to, itemsById);
        const cp = item.controlPoint;
        ctx.save();
        ctx.strokeStyle = item.strokeColor;
        ctx.lineWidth = item.strokeWidth;
        if (item.lineStyle === 'dotted') ctx.setLineDash([2, 6]);
        else if (item.lineStyle === 'dashed-tight') ctx.setLineDash([4, 4]);
        else if (item.lineStyle === 'dashed-wide') ctx.setLineDash([16, 12]);
        else if (item.lineStyle === 'dashed') ctx.setLineDash([9, 7]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        if (cp) ctx.quadraticCurveTo(cp.x, cp.y, p2.x, p2.y);
        else ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);
        const startHead = item.startHead ?? (item.arrowStart ? 'arrow' : 'none');
        const endHead = item.endHead ?? (item.arrowEnd ? 'arrow' : 'none');
        const sx = cp ? cp.x : p2.x;
        const sy = cp ? cp.y : p2.y;
        const ex = cp ? cp.x : p1.x;
        const ey = cp ? cp.y : p1.y;
        if (startHead === 'arrow') drawArrowHead(ctx, sx, sy, p1.x, p1.y, item.strokeWidth);
        else if (startHead === 'dot') drawDotHead(ctx, p1.x, p1.y, item.strokeWidth, item.strokeColor);
        else if (startHead === 'diamond') drawDiamondHead(ctx, sx, sy, p1.x, p1.y, item.strokeWidth, item.strokeColor);
        if (endHead === 'arrow') drawArrowHead(ctx, ex, ey, p2.x, p2.y, item.strokeWidth);
        else if (endHead === 'dot') drawDotHead(ctx, p2.x, p2.y, item.strokeWidth, item.strokeColor);
        else if (endHead === 'diamond') drawDiamondHead(ctx, ex, ey, p2.x, p2.y, item.strokeWidth, item.strokeColor);
        ctx.restore();
        break;
      }
      case 'stroke': {
        if (item.points.length < 2) break;
        ctx.save();
        ctx.globalAlpha = item.opacity;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.strokeWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(item.points[0]![0], item.points[0]![1]);
        if (item.linear) {
          for (let i = 1; i < item.points.length; i += 1) {
            ctx.lineTo(item.points[i]![0], item.points[i]![1]);
          }
        } else {
          for (let i = 1; i < item.points.length - 1; i += 1) {
            const xc = (item.points[i]![0] + item.points[i + 1]![0]) / 2;
            const yc = (item.points[i]![1] + item.points[i + 1]![1]) / 2;
            ctx.quadraticCurveTo(item.points[i]![0], item.points[i]![1], xc, yc);
          }
          const last = item.points[item.points.length - 1]!;
          ctx.lineTo(last[0], last[1]);
        }
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'pin': {
        ctx.save();
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(item.x, item.y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(item.number), item.x, item.y + 0.5);
        ctx.restore();
        break;
      }
    }
  }

  ctx.restore();
  return canvas;
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number,
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = Math.max(10, strokeWidth * 3.5);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(angle - Math.PI / 6), y2 - size * Math.sin(angle - Math.PI / 6));
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(angle + Math.PI / 6), y2 - size * Math.sin(angle + Math.PI / 6));
  ctx.stroke();
}

function drawDotHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  strokeWidth: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(3.5, strokeWidth * 1.45), 0, Math.PI * 2);
  ctx.fill();
}

function drawDiamondHead(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number,
  color: string,
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(10, strokeWidth * 3.2);
  const halfW = len * 0.42;
  const cx = x2 - (len * 0.5) * Math.cos(angle);
  const cy = y2 - (len * 0.5) * Math.sin(angle);
  const backX = x2 - len * Math.cos(angle);
  const backY = y2 - len * Math.sin(angle);
  const px = -Math.sin(angle) * halfW;
  const py = Math.cos(angle) * halfW;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(cx + px, cy + py);
  ctx.lineTo(backX, backY);
  ctx.lineTo(cx - px, cy - py);
  ctx.closePath();
  ctx.fill();
}

function canvasToPngBase64(canvas: HTMLCanvasElement): Promise<string | undefined> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(undefined);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const comma = res.indexOf(',');
        resolve(comma >= 0 ? res.slice(comma + 1) : undefined);
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    }, 'image/png');
  });
}

export async function generateThumbnailPngBase64(input: {
  items: readonly BoardItem[];
  backgroundColor?: string;
  imageElements: ReadonlyMap<string, HTMLImageElement>;
  videoElements: ReadonlyMap<string, HTMLVideoElement>;
  resolveImageSrc?: (item: Extract<BoardItem, { kind: 'image' }>) => string | undefined;
}): Promise<string | undefined> {
  if (input.items.length === 0) return undefined;
  const bounds = getCombinedBounds(input.items);
  if (!bounds) return undefined;
  const maxDim = Math.max(bounds.width + 64, bounds.height + 64);
  const scale = Math.min(1, 320 / Math.max(1, maxDim));
  const canvas = await renderBoardToCanvas({
    items: input.items,
    bounds,
    scale,
    backgroundColor: input.backgroundColor,
    imageElements: input.imageElements,
    videoElements: input.videoElements,
    resolveImageSrc: input.resolveImageSrc,
    padding: 32,
  });
  return canvasToPngBase64(canvas);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportBoardToSvgString(input: {
  items: readonly BoardItem[];
  bounds?: WorldBounds | null;
  backgroundColor?: string;
}): string {
  const padding = 32;
  const bounds = input.bounds ?? getCombinedBounds(input.items) ?? {
    minX: 0,
    minY: 0,
    maxX: 640,
    maxY: 420,
    width: 640,
    height: 420,
  };
  const w = Math.round(bounds.width + padding * 2);
  const h = Math.round(bounds.height + padding * 2);
  const ox = -bounds.minX + padding;
  const oy = -bounds.minY + padding;
  const itemsById = new Map(input.items.map((it) => [it.id, it]));
  const sorted = [...input.items].filter((it) => !it.hidden).sort((a, b) => a.zIndex - b.zIndex);

  const elements: string[] = [];
  for (const item of sorted) {
    if (item.kind === 'frame') {
      const titleSize = item.titleFontSize ?? 13;
      const fw = item.titleFontWeight === 'bold' ? '700' : item.titleFontWeight === 'normal' ? '400' : '600';
      const fs = item.titleFontStyle === 'italic' ? 'italic' : 'normal';
      const td = item.titleTextDecoration === 'underline' ? 'underline' : 'none';
      const ff = item.titleFontFamily === 'serif'
        ? 'Georgia, serif'
        : item.titleFontFamily === 'mono'
          ? 'ui-monospace, monospace'
          : item.titleFontFamily === 'display'
            ? '"Avenir Next", system-ui, sans-serif'
            : 'system-ui, sans-serif';
      const pos = item.titlePosition ?? 'top-left';
      const anchor = pos.endsWith('-center') ? 'middle' : pos.endsWith('-right') ? 'end' : 'start';
      const tx = pos.endsWith('-center')
        ? item.x + ox + item.w / 2
        : pos.endsWith('-right')
          ? item.x + ox + item.w - 10
          : item.x + ox + 10;
      const ty = pos.startsWith('bottom-')
        ? item.y + oy + item.h - 10
        : item.y + oy + 8 + titleSize;
      const titleColor = item.titleColor || item.borderColor;
      const inner = [
        `<rect x="${item.x + ox}" y="${item.y + oy}" width="${item.w}" height="${item.h}" rx="10" fill="${escapeXml(item.backgroundColor)}" stroke="${escapeXml(item.borderColor)}" stroke-width="2" />`,
        `<text x="${tx}" y="${ty}" text-anchor="${anchor}" fill="${escapeXml(titleColor)}" font-size="${titleSize}" font-family="${ff}" font-weight="${fw}" font-style="${fs}" text-decoration="${td}">${escapeXml(item.title)}</text>`,
      ];
      if (item.opacity !== undefined && item.opacity < 1) {
        elements.push(`<g opacity="${item.opacity}">`, ...inner, '</g>');
      } else {
        elements.push(...inner);
      }
    } else if (item.kind === 'sticky') {
      const bg = STICKY_BG[item.colorTheme] ?? '#FEF08A';
      elements.push(
        `<rect x="${item.x + ox}" y="${item.y + oy}" width="${item.w}" height="${item.h}" rx="8" fill="${bg}" />`,
        `<text x="${item.x + ox + 14}" y="${item.y + oy + 28}" fill="#1f2328" font-size="${item.fontSize}" font-family="system-ui, sans-serif">${escapeXml(item.text)}</text>`,
      );
    } else if (item.kind === 'text') {
      const ff = item.fontFamily === 'serif'
        ? 'Georgia, serif'
        : item.fontFamily === 'mono'
          ? 'ui-monospace, monospace'
          : 'system-ui, sans-serif';
      const fw = item.fontWeight === 'bold' ? '700' : item.fontWeight === 'semibold' ? '600' : '400';
      const fs = item.fontStyle === 'italic' ? 'italic' : 'normal';
      const td = item.textDecoration === 'underline' ? 'underline' : 'none';
      const anchor = item.align === 'center' ? 'middle' : item.align === 'right' ? 'end' : 'start';
      const tx = item.align === 'center'
        ? item.x + ox + item.w / 2
        : item.align === 'right'
          ? item.x + ox + item.w - 8
          : item.x + ox + 8;
      if (item.showBackground) {
        const bgColor = item.backgroundColor || 'rgba(255, 255, 255, 0.85)';
        elements.push(
          `<rect x="${item.x + ox}" y="${item.y + oy}" width="${item.w}" height="${item.h}" rx="8" fill="${escapeXml(bgColor)}" />`,
        );
      }
      const strokeAttr = item.strokeWidth && item.strokeWidth > 0
        ? ` stroke="${escapeXml(item.strokeColor || '#000000')}" stroke-width="${item.strokeWidth * 2}" stroke-linejoin="round" paint-order="stroke fill"`
        : '';
      elements.push(
        `<text x="${tx}" y="${item.y + oy + 8 + item.fontSize}" text-anchor="${anchor}" fill="${escapeXml(item.color)}" font-size="${item.fontSize}" font-weight="${fw}" font-style="${fs}" text-decoration="${td}" font-family="${ff}"${strokeAttr}>${escapeXml(item.text)}</text>`,
      );
    } else if (item.kind === 'shape') {
      const b = getItemBounds(item);
      const dashAttr = item.lineStyle === 'dotted'
        ? ' stroke-dasharray="2 6"'
        : item.lineStyle === 'dashed-tight'
          ? ' stroke-dasharray="4 4"'
          : item.lineStyle === 'dashed-wide'
            ? ' stroke-dasharray="16 12"'
            : (item.lineStyle === 'dashed' || item.dashed)
              ? ' stroke-dasharray="9 7"'
              : '';
      if (item.shape === 'rect') {
        elements.push(
          `<rect x="${b.minX + ox}" y="${b.minY + oy}" width="${b.width}" height="${b.height}" fill="${escapeXml(item.fillColor)}" stroke="${escapeXml(item.strokeColor)}" stroke-width="${item.strokeWidth}"${dashAttr} />`,
        );
      } else if (item.shape === 'ellipse') {
        elements.push(
          `<ellipse cx="${b.minX + ox + b.width / 2}" cy="${b.minY + oy + b.height / 2}" rx="${b.width / 2}" ry="${b.height / 2}" fill="${escapeXml(item.fillColor)}" stroke="${escapeXml(item.strokeColor)}" stroke-width="${item.strokeWidth}"${dashAttr} />`,
        );
      } else {
        const x1 = item.x + ox;
        const y1 = item.y + oy;
        const x2 = item.x + item.w + ox;
        const y2 = item.y + item.h + oy;
        const cp = item.controlPoint;
        const startHead = item.startHead ?? (item.shape === 'double-arrow' ? 'arrow' : 'none');
        const endHead = item.endHead ?? (item.shape === 'arrow' || item.shape === 'double-arrow' ? 'arrow' : 'none');
        if (cp) {
          elements.push(
            `<path d="M${x1},${y1} Q${cp.x + ox},${cp.y + oy} ${x2},${y2}" fill="none" stroke="${escapeXml(item.strokeColor)}" stroke-width="${item.strokeWidth}" stroke-linecap="round"${dashAttr} />`,
          );
        } else {
          elements.push(
            `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${escapeXml(item.strokeColor)}" stroke-width="${item.strokeWidth}" stroke-linecap="round"${dashAttr} />`,
          );
        }
        const pushHead = (fx: number, fy: number, tx: number, ty: number, head: string) => {
          if (head === 'none') return;
          const angle = Math.atan2(ty - fy, tx - fx);
          const len = Math.max(10, item.strokeWidth * 3.4);
          if (head === 'arrow') {
            const lx = tx - len * Math.cos(angle - Math.PI / 6);
            const ly = ty - len * Math.sin(angle - Math.PI / 6);
            const rx = tx - len * Math.cos(angle + Math.PI / 6);
            const ry = ty - len * Math.sin(angle + Math.PI / 6);
            elements.push(
              `<path d="M${lx},${ly} L${tx},${ty} L${rx},${ry}" fill="none" stroke="${escapeXml(item.strokeColor)}" stroke-width="${item.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />`,
            );
          } else if (head === 'dot') {
            const r = Math.max(4, item.strokeWidth * 1.45);
            elements.push(
              `<circle cx="${tx}" cy="${ty}" r="${r}" fill="${escapeXml(item.strokeColor)}" />`,
            );
          } else if (head === 'diamond') {
            const r = Math.max(6, item.strokeWidth * 2.1);
            const bx = tx - r * Math.cos(angle);
            const by = ty - r * Math.sin(angle);
            const tip = `${tx},${ty}`;
            const top = `${bx - (r * 0.52) * Math.sin(angle)},${by + (r * 0.52) * Math.cos(angle)}`;
            const tail = `${bx - r * Math.cos(angle)},${by - r * Math.sin(angle)}`;
            const bot = `${bx + (r * 0.52) * Math.sin(angle)},${by - (r * 0.52) * Math.cos(angle)}`;
            elements.push(
              `<polygon points="${tip} ${top} ${tail} ${bot}" fill="${escapeXml(item.strokeColor)}" />`,
            );
          }
        };
        pushHead(cp ? cp.x + ox : x2, cp ? cp.y + oy : y2, x1, y1, startHead);
        pushHead(cp ? cp.x + ox : x1, cp ? cp.y + oy : y1, x2, y2, endHead);
      }
    } else if (item.kind === 'connector') {
      const p1 = resolveAnchorPoint(item.from, itemsById);
      const p2 = resolveAnchorPoint(item.to, itemsById);
      const cp = item.controlPoint;
      const dashAttr = item.lineStyle === 'dotted'
        ? ' stroke-dasharray="2 6"'
        : item.lineStyle === 'dashed-tight'
          ? ' stroke-dasharray="4 4"'
          : item.lineStyle === 'dashed-wide'
            ? ' stroke-dasharray="16 12"'
            : item.lineStyle === 'dashed'
              ? ' stroke-dasharray="9 7"'
              : '';
      if (cp) {
        elements.push(
          `<path d="M${p1.x + ox},${p1.y + oy} Q${cp.x + ox},${cp.y + oy} ${p2.x + ox},${p2.y + oy}" fill="none" stroke="${escapeXml(item.strokeColor)}" stroke-width="${item.strokeWidth}" stroke-linecap="round"${dashAttr} />`,
        );
      } else {
        elements.push(
          `<line x1="${p1.x + ox}" y1="${p1.y + oy}" x2="${p2.x + ox}" y2="${p2.y + oy}" stroke="${escapeXml(item.strokeColor)}" stroke-width="${item.strokeWidth}" stroke-linecap="round"${dashAttr} />`,
        );
      }
    } else if (item.kind === 'swatch') {
      elements.push(
        `<rect x="${item.x + ox}" y="${item.y + oy}" width="${item.w}" height="${item.h}" rx="9" fill="#252830" />`,
      );
      const count = Math.max(1, item.colors.length);
      const pad = 5;
      const gap = 4;
      const swW = Math.max(4, (item.w - pad * 2 - (count - 1) * gap) / count);
      const swH = Math.max(6, item.h - pad * 2);
      item.colors.forEach((hex, idx) => {
        elements.push(
          `<rect x="${item.x + ox + pad + idx * (swW + gap)}" y="${item.y + oy + pad}" width="${swW}" height="${swH}" rx="4" fill="${escapeXml(hex)}" />`,
        );
      });
    } else if (item.kind === 'audio') {
      elements.push(
        `<rect x="${item.x + ox}" y="${item.y + oy}" width="${item.w}" height="${item.h}" rx="10" fill="#252830" stroke="#555c6b" stroke-width="1" />`,
      );
    } else if (item.kind === 'stroke' && item.points.length >= 2) {
      const d = item.points.map(([px, py], idx) => `${idx === 0 ? 'M' : 'L'}${px + ox},${py + oy}`).join(' ');
      elements.push(
        `<path d="${d}" fill="none" stroke="${escapeXml(item.color)}" stroke-width="${item.strokeWidth}" stroke-opacity="${item.opacity}" stroke-linecap="round" stroke-linejoin="round" />`,
      );
    } else if (item.kind === 'pin') {
      elements.push(
        `<circle cx="${item.x + ox}" cy="${item.y + oy}" r="13" fill="${escapeXml(item.color)}" />`,
        `<text x="${item.x + ox}" y="${item.y + oy + 4}" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="700" font-family="system-ui, sans-serif">${item.number}</text>`,
      );
    } else if (item.kind === 'image' || item.kind === 'video') {
      elements.push(
        `<rect x="${item.x + ox}" y="${item.y + oy}" width="${item.w}" height="${item.h}" fill="#2b303a" stroke="#555c6b" stroke-width="1" />`,
      );
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `<rect width="${w}" height="${h}" fill="${escapeXml(input.backgroundColor ?? '#1b1d22')}" />`,
    ...elements,
    '</svg>',
  ].join('\n');
}
