import { memo, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';

import { resolveAnchorPoint, type SnapGuide } from '../canvas/layout';
import { shouldPrioritizeItemDragFromHandle } from '../canvas/hit-testing';
import { getItemBounds, type WorldBounds } from '../canvas/viewport';
import type {
  BoardItem,
  ConnectorBoardItem,
  LineDashStyle,
  LineEndStyle,
  ShapeBoardItem,
  StrokeBoardItem,
} from '../types';

interface VectorLayerProps {
  allItems: readonly BoardItem[];
  selectedIds: ReadonlySet<string>;
  zoom: number;
  draftStroke: StrokeBoardItem | null;
  draftShape: ShapeBoardItem | null;
  draftConnector: ConnectorBoardItem | null;
  draftFrame: WorldBounds | null;
  draftPolylineGuide?: {
    from: [number, number];
    to: [number, number];
    color: string;
    strokeWidth: number;
    opacity: number;
  } | null;
  marqueeBounds: WorldBounds | null;
  snapGuides: readonly SnapGuide[];
  onPointerDownVector: (e: ReactMouseEvent, item: StrokeBoardItem | ShapeBoardItem | ConnectorBoardItem) => void;
  onStartVectorResize: (e: ReactMouseEvent, item: ShapeBoardItem | StrokeBoardItem, handle: string) => void;
  onStartLineHandleDrag: (e: ReactMouseEvent, item: ShapeBoardItem | ConnectorBoardItem, handle: 'start' | 'mid' | 'end') => void;
  onResetLineCurve: (item: ShapeBoardItem | ConnectorBoardItem) => void;
}

function strokeToPath(points: readonly [number, number][], linear?: boolean): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const [x, y] = points[0]!;
    return `M ${x} ${y} L ${x + 0.1} ${y + 0.1}`;
  }
  const cmds: string[] = [`M ${points[0]![0]} ${points[0]![1]}`];
  if (linear) {
    for (let i = 1; i < points.length; i += 1) {
      cmds.push(`L ${points[i]![0]} ${points[i]![1]}`);
    }
    return cmds.join(' ');
  }
  for (let i = 1; i < points.length - 1; i += 1) {
    const xc = (points[i]![0] + points[i + 1]![0]) / 2;
    const yc = (points[i]![1] + points[i + 1]![1]) / 2;
    cmds.push(`Q ${points[i]![0]} ${points[i]![1]} ${xc} ${yc}`);
  }
  const last = points[points.length - 1]!;
  cmds.push(`L ${last[0]} ${last[1]}`);
  return cmds.join(' ');
}

function arrowHeadPoints(x1: number, y1: number, x2: number, y2: number, strokeWidth: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = Math.max(10, strokeWidth * 3.2);
  const ax = x2 - size * Math.cos(angle - Math.PI / 6);
  const ay = y2 - size * Math.sin(angle - Math.PI / 6);
  const bx = x2 - size * Math.cos(angle + Math.PI / 6);
  const by = y2 - size * Math.sin(angle + Math.PI / 6);
  return `${ax},${ay} ${x2},${y2} ${bx},${by}`;
}

function diamondPoints(x1: number, y1: number, x2: number, y2: number, strokeWidth: number): string {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(10, strokeWidth * 3.2);
  const halfW = len * 0.42;
  const cx = x2 - (len * 0.5) * Math.cos(angle);
  const cy = y2 - (len * 0.5) * Math.sin(angle);
  const backX = x2 - len * Math.cos(angle);
  const backY = y2 - len * Math.sin(angle);
  const px = -Math.sin(angle) * halfW;
  const py = Math.cos(angle) * halfW;
  return `${x2},${y2} ${cx + px},${cy + py} ${backX},${backY} ${cx - px},${cy - py}`;
}

function renderLineEndpoint(
  kind: LineEndStyle,
  fromX: number,
  fromY: number,
  tipX: number,
  tipY: number,
  color: string,
  strokeWidth: number,
): ReactNode {
  if (kind === 'none') return null;
  if (kind === 'arrow') {
    return (
      <polyline
        fill="none"
        points={arrowHeadPoints(fromX, fromY, tipX, tipY, strokeWidth)}
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
      />
    );
  }
  if (kind === 'dot') {
    return (
      <circle
        cx={tipX}
        cy={tipY}
        fill={color}
        r={Math.max(3.5, strokeWidth * 1.45)}
      />
    );
  }
  return (
    <polygon
      fill={color}
      points={diamondPoints(fromX, fromY, tipX, tipY, strokeWidth)}
    />
  );
}

function resolveDashArray(style?: LineDashStyle, dashed?: boolean): string | undefined {
  if (style === 'dotted') return '2 6';
  if (style === 'dashed-tight') return '4 4';
  if (style === 'dashed-wide') return '16 12';
  if (style === 'dashed' || dashed) return '9 7';
  return undefined;
}

export function resolveShapeLineEnds(item: ShapeBoardItem): {
  startHead: LineEndStyle;
  endHead: LineEndStyle;
} {
  const endHead = item.endHead ?? (item.shape === 'arrow' || item.shape === 'double-arrow' ? 'arrow' : 'none');
  const startHead = item.startHead ?? (item.shape === 'double-arrow' ? 'arrow' : 'none');
  return { startHead, endHead };
}

export const VectorLayer = memo(function VectorLayer({
  allItems,
  selectedIds,
  zoom,
  draftStroke,
  draftShape,
  draftConnector,
  draftFrame,
  draftPolylineGuide,
  marqueeBounds,
  snapGuides,
  onPointerDownVector,
  onStartVectorResize,
  onStartLineHandleDrag,
  onResetLineCurve,
}: VectorLayerProps) {
  const safeZoom = Math.max(0.05, zoom || 1);
  const invZoom = 1 / safeZoom;
  const handleR = 5.5 * invZoom;
  const boxHandleHalf = 4 * invZoom;
  const itemsById = new Map(allItems.map((it) => [it.id, it]));
  const vectorItems = allItems
    .filter(
      (it): it is StrokeBoardItem | ShapeBoardItem | ConnectorBoardItem =>
        !it.hidden && (it.kind === 'stroke' || it.kind === 'shape' || it.kind === 'connector'),
    )
    .sort((a, b) => a.zIndex - b.zIndex);

  const renderable = [
    ...vectorItems,
    ...(draftStroke ? [draftStroke] : []),
    ...(draftShape ? [draftShape] : []),
    ...(draftConnector ? [draftConnector] : []),
  ];

  const renderBoxHandles = (
    b: WorldBounds,
    targetItem: ShapeBoardItem | StrokeBoardItem,
    handles: ReadonlyArray<{ id: string; x: number; y: number; cursor: string }>,
  ) => (
    <>
      {handles.map((h) => (
        <g key={h.id}>
          <circle
            cx={h.x}
            cy={h.y}
            fill="transparent"
            pointerEvents="all"
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              if (shouldPrioritizeItemDragFromHandle(e.currentTarget, e.clientX, e.clientY)) return;
              e.preventDefault();
              e.stopPropagation();
              onStartVectorResize(e, targetItem, h.id);
            }}
            r={12 * invZoom}
            style={{ cursor: h.cursor }}
          />
          <circle
            cx={h.x}
            cy={h.y}
            fill="#ffffff"
            pointerEvents="none"
            r={boxHandleHalf}
            stroke="#3b82f6"
            strokeWidth={1.5 * invZoom}
          />
        </g>
      ))}
    </>
  );

  const renderLineHandles = (
    item: ShapeBoardItem | ConnectorBoardItem,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    midX: number,
    midY: number,
  ) => (
    <>
      {([
        { id: 'start', x: x1, y: y1 },
        { id: 'mid', x: midX, y: midY },
        { id: 'end', x: x2, y: y2 },
      ] as const).map(({ id, x, y }) => (
        <g key={id}>
          <circle
            cx={x}
            cy={y}
            fill="transparent"
            pointerEvents="all"
            onDoubleClick={id === 'mid' ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              onResetLineCurve(item);
            } : undefined}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              if (shouldPrioritizeItemDragFromHandle(e.currentTarget, e.clientX, e.clientY)) return;
              e.preventDefault();
              e.stopPropagation();
              onStartLineHandleDrag(e, item, id);
            }}
            r={12 * invZoom}
            style={{ cursor: 'grab' }}
          />
          <circle
            cx={x}
            cy={y}
            fill="#3b82f6"
            pointerEvents="none"
            r={id === 'mid' ? handleR * 1.15 : handleR}
            stroke="#ffffff"
            strokeWidth={1.5 * invZoom}
          />
        </g>
      ))}
    </>
  );

  return (
    <svg className="sb-vector-layer" overflow="visible">
      {renderable.map((item) => {
        const selected = selectedIds.has(item.id);
        if (item.kind === 'stroke') {
          const d = strokeToPath(item.points, item.linear);
          return (
            <g
              className="sb-vector-hit"
              data-node-id={item.id}
              key={item.id}
              onMouseDown={(e) => onPointerDownVector(e, item)}
              style={{ opacity: item.opacity }}
            >
              <path
                d={d}
                fill="none"
                stroke="transparent"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={Math.max(14, item.strokeWidth + 10)}
              />
              <path
                d={d}
                fill="none"
                stroke={item.color}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={item.strokeWidth}
              />
              {selected && (() => {
                const sb = getItemBounds(item);
                const selStroke = item.locked ? 'var(--sb-secondary)' : '#3b82f6';
                return (
                  <>
                    <path
                      d={d}
                      fill="none"
                      stroke={selStroke}
                      strokeDasharray={`${4 * invZoom} ${4 * invZoom}`}
                      strokeWidth={1.5 * invZoom}
                    />
                    <rect
                      fill="none"
                      height={sb.height}
                      pointerEvents="none"
                      rx={4 * invZoom}
                      stroke={selStroke}
                      strokeDasharray={`${4 * invZoom} ${4 * invZoom}`}
                      strokeWidth={1.25 * invZoom}
                      width={sb.width}
                      x={sb.minX}
                      y={sb.minY}
                    />
                    {!item.locked && renderBoxHandles(sb, item, [
                      { id: 'nw', x: sb.minX, y: sb.minY, cursor: 'nwse-resize' },
                      { id: 'ne', x: sb.maxX, y: sb.minY, cursor: 'nesw-resize' },
                      { id: 'sw', x: sb.minX, y: sb.maxY, cursor: 'nesw-resize' },
                      { id: 'se', x: sb.maxX, y: sb.maxY, cursor: 'nwse-resize' },
                    ])}
                  </>
                );
              })()}
            </g>
          );
        }

        if (item.kind === 'shape') {
          const b = getItemBounds(item);
          const x1 = item.x;
          const y1 = item.y;
          const x2 = item.x + item.w;
          const y2 = item.y + item.h;
          const dashArray = resolveDashArray(item.lineStyle, item.dashed);
          const { startHead, endHead } = resolveShapeLineEnds(item);
          const shapeClass = item.shape === 'rect'
            ? 'sb-vector-rect'
            : item.shape === 'ellipse'
              ? 'sb-vector-ellipse'
              : 'sb-vector-line';
          return (
            <g
              className={`sb-vector-hit ${shapeClass}`}
              data-node-id={item.id}
              key={item.id}
              onMouseDown={(e) => onPointerDownVector(e, item)}
            >
              {item.shape === 'rect' && (
                <rect
                  fill={item.fillColor}
                  height={b.height}
                  rx={6}
                  stroke={item.strokeColor}
                  strokeDasharray={dashArray}
                  strokeWidth={item.strokeWidth}
                  width={b.width}
                  x={b.minX}
                  y={b.minY}
                />
              )}
              {item.shape === 'ellipse' && (
                <ellipse
                  cx={b.minX + b.width / 2}
                  cy={b.minY + b.height / 2}
                  fill={item.fillColor}
                  rx={b.width / 2}
                  ry={b.height / 2}
                  stroke={item.strokeColor}
                  strokeDasharray={dashArray}
                  strokeWidth={item.strokeWidth}
                />
              )}
              {(item.shape === 'line' || item.shape === 'arrow' || item.shape === 'double-arrow') && (() => {
                const cp = item.controlPoint;
                const d = cp
                  ? `M ${x1} ${y1} Q ${cp.x} ${cp.y} ${x2} ${y2}`
                  : `M ${x1} ${y1} L ${x2} ${y2}`;
                const startTangentX = cp ? cp.x : x2;
                const startTangentY = cp ? cp.y : y2;
                const endTangentX = cp ? cp.x : x1;
                const endTangentY = cp ? cp.y : y1;
                const midX = cp ? 0.25 * x1 + 0.5 * cp.x + 0.25 * x2 : (x1 + x2) / 2;
                const midY = cp ? 0.25 * y1 + 0.5 * cp.y + 0.25 * y2 : (y1 + y2) / 2;
                return (
                  <>
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeLinecap="round"
                      strokeWidth={Math.max(14 * invZoom, item.strokeWidth + 10)}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke={item.strokeColor}
                      strokeDasharray={dashArray}
                      strokeLinecap="round"
                      strokeWidth={item.strokeWidth}
                    />
                    {renderLineEndpoint(startHead, startTangentX, startTangentY, x1, y1, item.strokeColor, item.strokeWidth)}
                    {renderLineEndpoint(endHead, endTangentX, endTangentY, x2, y2, item.strokeColor, item.strokeWidth)}
                    {selected && item.locked && (
                      <rect
                        fill="none"
                        height={b.height + 6 * invZoom}
                        pointerEvents="none"
                        rx={4 * invZoom}
                        stroke="var(--sb-secondary)"
                        strokeDasharray={`${4 * invZoom} ${4 * invZoom}`}
                        strokeWidth={1.5 * invZoom}
                        width={b.width + 6 * invZoom}
                        x={b.minX - 3 * invZoom}
                        y={b.minY - 3 * invZoom}
                      />
                    )}
                    {selected && !item.locked && renderLineHandles(item, x1, y1, x2, y2, midX, midY)}
                  </>
                );
              })()}
              {selected && (item.shape === 'rect' || item.shape === 'ellipse') && (
                <>
                  <rect
                    fill="none"
                    height={b.height + 6 * invZoom}
                    pointerEvents="none"
                    rx={4 * invZoom}
                    stroke={item.locked ? 'var(--sb-secondary)' : '#3b82f6'}
                    strokeDasharray={`${4 * invZoom} ${4 * invZoom}`}
                    strokeWidth={1.5 * invZoom}
                    width={b.width + 6 * invZoom}
                    x={b.minX - 3 * invZoom}
                    y={b.minY - 3 * invZoom}
                  />
                  {!item.locked && renderBoxHandles(b, item, [
                    { id: 'nw', x: b.minX, y: b.minY, cursor: 'nwse-resize' },
                    { id: 'n', x: b.minX + b.width / 2, y: b.minY, cursor: 'ns-resize' },
                    { id: 'ne', x: b.maxX, y: b.minY, cursor: 'nesw-resize' },
                    { id: 'e', x: b.maxX, y: b.minY + b.height / 2, cursor: 'ew-resize' },
                    { id: 'se', x: b.maxX, y: b.maxY, cursor: 'nwse-resize' },
                    { id: 's', x: b.minX + b.width / 2, y: b.maxY, cursor: 'ns-resize' },
                    { id: 'sw', x: b.minX, y: b.maxY, cursor: 'nesw-resize' },
                    { id: 'w', x: b.minX, y: b.minY + b.height / 2, cursor: 'ew-resize' },
                  ])}
                </>
              )}
            </g>
          );
        }

        // Legacy connector item
        const p1 = resolveAnchorPoint(item.from, itemsById);
        const p2 = resolveAnchorPoint(item.to, itemsById);
        const cp = item.controlPoint;
        const startHead = item.startHead ?? (item.arrowStart ? 'arrow' : 'none');
        const endHead = item.endHead ?? (item.arrowEnd ? 'arrow' : 'none');
        const dashArray = resolveDashArray(item.lineStyle);
        const d = cp
          ? `M ${p1.x} ${p1.y} Q ${cp.x} ${cp.y} ${p2.x} ${p2.y}`
          : `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
        const startTanX = cp ? cp.x : p2.x;
        const startTanY = cp ? cp.y : p2.y;
        const endTanX = cp ? cp.x : p1.x;
        const endTanY = cp ? cp.y : p1.y;
        const midX = cp ? 0.25 * p1.x + 0.5 * cp.x + 0.25 * p2.x : (p1.x + p2.x) / 2;
        const midY = cp ? 0.25 * p1.y + 0.5 * cp.y + 0.25 * p2.y : (p1.y + p2.y) / 2;
        const strokeCol = selected ? (item.locked ? 'var(--sb-secondary)' : '#3b82f6') : item.strokeColor;
        return (
          <g
            className="sb-vector-hit sb-vector-line"
            data-node-id={item.id}
            key={item.id}
            onMouseDown={(e) => onPointerDownVector(e, item)}
          >
            <path
              d={d}
              fill="none"
              stroke="transparent"
              strokeWidth={Math.max(14 * invZoom, item.strokeWidth + 10)}
            />
            <path
              d={d}
              fill="none"
              stroke={strokeCol}
              strokeDasharray={dashArray}
              strokeLinecap="round"
              strokeWidth={item.strokeWidth}
            />
            {renderLineEndpoint(startHead, startTanX, startTanY, p1.x, p1.y, strokeCol, item.strokeWidth)}
            {renderLineEndpoint(endHead, endTanX, endTanY, p2.x, p2.y, strokeCol, item.strokeWidth)}
            {selected && !item.locked && renderLineHandles(item, p1.x, p1.y, p2.x, p2.y, midX, midY)}
          </g>
        );
      })}

      {snapGuides.map((guide, index) => (
        <line
          key={`${guide.axis}-${index}`}
          stroke="#ef4444"
          strokeDasharray="4 3"
          strokeWidth={1.2}
          x1={guide.axis === 'x' ? guide.position : guide.start}
          x2={guide.axis === 'x' ? guide.position : guide.end}
          y1={guide.axis === 'y' ? guide.position : guide.start}
          y2={guide.axis === 'y' ? guide.position : guide.end}
        />
      ))}

      {draftFrame && (
        <rect
          fill="rgba(59, 130, 246, 0.14)"
          height={draftFrame.height}
          rx={10}
          stroke="#3b82f6"
          strokeDasharray="6 4"
          strokeWidth={2}
          width={draftFrame.width}
          x={draftFrame.minX}
          y={draftFrame.minY}
        />
      )}

      {draftPolylineGuide && (
        <line
          opacity={Math.min(0.6, draftPolylineGuide.opacity * 0.6)}
          pointerEvents="none"
          stroke={draftPolylineGuide.color}
          strokeDasharray={`${5 * invZoom} ${4 * invZoom}`}
          strokeLinecap="round"
          strokeWidth={draftPolylineGuide.strokeWidth}
          x1={draftPolylineGuide.from[0]}
          x2={draftPolylineGuide.to[0]}
          y1={draftPolylineGuide.from[1]}
          y2={draftPolylineGuide.to[1]}
        />
      )}

      {marqueeBounds && (
        <rect
          fill="rgba(59, 130, 246, 0.12)"
          height={marqueeBounds.height}
          stroke="#3b82f6"
          strokeWidth={1.5}
          width={marqueeBounds.width}
          x={marqueeBounds.minX}
          y={marqueeBounds.minY}
        />
      )}
    </svg>
  );
});
