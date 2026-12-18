import { memo, useState, type MouseEvent as ReactMouseEvent } from 'react';

import { getCombinedBounds, getItemBounds } from '../canvas/viewport';
import type { BoardItem, BoardViewport } from '../types';
import { SbIcon } from './Icons';

interface MinimapProps {
  items: readonly BoardItem[];
  viewport: BoardViewport;
  canvasWidth: number;
  canvasHeight: number;
  onJumpToWorld: (worldX: number, worldY: number) => void;
  onCollapse?: () => void;
  collapseTitle?: string;
}

export const Minimap = memo(function Minimap({
  items,
  viewport,
  canvasWidth,
  canvasHeight,
  onJumpToWorld,
  onCollapse,
  collapseTitle,
}: MinimapProps) {
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 192,
    height: 124,
  });
  const mapW = size.width;
  const mapH = size.height;

  const visibleItems = items.filter((it) => !it.hidden);
  const bounds = getCombinedBounds(visibleItems);

  if (!bounds) {
    return null;
  }

  const safeZoom = Number.isFinite(viewport.zoom) && viewport.zoom > 0.01 ? viewport.zoom : 1;
  const viewWorldX = -(Number.isFinite(viewport.x) ? viewport.x : 0) / safeZoom;
  const viewWorldY = -(Number.isFinite(viewport.y) ? viewport.y : 0) / safeZoom;
  const viewWorldW = Math.max(1, canvasWidth) / safeZoom;
  const viewWorldH = Math.max(1, canvasHeight) / safeZoom;

  const unionMinX = Math.min(bounds.minX, viewWorldX) - 150;
  const unionMinY = Math.min(bounds.minY, viewWorldY) - 150;
  const unionMaxX = Math.max(bounds.maxX, viewWorldX + viewWorldW) + 150;
  const unionMaxY = Math.max(bounds.maxY, viewWorldY + viewWorldH) + 150;
  const unionW = Math.max(1, unionMaxX - unionMinX);
  const unionH = Math.max(1, unionMaxY - unionMinY);
  const rawScale = Math.min((mapW - 12) / unionW, (mapH - 12) / unionH);
  const scale = Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1;

  const toMapX = (wx: number) => (wx - unionMinX) * scale + 6;
  const toMapY = (wy: number) => (wy - unionMinY) * scale + 6;

  const handleStartResize = (e: ReactMouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = size;
    const onMove = (ev: MouseEvent) => {
      const nextW = Math.max(144, Math.min(380, orig.width + (startX - ev.clientX)));
      const nextH = Math.max(96, Math.min(260, orig.height + (startY - ev.clientY)));
      setSize({ width: nextW, height: nextH });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      className="sb-minimap"
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        const container = e.currentTarget;
        const jumpFromClient = (clientX: number, clientY: number) => {
          const rect = container.getBoundingClientRect();
          const wx = (clientX - rect.left - 6) / scale + unionMinX;
          const wy = (clientY - rect.top - 6) / scale + unionMinY;
          onJumpToWorld(wx, wy);
        };
        jumpFromClient(e.clientX, e.clientY);
        const onMove = (ev: MouseEvent) => {
          jumpFromClient(ev.clientX, ev.clientY);
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      }}
      style={{ width: mapW, height: mapH }}
    >
      <div
        aria-hidden="true"
        className="sb-minimap-resize-nw"
        onMouseDown={handleStartResize}
      />
      {onCollapse && (
        <button
          aria-label={collapseTitle ?? 'Collapse'}
          className="sb-corner-collapse-btn"
          onClick={(e) => {
            e.stopPropagation();
            onCollapse();
          }}
          onMouseDown={(e) => e.stopPropagation()}
          title={collapseTitle}
          type="button"
        >
          <SbIcon name="minus" size={12} />
        </button>
      )}
      <svg width={mapW} height={mapH}>
        {visibleItems.map((item) => {
          const b = getItemBounds(item);
          const isFrame = item.kind === 'frame';
          return (
            <rect
              fill={
                isFrame
                  ? 'color-mix(in srgb, var(--sb-accent) 18%, transparent)'
                  : 'color-mix(in srgb, var(--sb-secondary) 55%, transparent)'
              }
              height={Math.max(2, b.height * scale)}
              key={item.id}
              rx={1.5}
              stroke={isFrame ? 'color-mix(in srgb, var(--sb-accent) 45%, transparent)' : undefined}
              strokeWidth={isFrame ? 0.8 : undefined}
              width={Math.max(2, b.width * scale)}
              x={toMapX(b.minX)}
              y={toMapY(b.minY)}
            />
          );
        })}
        <rect
          fill="color-mix(in srgb, var(--sb-accent) 14%, transparent)"
          height={Math.max(6, viewWorldH * scale)}
          rx={2}
          stroke="var(--sb-accent)"
          strokeWidth={1.2}
          width={Math.max(8, viewWorldW * scale)}
          x={toMapX(viewWorldX)}
          y={toMapY(viewWorldY)}
        />
      </svg>
    </div>
  );
});
