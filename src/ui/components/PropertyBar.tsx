import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

import type { AlignMode } from '../canvas/layout';
import type { Locale } from '../i18n';
import { translate } from '../i18n';
import type {
  BoardItem,
  FrameTitlePosition,
  LineDashStyle,
  LineEndStyle,
  StickyColorTheme,
  TextBoardItem,
  ToolId,
} from '../types';
import { SbIcon, type SbIconName } from './Icons';

export interface TextStyleValues {
  fontWeight: TextBoardItem['fontWeight'];
  fontStyle: NonNullable<TextBoardItem['fontStyle']>;
  textDecoration: NonNullable<TextBoardItem['textDecoration']>;
  align: TextBoardItem['align'];
  fontFamily: NonNullable<TextBoardItem['fontFamily']>;
  strokeColor: string;
  strokeWidth: number;
}

export interface TextBackgroundValues {
  showBackground: boolean;
  backgroundColor: string;
}

interface PropertyBarProps {
  activeTool?: ToolId;
  selectedItems: readonly BoardItem[];
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  eraserSize: number;
  fontSize: number;
  textStyle: TextStyleValues;
  textBackground?: TextBackgroundValues;
  lineStartHead: LineEndStyle;
  lineEndHead: LineEndStyle;
  lineDashStyle: LineDashStyle;
  stageSize: { width: number; height: number };
  onChangeLineStartHead: (head: LineEndStyle) => void;
  onChangeLineEndHead: (head: LineEndStyle) => void;
  onChangeLineDashStyle: (dash: LineDashStyle) => void;
  onChangeStrokeColor: (color: string) => void;
  onChangeFillColor: (color: string) => void;
  onChangeStrokeWidth: (width: number) => void;
  onChangeEraserSize: (size: number) => void;
  onChangeFontSize: (size: number) => void;
  onChangeTextStyle: (patch: Partial<TextStyleValues>) => void;
  onChangeTextBackground?: (patch: Partial<TextBackgroundValues>) => void;
  onUpdateSelected: (patch: Record<string, unknown>, commit?: boolean) => void;
  onAlign: (mode: AlignMode) => void;
  onAutoArrange: (style: 'grid' | 'masonry') => void;
  onExtractPalette: (itemId: string) => void;
  onToggleCrop: (itemId: string) => void;
  croppingId: string | null;
  locale: Locale;
}

const PALETTE_SWATCHES = [
  '#F8FAFC',
  '#1E293B',
  '#EF4444',
  '#F97316',
  '#EAB308',
  '#22C55E',
  '#3B82F6',
  '#A855F7',
];

const STICKY_THEMES: StickyColorTheme[] = ['yellow', 'blue', 'green', 'pink', 'purple', 'gray'];

const HEAD_OPTIONS: Array<{ value: LineEndStyle; icon: SbIconName; labelKey: 'headNone' | 'headArrow' | 'headDot' | 'headDiamond' }> = [
  { value: 'none', icon: 'head-none', labelKey: 'headNone' },
  { value: 'arrow', icon: 'head-arrow', labelKey: 'headArrow' },
  { value: 'dot', icon: 'head-dot', labelKey: 'headDot' },
  { value: 'diamond', icon: 'head-diamond', labelKey: 'headDiamond' },
];

const DASH_OPTIONS: Array<{
  value: LineDashStyle;
  icon: SbIconName;
  labelKey: 'lineSolid' | 'lineDashedTight' | 'lineDashed' | 'lineDashedWide' | 'lineDotted';
  dasharray?: string;
  round?: boolean;
}> = [
  { value: 'solid', icon: 'line-solid', labelKey: 'lineSolid' },
  { value: 'dashed-tight', icon: 'line-dashed-tight', labelKey: 'lineDashedTight', dasharray: '4 3' },
  { value: 'dashed', icon: 'line-dashed', labelKey: 'lineDashed', dasharray: '7 5' },
  { value: 'dashed-wide', icon: 'line-dashed-wide', labelKey: 'lineDashedWide', dasharray: '10 8' },
  { value: 'dotted', icon: 'line-dotted', labelKey: 'lineDotted', dasharray: '1.8 4.5', round: true },
];

function DashStylePreview({ opt, width = 36 }: { opt: (typeof DASH_OPTIONS)[number]; width?: number }) {
  return (
    <svg aria-hidden="true" height={14} viewBox={`0 0 ${width} 14`} width={width}>
      <line
        stroke="currentColor"
        strokeDasharray={opt.dasharray}
        strokeLinecap={opt.round ? 'round' : 'butt'}
        strokeWidth={1.8}
        x1={2}
        x2={width - 2}
        y1={7}
        y2={7}
      />
    </svg>
  );
}

function HeadStylePreview({ value, flip, width = 28 }: { value: LineEndStyle; flip: boolean; width?: number }) {
  return (
    <span className={flip ? 'sb-icon-flipped' : undefined}>
      <svg aria-hidden="true" height={14} viewBox={`0 0 ${width} 14`} width={width}>
        {value === 'none' && <line stroke="currentColor" strokeWidth={1.7} x1={2} x2={width - 2} y1={7} y2={7} />}
        {value === 'arrow' && (
          <>
            <line stroke="currentColor" strokeWidth={1.7} x1={2} x2={width - 3} y1={7} y2={7} />
            <polyline
              fill="none"
              points={`${width - 8},3 ${width - 3},7 ${width - 8},11`}
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.7}
            />
          </>
        )}
        {value === 'dot' && (
          <>
            <line stroke="currentColor" strokeWidth={1.7} x1={2} x2={width - 7} y1={7} y2={7} />
            <circle cx={width - 5} cy={7} fill="currentColor" r={2.8} />
          </>
        )}
        {value === 'diamond' && (
          <>
            <line stroke="currentColor" strokeWidth={1.7} x1={2} x2={width - 9} y1={7} y2={7} />
            <polygon fill="currentColor" points={`${width - 5.5},3.2 ${width - 1.5},7 ${width - 5.5},10.8 ${width - 9.5},7`} />
          </>
        )}
      </svg>
    </span>
  );
}

export function PropertyBar({
  activeTool,
  selectedItems,
  strokeColor,
  fillColor,
  strokeWidth,
  eraserSize,
  fontSize,
  textStyle,
  textBackground,
  lineStartHead,
  lineEndHead,
  lineDashStyle,
  stageSize,
  onChangeLineStartHead,
  onChangeLineEndHead,
  onChangeLineDashStyle,
  onChangeStrokeColor,
  onChangeFillColor,
  onChangeStrokeWidth,
  onChangeEraserSize,
  onChangeFontSize,
  onChangeTextStyle,
  onChangeTextBackground,
  onUpdateSelected,
  onAlign,
  onAutoArrange,
  onExtractPalette,
  onToggleCrop,
  croppingId,
  locale,
}: PropertyBarProps) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [openMenu, setOpenMenu] = useState<'start-head' | 'end-head' | 'dash-style' | null>(null);
  const [fontSizeDraft, setFontSizeDraft] = useState(String(fontSize));
  const [fontSizeFocused, setFontSizeFocused] = useState(false);
  const [frameSizeDraft, setFrameSizeDraft] = useState('13');
  const [frameSizeFocused, setFrameSizeFocused] = useState(false);

  useEffect(() => {
    if (!openMenu) return;
    const onOutsideDown = (ev: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(ev.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onOutsideDown);
    return () => window.removeEventListener('mousedown', onOutsideDown);
  }, [openMenu]);

  useEffect(() => {
    const maxOffsetX = Math.max(80, stageSize.width / 2 - 180);
    const maxUp = Math.max(40, stageSize.height - 72);
    setDragOffset((prev) => ({
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, prev.x)),
      y: Math.max(-maxUp, Math.min(8, prev.y)),
    }));
  }, [stageSize.height, stageSize.width]);

  const first = selectedItems[0];
  const hasMedia = selectedItems.length > 0
    && selectedItems.every((it) => it.kind === 'image' || it.kind === 'video' || it.kind === 'audio');
  const singleImage = selectedItems.length === 1 && first?.kind === 'image' ? first : null;
  const stickySelection = selectedItems.length > 0 && selectedItems.every((it) => it.kind === 'sticky') ? first : null;
  const singleSticky = selectedItems.length === 1 && first?.kind === 'sticky' ? first : null;
  const singleText = selectedItems.length === 1 && first?.kind === 'text' ? first : null;
  const selectedTextItems = selectedItems.filter((it): it is TextBoardItem => it.kind === 'text');
  const editableSelectedTextItems = selectedTextItems.filter((item) => !item.locked);
  const displayedBackgroundItems = editableSelectedTextItems.length > 0
    ? editableSelectedTextItems
    : selectedTextItems;
  const isTextContext = (selectedItems.length === 0 && activeTool === 'text')
    || (selectedItems.length > 0 && selectedItems.every((it) => it.kind === 'text'));
  const activeTextStyle: TextStyleValues = singleText
    ? {
        fontWeight: singleText.fontWeight,
        fontStyle: singleText.fontStyle ?? 'normal',
        textDecoration: singleText.textDecoration ?? 'none',
        align: singleText.align,
        fontFamily: singleText.fontFamily ?? 'sans',
        strokeColor: singleText.strokeColor ?? '#000000',
        strokeWidth: singleText.strokeWidth ?? 0,
      }
    : first?.kind === 'text'
      ? {
          fontWeight: first.fontWeight,
          fontStyle: first.fontStyle ?? 'normal',
          textDecoration: first.textDecoration ?? 'none',
          align: first.align,
          fontFamily: first.fontFamily ?? 'sans',
          strokeColor: first.strokeColor ?? '#000000',
          strokeWidth: first.strokeWidth ?? 0,
        }
      : textStyle;
  const activeTextBackground: TextBackgroundValues = displayedBackgroundItems[0]
    ? {
        showBackground: displayedBackgroundItems[0].showBackground,
        backgroundColor: displayedBackgroundItems[0].backgroundColor ?? '#ffffff',
      }
    : (textBackground ?? { showBackground: false, backgroundColor: '#ffffff' });
  const hasAnySelectedTextBackground = displayedBackgroundItems.length > 0
    ? displayedBackgroundItems.some((item) => item.showBackground)
    : activeTextBackground.showBackground;
  const textBackgroundDisabled = selectedTextItems.length > 0
    ? selectedTextItems.every((item) => item.locked)
    : !onChangeTextBackground;
  const changeTextBackground = (patch: Partial<TextBackgroundValues>) => {
    if (selectedTextItems.length > 0) {
      onUpdateSelected(patch, true);
    } else {
      onChangeTextBackground?.(patch);
    }
  };
  const activeFontSize = first && (first.kind === 'sticky' || first.kind === 'text')
    ? first.fontSize
    : fontSize;

  useEffect(() => {
    if (!fontSizeFocused) {
      setFontSizeDraft(String(activeFontSize));
    }
  }, [activeFontSize, fontSizeFocused]);

  const isLineItem = (it: BoardItem | undefined) =>
    Boolean(it && (it.kind === 'connector' || (it.kind === 'shape' && (it.shape === 'line' || it.shape === 'arrow' || it.shape === 'double-arrow'))));
  const selectedLine = selectedItems.length > 0 && selectedItems.every((it) => isLineItem(it)) ? first : null;
  const isLineContext = (selectedItems.length === 0 && activeTool === 'line') || Boolean(selectedLine);
  const isRectOrEllipseContext = (selectedItems.length === 0 && (activeTool === 'rect' || activeTool === 'ellipse'))
    || (selectedItems.length > 0 && selectedItems.every((it) => it.kind === 'shape' && (it.shape === 'rect' || it.shape === 'ellipse')));
  const isEraserContext = selectedItems.length === 0 && activeTool === 'eraser';
  const isFrameContext = selectedItems.length > 0 && selectedItems.every((it) => it.kind === 'frame');
  const activeFrame = isFrameContext && first?.kind === 'frame' ? first : null;
  const activeFrameTitleSize = activeFrame?.titleFontSize ?? 13;

  useEffect(() => {
    if (!frameSizeFocused) {
      setFrameSizeDraft(String(activeFrameTitleSize));
    }
  }, [activeFrameTitleSize, frameSizeFocused]);

  const drawTools = new Set<ToolId>(['pen', 'highlighter', 'line', 'rect', 'ellipse', 'text']);
  const showColor = selectedItems.length > 0
    ? selectedItems.every((it) => it.kind === 'stroke' || it.kind === 'shape' || it.kind === 'connector' || it.kind === 'text' || it.kind === 'pin' || it.kind === 'frame')
    : (activeTool ? drawTools.has(activeTool) : false);
  const showStrokeWidth = selectedItems.length > 0
    ? selectedItems.every((it) => it.kind === 'stroke' || it.kind === 'shape' || it.kind === 'connector')
    : (activeTool ? new Set<ToolId>(['pen', 'highlighter', 'line', 'rect', 'ellipse']).has(activeTool) : false);

  const hasControls =
    selectedItems.length > 0
    || isLineContext
    || isRectOrEllipseContext
    || isEraserContext
    || isTextContext
    || showColor
    || showStrokeWidth;

  if (!hasControls) {
    return null;
  }

  const currentStartHead: LineEndStyle = selectedLine
    ? (selectedLine.kind === 'connector'
      ? (selectedLine.startHead ?? (selectedLine.arrowStart ? 'arrow' : 'none'))
      : (selectedLine.kind === 'shape'
        ? (selectedLine.startHead ?? (selectedLine.shape === 'double-arrow' ? 'arrow' : 'none'))
        : lineStartHead))
    : lineStartHead;

  const currentEndHead: LineEndStyle = selectedLine
    ? (selectedLine.kind === 'connector'
      ? (selectedLine.endHead ?? (selectedLine.arrowEnd ? 'arrow' : 'none'))
      : (selectedLine.kind === 'shape'
        ? (selectedLine.endHead ?? (selectedLine.shape === 'arrow' || selectedLine.shape === 'double-arrow' ? 'arrow' : 'none'))
        : lineEndHead))
    : lineEndHead;

  const currentDash: LineDashStyle = selectedLine
    ? (selectedLine.kind === 'connector' || selectedLine.kind === 'shape'
      ? (selectedLine.lineStyle ?? ('dashed' in selectedLine && selectedLine.dashed ? 'dashed' : 'solid'))
      : lineDashStyle)
    : (first?.kind === 'shape' ? (first.lineStyle ?? (first.dashed ? 'dashed' : 'solid')) : lineDashStyle);

  const handleStartDrag = (e: ReactMouseEvent) => {
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = dragOffset;
    const barRect = barRef.current?.getBoundingClientRect();
    const maxOffsetX = Math.max(80, stageSize.width / 2 - (barRect?.width ?? 360) / 2 - 12);
    const maxUp = Math.max(40, stageSize.height - (barRect?.height ?? 44) - 28);

    const onMove = (ev: MouseEvent) => {
      const nextX = Math.max(-maxOffsetX, Math.min(maxOffsetX, orig.x + (ev.clientX - startX)));
      const nextY = Math.max(-maxUp, Math.min(8, orig.y + (ev.clientY - startY)));
      setDragOffset({ x: nextX, y: nextY });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const renderHeadDropdown = (
    menuKey: 'start-head' | 'end-head',
    currentValue: LineEndStyle,
    titleKey: 'lineStartHead' | 'lineEndHead',
    flipIcon: boolean,
    onSelect: (val: LineEndStyle) => void,
  ) => {
    const activeOpt = HEAD_OPTIONS.find((o) => o.value === currentValue) ?? HEAD_OPTIONS[0]!;
    const isOpen = openMenu === menuKey;
    const triggerTitle = `${translate(locale, titleKey)} · ${translate(locale, activeOpt.labelKey)}`;
    return (
      <div className="sb-prop-dropdown">
        <button
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-label={triggerTitle}
          className={`sb-prop-dropdown-trigger${isOpen ? ' is-open' : ''}`}
          data-tip={isOpen ? '' : triggerTitle}
          onClick={() => setOpenMenu((cur) => (cur === menuKey ? null : menuKey))}
          title={triggerTitle}
          type="button"
        >
          <HeadStylePreview flip={flipIcon} value={activeOpt.value} width={22} />
          <span className="sb-prop-dropdown-chevron" aria-hidden="true">▾</span>
        </button>
        {isOpen && (
          <div className="sb-prop-dropdown-menu sb-prop-dropdown-menu--visual" role="listbox">
            {HEAD_OPTIONS.map((opt) => (
              <button
                aria-label={translate(locale, opt.labelKey)}
                aria-selected={currentValue === opt.value}
                className={`sb-prop-dropdown-item sb-prop-dropdown-item--visual${currentValue === opt.value ? ' is-active' : ''}`}
                key={`${menuKey}-${opt.value}`}
                onClick={() => {
                  onSelect(opt.value);
                  setOpenMenu(null);
                }}
                role="option"
                title={translate(locale, opt.labelKey)}
                type="button"
              >
                <HeadStylePreview flip={flipIcon} value={opt.value} width={34} />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="sb-propbar"
      onMouseDown={(e) => e.stopPropagation()}
      ref={barRef}
      style={{
        transform: `translate(calc(-50% + ${dragOffset.x}px), ${dragOffset.y}px)`,
      }}
    >
      <div className="sb-propbar-row">
        <button
          aria-label={translate(locale, 'dragToolbarHint')}
          className="sb-propbar-grip"
          onDoubleClick={() => setDragOffset({ x: 0, y: 0 })}
          onMouseDown={handleStartDrag}
          title={translate(locale, 'dragToolbarHint')}
          type="button"
        >
          <SbIcon name="grip" size={14} />
        </button>

      {isEraserContext && (
        <div className="sb-prop-group">
          <span
            aria-label={translate(locale, 'eraserSize')}
            className="sb-prop-icon"
            data-tip={translate(locale, 'eraserSize')}
            title={translate(locale, 'eraserSize')}
          >
            <SbIcon name="eraser" size={14} />
          </span>
          <input
            aria-label={translate(locale, 'eraserSize')}
            max={64}
            min={6}
            onChange={(e) => onChangeEraserSize(Number(e.target.value))}
            title={translate(locale, 'eraserSize')}
            type="range"
            value={eraserSize}
          />
          <span className="sb-prop-val">{eraserSize}px</span>
        </div>
      )}

      {isLineContext && (
        <div className="sb-prop-group">
          {renderHeadDropdown('start-head', currentStartHead, 'lineStartHead', true, (val) => {
            onChangeLineStartHead(val);
            if (selectedLine) {
              onUpdateSelected({ startHead: val, arrowStart: val !== 'none' }, true);
            }
          })}
          {renderHeadDropdown('end-head', currentEndHead, 'lineEndHead', false, (val) => {
            onChangeLineEndHead(val);
            if (selectedLine) {
              onUpdateSelected({ endHead: val, arrowEnd: val !== 'none' }, true);
            }
          })}
        </div>
      )}

      {(isLineContext || isRectOrEllipseContext) && (() => {
        const activeDash = DASH_OPTIONS.find((o) => o.value === currentDash) ?? DASH_OPTIONS[0]!;
        const isOpen = openMenu === 'dash-style';
        const dashTriggerTitle = `${translate(locale, 'lineDashStyle')} · ${translate(locale, activeDash.labelKey)}`;
        return (
          <div className="sb-prop-group">
            <div className="sb-prop-dropdown">
              <button
                aria-expanded={isOpen}
                aria-haspopup="listbox"
                aria-label={dashTriggerTitle}
                className={`sb-prop-dropdown-trigger${isOpen ? ' is-open' : ''}`}
                data-tip={isOpen ? '' : dashTriggerTitle}
                onClick={() => setOpenMenu((cur) => (cur === 'dash-style' ? null : 'dash-style'))}
                title={dashTriggerTitle}
                type="button"
              >
                <DashStylePreview opt={activeDash} width={22} />
                <span className="sb-prop-dropdown-chevron" aria-hidden="true">▾</span>
              </button>
              {isOpen && (
                <div className="sb-prop-dropdown-menu sb-prop-dropdown-menu--visual" role="listbox">
                  {DASH_OPTIONS.map((opt) => (
                    <button
                      aria-label={translate(locale, opt.labelKey)}
                      aria-selected={currentDash === opt.value}
                      className={`sb-prop-dropdown-item sb-prop-dropdown-item--visual${currentDash === opt.value ? ' is-active' : ''}`}
                      key={`dash-${opt.value}`}
                      onClick={() => {
                        onChangeLineDashStyle(opt.value);
                        if (selectedLine || (first?.kind === 'shape')) {
                          onUpdateSelected({ lineStyle: opt.value, dashed: opt.value !== 'solid' }, true);
                        }
                        setOpenMenu(null);
                      }}
                      role="option"
                      title={translate(locale, opt.labelKey)}
                      type="button"
                    >
                      <DashStylePreview opt={opt} width={44} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {showColor && (() => {
        const activeColor = first
          ? (first.kind === 'stroke' || first.kind === 'text' || first.kind === 'pin'
            ? first.color
            : first.kind === 'frame'
              ? first.borderColor
              : (first.kind === 'shape' || first.kind === 'connector' ? first.strokeColor : strokeColor))
          : strokeColor;
        const isCustomColor = !PALETTE_SWATCHES.some(
          (hex) => hex.toLowerCase() === activeColor.toLowerCase(),
        );
        return (
          <div className="sb-prop-group">
            {PALETTE_SWATCHES.map((hex) => (
              <button
                aria-label={hex}
                className={`sb-color-dot${activeColor.toLowerCase() === hex.toLowerCase() ? ' is-active' : ''}`}
                key={hex}
                onClick={() => onChangeStrokeColor(hex)}
                style={{ background: hex }}
                title={hex}
                type="button"
              />
            ))}
            <span aria-hidden="true" className="sb-color-sep" />
            <label
              className={`sb-color-dot sb-custom-color-dot${isCustomColor ? ' is-active' : ''}`}
              data-tip={translate(locale, 'color')}
              style={isCustomColor ? { background: activeColor } : undefined}
              title={translate(locale, 'color')}
            >
              {!isCustomColor && <span aria-hidden="true">+</span>}
              <input
                aria-label={translate(locale, 'color')}
                className="sb-color-native-input"
                onChange={(e) => onChangeStrokeColor(e.target.value)}
                type="color"
                value={activeColor}
              />
            </label>
          </div>
        );
      })()}

      {showStrokeWidth && (() => {
        const activeStrokeW = first && (first.kind === 'stroke' || first.kind === 'shape' || first.kind === 'connector')
          ? first.strokeWidth
          : strokeWidth;
        return (
          <div className="sb-prop-group">
            <span
              aria-label={translate(locale, 'strokeWidth')}
              className="sb-prop-icon"
              data-tip={translate(locale, 'strokeWidth')}
              title={translate(locale, 'strokeWidth')}
            >
              <SbIcon name="stroke-width" size={14} />
            </span>
            <input
              aria-label={translate(locale, 'strokeWidth')}
              max={18}
              min={1}
              onChange={(e) => onChangeStrokeWidth(Number(e.target.value))}
              title={translate(locale, 'strokeWidth')}
              type="range"
              value={activeStrokeW}
            />
            <span className="sb-prop-val">{activeStrokeW}px</span>
          </div>
        );
      })()}

      {(stickySelection || isTextContext) && (() => {
        const sliderMax = isTextContext ? 256 : 72;
        const inputMax = isTextContext ? 512 : 96;
        return (
          <div className="sb-prop-group">
            <span
              aria-label={translate(locale, 'fontSize')}
              className="sb-prop-icon"
              data-tip={translate(locale, 'fontSize')}
              title={translate(locale, 'fontSize')}
            >
              <SbIcon name="font-size" size={14} />
            </span>
            <input
              aria-label={translate(locale, 'fontSize')}
              max={sliderMax}
              min={12}
              onChange={(e) => onChangeFontSize(Number(e.target.value))}
              title={translate(locale, 'fontSize')}
              type="range"
              value={Math.min(sliderMax, activeFontSize)}
            />
            <input
              aria-label={translate(locale, 'fontSize')}
              className="sb-prop-num-input"
              inputMode="numeric"
              max={inputMax}
              min={8}
              onBlur={() => {
                setFontSizeFocused(false);
                const parsed = Number.parseInt(fontSizeDraft, 10);
                const clamped = Number.isFinite(parsed)
                  ? Math.max(8, Math.min(inputMax, parsed))
                  : activeFontSize;
                setFontSizeDraft(String(clamped));
                if (clamped !== activeFontSize) {
                  onChangeFontSize(clamped);
                }
              }}
              onChange={(e) => {
                const raw = e.target.value;
                setFontSizeDraft(raw);
                const parsed = Number.parseInt(raw, 10);
                if (Number.isFinite(parsed) && parsed >= 8 && parsed <= inputMax) {
                  onChangeFontSize(parsed);
                }
              }}
              onFocus={(e) => {
                setFontSizeFocused(true);
                setFontSizeDraft(String(activeFontSize));
                e.currentTarget.select();
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setFontSizeDraft(String(activeFontSize));
                  setFontSizeFocused(false);
                  e.currentTarget.blur();
                }
              }}
              title={translate(locale, 'fontSize')}
              type="number"
              value={fontSizeFocused ? fontSizeDraft : String(activeFontSize)}
            />
            <span className="sb-prop-val">px</span>
          </div>
        );
      })()}

      {stickySelection && (
        <div className="sb-prop-group">
          {STICKY_THEMES.map((theme) => (
            <button
              aria-label={theme}
              className={`sb-sticky-dot is-${theme}${singleSticky?.colorTheme === theme ? ' is-active' : ''}`}
              key={theme}
              onClick={() => onUpdateSelected({ colorTheme: theme }, true)}
              title={theme}
              type="button"
            />
          ))}
        </div>
      )}

      {isRectOrEllipseContext && (!selectedItems.length || first?.kind === 'shape') && (() => {
        const activeFill = first?.kind === 'shape' ? first.fillColor : fillColor;
        const hasFill = activeFill !== 'transparent';
        return (
          <div className="sb-prop-group">
            <span
              aria-label={translate(locale, 'fillColor')}
              className="sb-prop-icon"
              data-tip={translate(locale, 'fillColor')}
              title={translate(locale, 'fillColor')}
            >
              <SbIcon name="fill-color" size={14} />
            </span>
            <button
              className={`sb-icon-btn sb-icon-btn--sm${!hasFill ? ' is-active' : ''}`}
              data-tip={translate(locale, 'fillColor')}
              onClick={() => onChangeFillColor('transparent')}
              title={translate(locale, 'fillColor')}
              type="button"
            >
              ∅
            </button>
            <span aria-hidden="true" className="sb-color-sep" />
            <label
              className={`sb-color-dot sb-custom-color-dot${hasFill ? ' is-active' : ''}`}
              data-tip={translate(locale, 'fillColor')}
              style={hasFill ? { background: activeFill } : undefined}
              title={translate(locale, 'fillColor')}
            >
              {!hasFill && <span aria-hidden="true">+</span>}
              <input
                aria-label={translate(locale, 'fillColor')}
                className="sb-color-native-input"
                onChange={(e) => onChangeFillColor(e.target.value)}
                type="color"
                value={!hasFill ? '#3b82f6' : activeFill}
              />
            </label>
          </div>
        );
      })()}

      {((hasMedia && first && (first.kind === 'image' || first.kind === 'video')) || isFrameContext)
        && first
        && (first.kind === 'image' || first.kind === 'video' || first.kind === 'frame')
        && (() => {
          const activeOpacity = first.opacity ?? 1;
          return (
            <div className="sb-prop-group">
              <span
                aria-label={translate(locale, 'opacity')}
                className="sb-prop-icon"
                data-tip={translate(locale, 'opacity')}
                title={translate(locale, 'opacity')}
              >
                <SbIcon name="opacity" size={14} />
              </span>
              <input
                aria-label={translate(locale, 'opacity')}
                max={1}
                min={0.1}
                onChange={(e) => onUpdateSelected({ opacity: Number(e.target.value) }, true)}
                step={0.05}
                title={translate(locale, 'opacity')}
                type="range"
                value={activeOpacity}
              />
              <span className="sb-prop-val">{Math.round(activeOpacity * 100)}%</span>
            </div>
          );
        })()}

      {singleImage && (
        <div className="sb-prop-group">
          <button
            aria-label={translate(locale, 'flipH')}
            className="sb-icon-btn sb-icon-btn--sm"
            data-tip={translate(locale, 'flipH')}
            onClick={() => onUpdateSelected({ flipX: !singleImage.flipX }, true)}
            title={translate(locale, 'flipH')}
            type="button"
          >
            <SbIcon name="flip-h" size={14} />
          </button>
          <button
            aria-label={translate(locale, 'flipV')}
            className="sb-icon-btn sb-icon-btn--sm"
            data-tip={translate(locale, 'flipV')}
            onClick={() => onUpdateSelected({ flipY: !singleImage.flipY }, true)}
            title={translate(locale, 'flipV')}
            type="button"
          >
            <SbIcon name="flip-v" size={14} />
          </button>
          <button
            aria-label={translate(locale, 'cropImage')}
            className={`sb-icon-btn sb-icon-btn--sm${croppingId === singleImage.id ? ' is-active' : ''}`}
            data-tip={translate(locale, 'cropImage')}
            onClick={() => onToggleCrop(singleImage.id)}
            title={translate(locale, 'cropImage')}
            type="button"
          >
            <SbIcon name="crop" size={14} />
          </button>
          {singleImage.crop && (
            <button
              aria-label={translate(locale, 'resetCrop')}
              className="sb-icon-btn sb-icon-btn--sm"
              data-tip={translate(locale, 'resetCrop')}
              onClick={() => onUpdateSelected({ crop: undefined }, true)}
              title={translate(locale, 'resetCrop')}
              type="button"
            >
              <SbIcon name="reset-ratio" size={14} />
            </button>
          )}
          <button
            aria-label={translate(locale, 'extractPalette')}
            className="sb-icon-btn sb-icon-btn--sm"
            data-tip={translate(locale, 'extractPalette')}
            onClick={() => onExtractPalette(singleImage.id)}
            title={translate(locale, 'extractPalette')}
            type="button"
          >
            <SbIcon name="palette" size={14} />
          </button>
        </div>
      )}

      {selectedItems.length >= 2 && (
        <div className="sb-prop-group">
          <button aria-label={translate(locale, 'alignLeft')} className="sb-icon-btn sb-icon-btn--sm" data-tip={translate(locale, 'alignLeft')} onClick={() => onAlign('left')} title={translate(locale, 'alignLeft')} type="button"><SbIcon name="align-left" size={14} /></button>
          <button aria-label={translate(locale, 'alignCenter')} className="sb-icon-btn sb-icon-btn--sm" data-tip={translate(locale, 'alignCenter')} onClick={() => onAlign('center')} title={translate(locale, 'alignCenter')} type="button"><SbIcon name="align-center" size={14} /></button>
          <button aria-label={translate(locale, 'alignRight')} className="sb-icon-btn sb-icon-btn--sm" data-tip={translate(locale, 'alignRight')} onClick={() => onAlign('right')} title={translate(locale, 'alignRight')} type="button"><SbIcon name="align-right" size={14} /></button>
          <button aria-label={translate(locale, 'alignTop')} className="sb-icon-btn sb-icon-btn--sm" data-tip={translate(locale, 'alignTop')} onClick={() => onAlign('top')} title={translate(locale, 'alignTop')} type="button"><SbIcon name="align-top" size={14} /></button>
          <button aria-label={translate(locale, 'alignMiddle')} className="sb-icon-btn sb-icon-btn--sm" data-tip={translate(locale, 'alignMiddle')} onClick={() => onAlign('middle')} title={translate(locale, 'alignMiddle')} type="button"><SbIcon name="align-middle" size={14} /></button>
          <button aria-label={translate(locale, 'alignBottom')} className="sb-icon-btn sb-icon-btn--sm" data-tip={translate(locale, 'alignBottom')} onClick={() => onAlign('bottom')} title={translate(locale, 'alignBottom')} type="button"><SbIcon name="align-bottom" size={14} /></button>
          <span className="sb-prop-sep" />
          <button aria-label={translate(locale, 'autoArrangeGrid')} className="sb-icon-btn sb-icon-btn--sm" data-tip={translate(locale, 'autoArrangeGrid')} onClick={() => onAutoArrange('grid')} title={translate(locale, 'autoArrangeGrid')} type="button"><SbIcon name="grid-arrange" size={14} /></button>
          <button aria-label={translate(locale, 'autoArrangeMasonry')} className="sb-icon-btn sb-icon-btn--sm" data-tip={translate(locale, 'autoArrangeMasonry')} onClick={() => onAutoArrange('masonry')} title={translate(locale, 'autoArrangeMasonry')} type="button"><SbIcon name="masonry" size={14} /></button>
        </div>
      )}

      </div>

      {isTextContext && (
        <div className="sb-propbar-row">
          <div className="sb-prop-group">
            <select
              aria-label={translate(locale, 'fontFamily')}
              className="sb-prop-select"
              onChange={(e) => onChangeTextStyle({ fontFamily: e.target.value as TextStyleValues['fontFamily'] })}
              title={translate(locale, 'fontFamily')}
              value={activeTextStyle.fontFamily}
            >
              <option value="sans">{translate(locale, 'fontSans')}</option>
              <option value="serif">{translate(locale, 'fontSerif')}</option>
              <option value="mono">{translate(locale, 'fontMono')}</option>
              <option value="display">{translate(locale, 'fontDisplay')}</option>
            </select>
            <button
              aria-label={translate(locale, 'bold')}
              className={`sb-icon-btn sb-icon-btn--sm${activeTextStyle.fontWeight === 'bold' ? ' is-active' : ''}`}
              data-tip={translate(locale, 'bold')}
              onClick={() =>
                onChangeTextStyle({
                  fontWeight: activeTextStyle.fontWeight === 'bold' ? 'normal' : 'bold',
                })
              }
              title={translate(locale, 'bold')}
              type="button"
            >
              <SbIcon name="bold" size={14} />
            </button>
            <button
              aria-label={translate(locale, 'italic')}
              className={`sb-icon-btn sb-icon-btn--sm${activeTextStyle.fontStyle === 'italic' ? ' is-active' : ''}`}
              data-tip={translate(locale, 'italic')}
              onClick={() =>
                onChangeTextStyle({
                  fontStyle: activeTextStyle.fontStyle === 'italic' ? 'normal' : 'italic',
                })
              }
              title={translate(locale, 'italic')}
              type="button"
            >
              <SbIcon name="italic" size={14} />
            </button>
            <button
              aria-label={translate(locale, 'underline')}
              className={`sb-icon-btn sb-icon-btn--sm${activeTextStyle.textDecoration === 'underline' ? ' is-active' : ''}`}
              data-tip={translate(locale, 'underline')}
              onClick={() =>
                onChangeTextStyle({
                  textDecoration: activeTextStyle.textDecoration === 'underline' ? 'none' : 'underline',
                })
              }
              title={translate(locale, 'underline')}
              type="button"
            >
              <SbIcon name="underline" size={14} />
            </button>
          </div>

          <span className="sb-prop-sep" />

          <div className="sb-prop-group">
            <button
              aria-label={translate(locale, 'textLeft')}
              className={`sb-icon-btn sb-icon-btn--sm${activeTextStyle.align === 'left' ? ' is-active' : ''}`}
              data-tip={translate(locale, 'textLeft')}
              onClick={() => onChangeTextStyle({ align: 'left' })}
              title={translate(locale, 'textLeft')}
              type="button"
            >
              <SbIcon name="text-left" size={14} />
            </button>
            <button
              aria-label={translate(locale, 'textCenter')}
              className={`sb-icon-btn sb-icon-btn--sm${activeTextStyle.align === 'center' ? ' is-active' : ''}`}
              data-tip={translate(locale, 'textCenter')}
              onClick={() => onChangeTextStyle({ align: 'center' })}
              title={translate(locale, 'textCenter')}
              type="button"
            >
              <SbIcon name="text-center" size={14} />
            </button>
            <button
              aria-label={translate(locale, 'textRight')}
              className={`sb-icon-btn sb-icon-btn--sm${activeTextStyle.align === 'right' ? ' is-active' : ''}`}
              data-tip={translate(locale, 'textRight')}
              onClick={() => onChangeTextStyle({ align: 'right' })}
              title={translate(locale, 'textRight')}
              type="button"
            >
              <SbIcon name="text-right" size={14} />
            </button>
          </div>

          <span className="sb-prop-sep" />

          <div className="sb-prop-group">
            <span
              aria-label={translate(locale, 'textStroke')}
              className="sb-prop-icon"
              data-tip={translate(locale, 'textStroke')}
              title={translate(locale, 'textStroke')}
            >
              <SbIcon name="text-stroke" size={14} />
            </span>
            <label
              className={`sb-color-dot sb-custom-color-dot${activeTextStyle.strokeWidth > 0 ? ' is-active' : ''}`}
              data-tip={translate(locale, 'textStrokeColor')}
              style={activeTextStyle.strokeWidth > 0 ? { background: activeTextStyle.strokeColor } : undefined}
              title={translate(locale, 'textStrokeColor')}
            >
              {activeTextStyle.strokeWidth <= 0 && <span aria-hidden="true">+</span>}
              <input
                aria-label={translate(locale, 'textStrokeColor')}
                className="sb-color-native-input"
                onChange={(e) =>
                  onChangeTextStyle({
                    strokeColor: e.target.value,
                    ...(activeTextStyle.strokeWidth <= 0 ? { strokeWidth: 2 } : {}),
                  })
                }
                type="color"
                value={activeTextStyle.strokeColor}
              />
            </label>
            <input
              aria-label={translate(locale, 'textStrokeWidth')}
              className="sb-prop-range-sm"
              max={12}
              min={0}
              onChange={(e) => {
                const w = Number(e.target.value);
                onChangeTextStyle({
                  strokeWidth: w,
                  ...(activeTextStyle.strokeWidth <= 0 && w > 0
                    ? { strokeColor: activeTextStyle.strokeColor || '#000000' }
                    : {}),
                });
              }}
              step={1}
              title={translate(locale, 'textStrokeWidth')}
              type="range"
              value={activeTextStyle.strokeWidth}
            />
            <span className="sb-prop-val">{activeTextStyle.strokeWidth}px</span>
            {activeTextStyle.strokeWidth > 0 && (
              <button
                aria-label={translate(locale, 'clearTextStroke')}
                className="sb-icon-btn sb-icon-btn--sm"
                data-tip={translate(locale, 'clearTextStroke')}
                onClick={() => onChangeTextStyle({ strokeWidth: 0 })}
                title={translate(locale, 'clearTextStroke')}
                type="button"
              >
                <SbIcon name="close" size={12} />
              </button>
            )}
          </div>

          {isTextContext && (
            <>
              <span className="sb-prop-sep" />
              <div className="sb-prop-group">
                <span
                  aria-label={translate(locale, 'showBg')}
                  className="sb-prop-icon"
                  data-tip={translate(locale, 'showBg')}
                  title={translate(locale, 'showBg')}
                >
                  <SbIcon name="bg-color" size={14} />
                </span>
                <label
                  className={`sb-color-dot sb-custom-color-dot${hasAnySelectedTextBackground ? ' is-active' : ''}`}
                  data-tip={translate(locale, 'showBg')}
                  style={hasAnySelectedTextBackground ? { background: activeTextBackground.backgroundColor } : undefined}
                  title={translate(locale, 'showBg')}
                >
                  {!hasAnySelectedTextBackground && <span aria-hidden="true">+</span>}
                  <input
                    aria-label={translate(locale, 'showBg')}
                    className="sb-color-native-input"
                    disabled={textBackgroundDisabled}
                    onChange={(e) =>
                      changeTextBackground({ showBackground: true, backgroundColor: e.target.value })
                    }
                    type="color"
                    value={activeTextBackground.backgroundColor}
                  />
                </label>
                {hasAnySelectedTextBackground && (
                  <button
                    aria-label={translate(locale, 'clearBg')}
                    className="sb-icon-btn sb-icon-btn--sm"
                    data-tip={translate(locale, 'clearBg')}
                    disabled={textBackgroundDisabled}
                    onClick={() => changeTextBackground({ showBackground: false })}
                    title={translate(locale, 'clearBg')}
                    type="button"
                  >
                    <SbIcon name="close" size={12} />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {activeFrame && (
        <div className="sb-propbar-row">
          <div className="sb-prop-group">
            <span
              aria-label={translate(locale, 'fontSize')}
              className="sb-prop-icon"
              data-tip={translate(locale, 'fontSize')}
              title={translate(locale, 'fontSize')}
            >
              <SbIcon name="font-size" size={14} />
            </span>
            <input
              aria-label={translate(locale, 'fontSize')}
              className="sb-prop-range-sm"
              max={96}
              min={10}
              onChange={(e) => onUpdateSelected({ titleFontSize: Number(e.target.value) }, true)}
              title={translate(locale, 'fontSize')}
              type="range"
              value={Math.min(96, activeFrameTitleSize)}
            />
            <input
              aria-label={translate(locale, 'fontSize')}
              className="sb-prop-num-input"
              inputMode="numeric"
              max={256}
              min={8}
              onBlur={() => {
                setFrameSizeFocused(false);
                const parsed = Number.parseInt(frameSizeDraft, 10);
                const clamped = Number.isFinite(parsed)
                  ? Math.max(8, Math.min(256, parsed))
                  : activeFrameTitleSize;
                setFrameSizeDraft(String(clamped));
                if (clamped !== activeFrameTitleSize) {
                  onUpdateSelected({ titleFontSize: clamped }, true);
                }
              }}
              onChange={(e) => {
                const raw = e.target.value;
                setFrameSizeDraft(raw);
                const parsed = Number.parseInt(raw, 10);
                if (Number.isFinite(parsed) && parsed >= 8 && parsed <= 256) {
                  onUpdateSelected({ titleFontSize: parsed }, true);
                }
              }}
              onFocus={(e) => {
                setFrameSizeFocused(true);
                setFrameSizeDraft(String(activeFrameTitleSize));
                e.currentTarget.select();
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setFrameSizeDraft(String(activeFrameTitleSize));
                  setFrameSizeFocused(false);
                  e.currentTarget.blur();
                }
              }}
              title={translate(locale, 'fontSize')}
              type="number"
              value={frameSizeFocused ? frameSizeDraft : String(activeFrameTitleSize)}
            />
            <span className="sb-prop-val">px</span>
          </div>

          <div className="sb-prop-group">
            <label
              className="sb-color-dot sb-custom-color-dot is-active"
              data-tip={translate(locale, 'frameTitleColor')}
              style={{ background: activeFrame.titleColor || activeFrame.borderColor }}
              title={translate(locale, 'frameTitleColor')}
            >
              <input
                aria-label={translate(locale, 'frameTitleColor')}
                className="sb-color-native-input"
                onChange={(e) => onUpdateSelected({ titleColor: e.target.value }, true)}
                type="color"
                value={activeFrame.titleColor || activeFrame.borderColor}
              />
            </label>
          </div>

          <span className="sb-prop-sep" />

          <div className="sb-prop-group">
            <select
              aria-label={translate(locale, 'fontFamily')}
              className="sb-prop-select"
              onChange={(e) =>
                onUpdateSelected({ titleFontFamily: e.target.value as TextStyleValues['fontFamily'] }, true)
              }
              title={translate(locale, 'fontFamily')}
              value={activeFrame.titleFontFamily ?? 'sans'}
            >
              <option value="sans">{translate(locale, 'fontSans')}</option>
              <option value="serif">{translate(locale, 'fontSerif')}</option>
              <option value="mono">{translate(locale, 'fontMono')}</option>
              <option value="display">{translate(locale, 'fontDisplay')}</option>
            </select>
            <button
              aria-label={translate(locale, 'bold')}
              className={`sb-icon-btn sb-icon-btn--sm${(activeFrame.titleFontWeight ?? 'semibold') === 'bold' ? ' is-active' : ''}`}
              data-tip={translate(locale, 'bold')}
              onClick={() =>
                onUpdateSelected(
                  { titleFontWeight: (activeFrame.titleFontWeight ?? 'semibold') === 'bold' ? 'normal' : 'bold' },
                  true,
                )
              }
              title={translate(locale, 'bold')}
              type="button"
            >
              <SbIcon name="bold" size={14} />
            </button>
            <button
              aria-label={translate(locale, 'italic')}
              className={`sb-icon-btn sb-icon-btn--sm${activeFrame.titleFontStyle === 'italic' ? ' is-active' : ''}`}
              data-tip={translate(locale, 'italic')}
              onClick={() =>
                onUpdateSelected(
                  { titleFontStyle: activeFrame.titleFontStyle === 'italic' ? 'normal' : 'italic' },
                  true,
                )
              }
              title={translate(locale, 'italic')}
              type="button"
            >
              <SbIcon name="italic" size={14} />
            </button>
            <button
              aria-label={translate(locale, 'underline')}
              className={`sb-icon-btn sb-icon-btn--sm${activeFrame.titleTextDecoration === 'underline' ? ' is-active' : ''}`}
              data-tip={translate(locale, 'underline')}
              onClick={() =>
                onUpdateSelected(
                  { titleTextDecoration: activeFrame.titleTextDecoration === 'underline' ? 'none' : 'underline' },
                  true,
                )
              }
              title={translate(locale, 'underline')}
              type="button"
            >
              <SbIcon name="underline" size={14} />
            </button>
          </div>

          <span className="sb-prop-sep" />

          <div className="sb-prop-group">
            <select
              aria-label={translate(locale, 'frameTitlePosition')}
              className="sb-prop-select"
              onChange={(e) => onUpdateSelected({ titlePosition: e.target.value as FrameTitlePosition }, true)}
              title={translate(locale, 'frameTitlePosition')}
              value={activeFrame.titlePosition ?? 'top-left'}
            >
              <option value="top-left">{translate(locale, 'posTopLeft')}</option>
              <option value="top-center">{translate(locale, 'posTopCenter')}</option>
              <option value="top-right">{translate(locale, 'posTopRight')}</option>
              <option value="bottom-left">{translate(locale, 'posBottomLeft')}</option>
              <option value="bottom-center">{translate(locale, 'posBottomCenter')}</option>
              <option value="bottom-right">{translate(locale, 'posBottomRight')}</option>
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
