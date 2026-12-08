import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { SbIcon, type SbIconName } from './Icons';

export interface ContextMenuEntry {
  kind?: 'item' | 'separator' | 'custom';
  id: string;
  label?: string;
  shortcut?: string;
  icon?: SbIconName;
  danger?: boolean;
  disabled?: boolean;
  onSelect?: () => void;
  render?: () => ReactNode;
}

interface ContextMenuProps {
  x: number;
  y: number;
  entries: readonly ContextMenuEntry[];
  onClose: () => void;
}

export function ContextMenu({ x, y, entries, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
    setPos({
      left: Math.min(Math.max(8, x), maxLeft),
      top: Math.min(Math.max(8, y), maxTop),
    });
  }, [x, y, entries.length]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  if (entries.length === 0) return null;

  return (
    <div
      className="sb-context-menu"
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      ref={menuRef}
      role="menu"
      style={{ left: pos.left, top: pos.top }}
    >
      {entries.map((entry) => {
        if (entry.kind === 'separator') {
          return <div className="sb-ctx-sep" key={entry.id} />;
        }
        if (entry.kind === 'custom' && entry.render) {
          return (
            <div className="sb-ctx-custom" key={entry.id}>
              {entry.render()}
            </div>
          );
        }
        return (
          <button
            className={`sb-ctx-item${entry.danger ? ' is-danger' : ''}`}
            disabled={entry.disabled}
            key={entry.id}
            onClick={() => {
              entry.onSelect?.();
              onClose();
            }}
            role="menuitem"
            type="button"
          >
            {entry.icon && <SbIcon name={entry.icon} size={14} />}
            <span>{entry.label}</span>
            {entry.shortcut && <span className="sb-ctx-shortcut">{entry.shortcut}</span>}
          </button>
        );
      })}
    </div>
  );
}
