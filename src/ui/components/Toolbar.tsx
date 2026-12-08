import type { Locale, MessageKey } from '../i18n';
import { translate } from '../i18n';
import type { ToolId } from '../types';
import { SbIcon, type SbIconName } from './Icons';

interface ToolbarProps {
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  locale: Locale;
}

const TOOL_GROUPS: ReadonlyArray<ReadonlyArray<{ id: ToolId; icon: SbIconName; labelKey: MessageKey; shortcut: string }>> = [
  [
    { id: 'select', icon: 'select', labelKey: 'toolSelect', shortcut: 'V' },
    { id: 'hand', icon: 'hand', labelKey: 'toolHand', shortcut: 'H' },
  ],
  [
    { id: 'pen', icon: 'pen', labelKey: 'toolPen', shortcut: 'P' },
    { id: 'highlighter', icon: 'highlighter', labelKey: 'toolHighlighter', shortcut: 'M' },
    { id: 'eraser', icon: 'eraser', labelKey: 'toolEraser', shortcut: 'E' },
  ],
  [
    { id: 'line', icon: 'line', labelKey: 'toolLine', shortcut: 'L' },
    { id: 'rect', icon: 'rect', labelKey: 'toolRect', shortcut: 'R' },
    { id: 'ellipse', icon: 'ellipse', labelKey: 'toolEllipse', shortcut: 'O' },
  ],
  [
    { id: 'text', icon: 'text', labelKey: 'toolText', shortcut: 'T' },
    { id: 'sticky', icon: 'sticky', labelKey: 'toolSticky', shortcut: 'N' },
    { id: 'frame', icon: 'frame', labelKey: 'toolFrame', shortcut: 'F' },
  ],
];

export function Toolbar({ activeTool, onSelectTool, locale }: ToolbarProps) {
  return (
    <div
      aria-label="Tools"
      className="sb-toolbar"
      onMouseDown={(e) => e.stopPropagation()}
      role="toolbar"
    >
      {TOOL_GROUPS.map((group, groupIndex) => (
        <div className="sb-tool-group" key={groupIndex}>
          {groupIndex > 0 && <div className="sb-tool-divider" />}
          {group.map((tool) => {
            const label = translate(locale, tool.labelKey);
            const tip = `${label} (${tool.shortcut})`;
            return (
              <button
                aria-label={label}
                aria-pressed={activeTool === tool.id}
                className={`sb-tool-btn${activeTool === tool.id ? ' is-active' : ''}`}
                data-tool={tool.id}
                key={tool.id}
                onClick={() => onSelectTool(tool.id)}
                type="button"
              >
                <SbIcon name={tool.icon} size={16} />
                <span className="sb-tool-tip" role="presentation">{tip}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
