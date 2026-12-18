import { memo, useEffect, useLayoutEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';

import type { Locale } from '../i18n';
import { translate } from '../i18n';
import { shouldPrioritizeItemDragFromHandle } from '../canvas/hit-testing';
import { getFrameDisplayHeight, getFrameMemberCount } from '../canvas/frame-collapse';
import { FrameCollapseButton } from './FrameCollapseButton';
import type {
  BoardItem,
  FrameBoardItem,
  PinBoardItem,
  StickyBoardItem,
  SwatchBoardItem,
  TextBoardItem,
} from '../types';

type AnnotationItem =
  | StickyBoardItem
  | TextBoardItem
  | PinBoardItem
  | SwatchBoardItem
  | FrameBoardItem;

interface AnnotationNodesProps {
  items: readonly AnnotationItem[];
  allItems?: readonly BoardItem[];
  selectedIds: ReadonlySet<string>;
  editingId: string | null;
  onChangeEditingId: (id: string | null) => void;
  locale: Locale;
  onPointerDownNode: (e: ReactMouseEvent, item: AnnotationItem) => void;
  onUpdateItem: (id: string, patch: Partial<AnnotationItem>, commit?: boolean) => void;
  onStartResize: (e: ReactMouseEvent, item: AnnotationItem, handle: string) => void;
  onCopyColor: (hex: string) => void;
  collapsedFrameIds?: ReadonlySet<string>;
  onToggleFrameCollapse?: (frameId: string) => void;
}

export function resolveFontFamilyCss(family?: TextBoardItem['fontFamily']): string {
  switch (family) {
    case 'serif':
      return 'Georgia, "Noto Serif SC", "Songti SC", serif';
    case 'mono':
      return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    case 'display':
      return '"Avenir Next", "PingFang SC", "Helvetica Neue", system-ui, sans-serif';
    case 'sans':
    default:
      return 'system-ui, -apple-system, "PingFang SC", sans-serif';
  }
}

function AutoGrowTextarea({
  className,
  defaultValue,
  minHeight,
  style,
  cancelOnEmptyEnter,
  onResizeHeight,
  onLiveChange,
  onBlurCommit,
  onCancel,
}: {
  className: string;
  defaultValue: string;
  minHeight: number;
  style?: React.CSSProperties;
  cancelOnEmptyEnter?: boolean;
  onResizeHeight: (height: number) => void;
  onLiveChange?: (value: string) => void;
  onBlurCommit: (value: string) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const valueRef = useRef(defaultValue);
  const committedRef = useRef(false);
  const onBlurCommitRef = useRef(onBlurCommit);
  onBlurCommitRef.current = onBlurCommit;

  const commitOnce = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    const latest = ref.current ? ref.current.value : valueRef.current;
    onBlurCommitRef.current(latest);
  };

  const syncHeight = () => {
    const el = ref.current;
    if (!el) return;
    valueRef.current = el.value;
    onLiveChange?.(el.value);
    el.style.height = 'auto';
    const nextHeight = Math.max(minHeight, Math.ceil(el.scrollHeight));
    el.style.height = `${nextHeight}px`;
    onResizeHeight(nextHeight);
  };

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    committedRef.current = false;
    el.focus({ preventScroll: true });
    const len = el.value.length;
    el.setSelectionRange(len, len);
    syncHeight();
    const raf = window.requestAnimationFrame(() => {
      if (!ref.current) return;
      if (document.activeElement !== ref.current) {
        ref.current.focus({ preventScroll: true });
        const curLen = ref.current.value.length;
        ref.current.setSelectionRange(curLen, curLen);
      }
    });
    return () => window.cancelAnimationFrame(raf);
    // Only run on mount of this editing textarea instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <textarea
      autoFocus
      className={className}
      defaultValue={defaultValue}
      onBlur={() => commitOnce()}
      onInput={syncHeight}
      onKeyDown={(e) => {
        if (
          cancelOnEmptyEnter
          && e.key === 'Enter'
          && !e.shiftKey
          && !e.nativeEvent.isComposing
          && e.currentTarget.value.trim().length === 0
        ) {
          e.preventDefault();
          e.stopPropagation();
          valueRef.current = '';
          commitOnce();
          onCancel();
          return;
        }
        if (e.key === 'Escape') {
          e.stopPropagation();
          valueRef.current = e.currentTarget.value;
          commitOnce();
          onCancel();
        }
      }}
      onMouseDown={(e) => e.stopPropagation()}
      ref={ref}
      rows={1}
      style={{ ...style, overflow: 'hidden', resize: 'none' }}
    />
  );
}

function AutoCommitInput({
  className,
  defaultValue,
  placeholder,
  onCommit,
  onCancel,
  onMouseDown,
}: {
  className: string;
  defaultValue: string;
  placeholder?: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
  onMouseDown?: (e: ReactMouseEvent<HTMLInputElement>) => void;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  const valueRef = useRef(defaultValue);
  const committedRef = useRef(false);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  const commitOnce = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    const latest = ref.current ? ref.current.value : valueRef.current;
    onCommitRef.current(latest);
  };

  useLayoutEffect(() => {
    committedRef.current = false;
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const raf = window.requestAnimationFrame(() => {
      if (ref.current && document.activeElement !== ref.current) {
        ref.current.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  return (
    <input
      autoFocus
      className={className}
      defaultValue={defaultValue}
      onBlur={() => commitOnce()}
      onChange={(e) => {
        valueRef.current = e.target.value;
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.stopPropagation();
          valueRef.current = e.currentTarget.value;
          commitOnce();
          onCancel();
        }
      }}
      onMouseDown={onMouseDown}
      placeholder={placeholder}
      ref={ref}
    />
  );
}

export const AnnotationNodes = memo(function AnnotationNodes({
  items,
  allItems = items,
  selectedIds,
  editingId,
  onChangeEditingId,
  locale,
  onPointerDownNode,
  onUpdateItem,
  onStartResize,
  onCopyColor,
  collapsedFrameIds = new Set(),
  onToggleFrameCollapse,
}: AnnotationNodesProps) {
  return (
    <>
      {items.map((item) => {
        if (item.hidden) return null;
        const selected = selectedIds.has(item.id);
        const isEditing = editingId === item.id;

        if (item.kind === 'frame') {
          const collapsed = collapsedFrameIds.has(item.id);
          const isDefaultTint = !item.backgroundColor || item.backgroundColor === 'rgba(59, 130, 246, 0.06)';
          const titlePos = item.titlePosition ?? 'top-left';
          const isBottom = titlePos.startsWith('bottom-');
          const horiz: 'left' | 'center' | 'right' = titlePos.endsWith('-center')
            ? 'center'
            : titlePos.endsWith('-right')
              ? 'right'
              : 'left';
          const alignSelf = horiz === 'center' ? 'center' : horiz === 'right' ? 'flex-end' : 'flex-start';
          return (
            <div
              className={`sb-node sb-frame-node${selected ? ' is-selected' : ''}${item.locked ? ' is-locked' : ''}${collapsed ? ' is-collapsed' : ''}`}
              data-node-id={item.id}
              key={item.id}
              onMouseDown={(e) => onPointerDownNode(e, item)}
              style={{
                left: item.x,
                top: item.y,
                width: item.w,
                height: getFrameDisplayHeight(item, collapsed),
                overflow: collapsed ? 'hidden' : undefined,
                zIndex: item.zIndex,
                opacity: item.opacity ?? 1,
                justifyContent: isBottom ? 'flex-end' : 'flex-start',
                ...(isDefaultTint ? {} : { background: item.backgroundColor }),
                borderColor: item.borderColor,
              }}
            >
              <div
                className="sb-frame-header"
                onDoubleClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!item.locked) onChangeEditingId(item.id);
                }}
                style={{
                  color: item.titleColor || item.borderColor,
                  fontSize: item.titleFontSize ?? 13,
                  fontWeight: item.titleFontWeight === 'bold' ? 700 : item.titleFontWeight === 'normal' ? 400 : 600,
                  fontStyle: item.titleFontStyle ?? 'normal',
                  textDecoration: item.titleTextDecoration ?? 'none',
                  fontFamily: resolveFontFamilyCss(item.titleFontFamily),
                  alignSelf,
                  textAlign: horiz,
                }}
              >
                <span className="sb-frame-title">
                  {isEditing ? (
                    <AutoCommitInput
                      className="sb-inline-input"
                      defaultValue={item.title}
                      onCancel={() => onChangeEditingId(null)}
                      onCommit={(val) => {
                        onUpdateItem(item.id, { title: val.trim() || item.title }, true);
                        onChangeEditingId(null);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                    />
                  ) : item.title}
                </span>
                <FrameCollapseButton
                  collapsed={collapsed}
                  labels={{
                    collapse: translate(locale, 'collapseFrame'),
                    expand: translate(locale, 'expandFrame'),
                    memberCount: (count) => translate(locale, 'frameMemberCount', { count }),
                  }}
                  memberCount={getFrameMemberCount(allItems, item.id)}
                  onToggle={() => onToggleFrameCollapse?.(item.id)}
                />
              </div>
              {selected && !item.locked && !collapsed && (
                <>
                  {(['nw', 'ne', 'sw', 'se'] as const).map((handle) => (
                    <div
                      className={`sb-resize-handle is-${handle}`}
                      key={handle}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        if (shouldPrioritizeItemDragFromHandle(e.currentTarget, e.clientX, e.clientY)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        onStartResize(e, item, handle);
                      }}
                    />
                  ))}
                </>
              )}
            </div>
          );
        }

        if (item.kind === 'sticky') {
          return (
            <div
              className={`sb-node sb-sticky-node is-${item.colorTheme}${selected ? ' is-selected' : ''}${item.locked ? ' is-locked' : ''}`}
              data-node-id={item.id}
              key={item.id}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!item.locked) onChangeEditingId(item.id);
              }}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                if (isEditing) {
                  e.stopPropagation();
                  return;
                }
                onPointerDownNode(e, item);
              }}
              style={{
                left: item.x,
                top: item.y,
                width: item.w,
                minHeight: item.h,
                zIndex: item.zIndex,
                fontSize: item.fontSize,
              }}
            >
              {isEditing ? (
                <AutoGrowTextarea
                  className="sb-sticky-textarea"
                  defaultValue={item.text}
                  minHeight={Math.max(96, item.h - 24)}
                  onBlurCommit={(val) => {
                    onUpdateItem(item.id, { text: val }, true);
                    onChangeEditingId(null);
                  }}
                  onCancel={() => onChangeEditingId(null)}
                  onLiveChange={(val) => onUpdateItem(item.id, { text: val }, false)}
                  onResizeHeight={(h) => {
                    const needed = Math.max(160, h + 24);
                    if (needed > item.h) {
                      onUpdateItem(item.id, { h: needed }, false);
                    }
                  }}
                />
              ) : (
                <div className="sb-sticky-text">{item.text || translate(locale, 'stickyDefaultText')}</div>
              )}
              {selected && !item.locked && (
                <>
                  {(['nw', 'ne', 'sw', 'se'] as const).map((handle) => (
                    <div
                      className={`sb-resize-handle is-${handle}`}
                      key={handle}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        if (shouldPrioritizeItemDragFromHandle(e.currentTarget, e.clientX, e.clientY)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        onStartResize(e, item, handle);
                      }}
                    />
                  ))}
                </>
              )}
            </div>
          );
        }

        if (item.kind === 'text') {
          const fontFamilyCss = resolveFontFamilyCss(item.fontFamily);
          const fontWeightCss = item.fontWeight === 'bold' ? 700 : item.fontWeight === 'semibold' ? 600 : 400;
          const hasTextStroke = typeof item.strokeWidth === 'number' && item.strokeWidth > 0;
          const textStrokeStyle: React.CSSProperties = hasTextStroke
            ? {
                WebkitTextStroke: `${item.strokeWidth! * 2}px ${item.strokeColor || '#000000'}`,
                paintOrder: 'stroke fill',
              }
            : {};
          const textStyle: React.CSSProperties = {
            color: item.color,
            fontSize: item.fontSize,
            fontWeight: fontWeightCss,
            fontStyle: item.fontStyle ?? 'normal',
            textDecoration: item.textDecoration ?? 'none',
            fontFamily: fontFamilyCss,
            textAlign: item.align,
            ...textStrokeStyle,
          };
          return (
            <div
              className={`sb-node sb-text-node${item.showBackground ? ' has-bg' : ''}${selected ? ' is-selected' : ''}${item.locked ? ' is-locked' : ''}${isEditing ? ' is-editing' : ''}`}
              data-node-id={item.id}
              key={item.id}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!item.locked) onChangeEditingId(item.id);
              }}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                if (isEditing) {
                  e.stopPropagation();
                  return;
                }
                onPointerDownNode(e, item);
              }}
              style={{
                left: item.x,
                top: item.y,
                width: item.w,
                minHeight: item.h,
                zIndex: item.zIndex,
                ...(item.showBackground && item.backgroundColor ? { backgroundColor: item.backgroundColor } : {}),
                ...textStyle,
              }}
            >
              {isEditing ? (
                <AutoGrowTextarea
                  cancelOnEmptyEnter
                  className="sb-text-textarea"
                  defaultValue={item.text}
                  minHeight={Math.max(24, Math.ceil(item.fontSize * 1.4))}
                  onBlurCommit={(val) => {
                    onUpdateItem(item.id, { text: val }, true);
                    onChangeEditingId(null);
                  }}
                  onCancel={() => onChangeEditingId(null)}
                  onLiveChange={(val) => onUpdateItem(item.id, { text: val }, false)}
                  onResizeHeight={() => undefined}
                  style={textStyle}
                />
              ) : (
                <div className="sb-text-content" style={textStyle}>
                  {item.text || translate(locale, 'textDefaultText')}
                </div>
              )}
              {selected && !item.locked && (
                <>
                  {(['nw', 'ne', 'sw', 'se'] as const).map((handle) => (
                    <div
                      className={`sb-resize-handle is-${handle}`}
                      key={handle}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        if (shouldPrioritizeItemDragFromHandle(e.currentTarget, e.clientX, e.clientY)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        onStartResize(e, item, handle);
                      }}
                    />
                  ))}
                </>
              )}
            </div>
          );
        }

        if (item.kind === 'swatch') {
          return (
            <div
              className={`sb-node sb-swatch-node${selected ? ' is-selected' : ''}${item.locked ? ' is-locked' : ''}`}
              data-node-id={item.id}
              key={item.id}
              onMouseDown={(e) => onPointerDownNode(e, item)}
              style={{
                left: item.x,
                top: item.y,
                width: item.w,
                height: item.h,
                zIndex: item.zIndex,
              }}
            >
              <div className="sb-swatch-chips">
                {item.colors.map((hex, idx) => (
                  <button
                    aria-label={hex}
                    className="sb-swatch-chip"
                    key={`${hex}-${idx}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCopyColor(hex);
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{ background: hex }}
                    title={hex}
                    type="button"
                  />
                ))}
              </div>
              {selected && !item.locked && (
                <>
                  {(['nw', 'ne', 'sw', 'se'] as const).map((handle) => (
                    <div
                      className={`sb-resize-handle is-${handle}`}
                      key={handle}
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        if (shouldPrioritizeItemDragFromHandle(e.currentTarget, e.clientX, e.clientY)) return;
                        e.preventDefault();
                        e.stopPropagation();
                        onStartResize(e, item, handle);
                      }}
                    />
                  ))}
                </>
              )}
            </div>
          );
        }

        // Pin callout
        return (
          <div
            className={`sb-node sb-pin-node${selected ? ' is-selected' : ''}${item.locked ? ' is-locked' : ''}`}
            data-node-id={item.id}
            key={item.id}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (!item.locked) onChangeEditingId(item.id);
            }}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              if (isEditing) {
                e.stopPropagation();
                return;
              }
              onPointerDownNode(e, item);
            }}
            style={{
              left: item.x - 14,
              top: item.y - 14,
              zIndex: item.zIndex,
            }}
          >
            <div className="sb-pin-circle" style={{ background: item.color }}>
              {item.number}
            </div>
            {(item.note || selected || isEditing) && (
              <div className="sb-pin-popover" onMouseDown={(e) => e.stopPropagation()}>
                {isEditing ? (
                  <AutoCommitInput
                    className="sb-inline-input"
                    defaultValue={item.note}
                    onCancel={() => onChangeEditingId(null)}
                    onCommit={(val) => {
                      onUpdateItem(item.id, { note: val }, true);
                      onChangeEditingId(null);
                    }}
                    placeholder={translate(locale, 'pinNotePlaceholder')}
                  />
                ) : (
                  <span onDoubleClick={() => { if (!item.locked) onChangeEditingId(item.id); }}>
                    {item.note || translate(locale, 'doubleClickEditHint')}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
});
