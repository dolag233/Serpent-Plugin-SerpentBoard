import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';

import { SbIcon, type SbIconName } from './Icons';
import './ContextMenu.css';

export interface ContextMenuEntry {
  kind?: 'item' | 'separator' | 'custom' | 'submenu';
  id: string;
  label?: string;
  shortcut?: string;
  icon?: SbIconName;
  danger?: boolean;
  disabled?: boolean;
  children?: readonly ContextMenuEntry[];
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
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);
  const [submenuPlacement, setSubmenuPlacement] = useState<{
    id: string | null;
    side: 'left' | 'right';
    vertical: 'top' | 'bottom';
  }>({ id: null, side: 'right', vertical: 'top' });

  const placeSubmenu = (id: string, rect: DOMRect, childCount: number) => {
    const estimatedHeight = Math.min(window.innerHeight - 16, childCount * 32 + 12);
    setSubmenuPlacement({
      id,
      side: rect.right + 224 <= window.innerWidth ? 'right' : 'left',
      vertical: rect.top + estimatedHeight <= window.innerHeight - 8 ? 'top' : 'bottom',
    });
  };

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
        if (entry.kind === 'submenu' && entry.children?.length) {
          const isOpen = openSubmenu === entry.id;
          const openFromPointer = (event: ReactMouseEvent<HTMLDivElement>) => {
            placeSubmenu(entry.id, event.currentTarget.getBoundingClientRect(), entry.children!.length);
            setOpenSubmenu(entry.id);
          };
          return (
            <div
              className="sb-ctx-submenu-anchor"
              data-open-side={submenuPlacement.id === entry.id ? submenuPlacement.side : 'right'}
              data-open-vertical={submenuPlacement.id === entry.id ? submenuPlacement.vertical : 'top'}
              key={entry.id}
              onFocus={(event) => {
                placeSubmenu(entry.id, event.currentTarget.getBoundingClientRect(), entry.children!.length);
                setOpenSubmenu(entry.id);
              }}
              onMouseEnter={openFromPointer}
              onMouseLeave={() => setOpenSubmenu(null)}
            >
              <button
                aria-expanded={isOpen}
                aria-haspopup="menu"
                className="sb-ctx-item sb-ctx-submenu-trigger"
                disabled={entry.disabled}
                onClick={(event) => {
                  if (!isOpen) {
                    placeSubmenu(entry.id, event.currentTarget.getBoundingClientRect(), entry.children!.length);
                  }
                  setOpenSubmenu(entry.id);
                }}
                role="menuitem"
                type="button"
              >
                {entry.icon && <SbIcon name={entry.icon} size={14} />}
                <span>{entry.label}</span>
                <span aria-hidden="true" className="sb-ctx-submenu-chevron">›</span>
              </button>
              {isOpen && (
                <div className="sb-context-submenu" role="menu">
                  {entry.children.map((child) => {
                    if (child.kind === 'separator') return <div className="sb-ctx-sep" key={child.id} />;
                    if (child.kind === 'custom' && child.render) {
                      return <div className="sb-ctx-custom" key={child.id}>{child.render()}</div>;
                    }
                    return (
                      <button
                        className={`sb-ctx-item${child.danger ? ' is-danger' : ''}`}
                        disabled={child.disabled}
                        key={child.id}
                        onClick={() => {
                          child.onSelect?.();
                          onClose();
                        }}
                        role="menuitem"
                        type="button"
                      >
                        {child.icon && <SbIcon name={child.icon} size={14} />}
                        <span>{child.label}</span>
                        {child.shortcut && <span className="sb-ctx-shortcut">{child.shortcut}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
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
