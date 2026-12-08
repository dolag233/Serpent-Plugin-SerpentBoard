import { useEffect, useMemo, useRef, useState } from 'react';

import { hostBridge } from '../bridge';
import type { Locale } from '../i18n';
import { translate } from '../i18n';
import type { AssetSummary } from '../types';
import { SbIcon, type SbIconName } from './Icons';

export interface CommandPaletteAction {
  id: string;
  label: string;
  shortcut?: string;
  icon: SbIconName;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  locale: Locale;
  actions: readonly CommandPaletteAction[];
  onClose: () => void;
  onInsertAsset: (asset: AssetSummary) => void;
}

type PaletteEntry =
  | { kind: 'action'; key: string; action: CommandPaletteAction }
  | { kind: 'asset'; key: string; asset: AssetSummary };

export function CommandPalette({
  open,
  locale,
  actions,
  onClose,
  onInsertAsset,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [assets, setAssets] = useState<AssetSummary[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void hostBridge
        .invokeCommand<{ items: AssetSummary[] }>('board.search-assets', {
          query: query.trim() || null,
          limit: 12,
          offset: 0,
        })
        .then((res) => {
          if (cancelled) return;
          setAssets(
            res.items.filter((it) => !it.displayName.toLowerCase().endsWith('.serpboard')),
          );
        })
        .catch(() => {
          if (!cancelled) setAssets([]);
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const matchedActions = actions
      .filter((a) => !q || a.label.toLowerCase().includes(q) || (a.shortcut && a.shortcut.toLowerCase().includes(q)))
      .map((action): PaletteEntry => ({ kind: 'action', key: `act:${action.id}`, action }));
    const matchedAssets = assets
      .slice(0, q ? 12 : 6)
      .map((asset): PaletteEntry => ({ kind: 'asset', key: `asset:${asset.assetId}`, asset }));
    return [...matchedActions, ...matchedAssets];
  }, [actions, assets, query]);

  useEffect(() => {
    setActiveIndex((idx) => Math.min(idx, Math.max(0, entries.length - 1)));
  }, [entries.length]);

  if (!open) return null;

  const executeEntry = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    onClose();
    if (entry.kind === 'action') {
      entry.action.run();
    } else {
      onInsertAsset(entry.asset);
    }
  };

  const actionEntries = entries.filter((e): e is Extract<PaletteEntry, { kind: 'action' }> => e.kind === 'action');
  const assetEntries = entries.filter((e): e is Extract<PaletteEntry, { kind: 'asset' }> => e.kind === 'asset');

  return (
    <div
      className="sb-cmd-backdrop"
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        aria-label={translate(locale, 'tabCommandTitle')}
        className="sb-cmd-palette"
        onMouseDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        role="dialog"
      >
        <div className="sb-cmd-input-row">
          <SbIcon name="search" size={15} />
          <input
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || e.key === 'Tab') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(entries.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeEntry(entries[activeIndex]);
              }
            }}
            placeholder={translate(locale, 'commandPalettePlaceholder')}
            ref={inputRef}
            value={query}
          />
          <kbd className="sb-kbd">Esc</kbd>
        </div>

        <div className="sb-cmd-list">
          {entries.length === 0 ? (
            <div className="sb-cmd-empty">{translate(locale, 'commandPaletteEmpty')}</div>
          ) : (
            <>
              {actionEntries.length > 0 && (
                <div className="sb-cmd-section">{translate(locale, 'commandSectionActions')}</div>
              )}
              {actionEntries.map((entry) => {
                const idx = entries.indexOf(entry);
                return (
                  <button
                    className={`sb-cmd-item${idx === activeIndex ? ' is-selected' : ''}`}
                    key={entry.key}
                    onClick={() => executeEntry(entry)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    type="button"
                  >
                    <SbIcon name={entry.action.icon} size={15} />
                    <span className="sb-cmd-label">{entry.action.label}</span>
                    {entry.action.shortcut && <kbd className="sb-kbd">{entry.action.shortcut}</kbd>}
                  </button>
                );
              })}

              {assetEntries.length > 0 && (
                <div className="sb-cmd-section">{translate(locale, 'commandSectionAssets')}</div>
              )}
              {assetEntries.map((entry) => {
                const idx = entries.indexOf(entry);
                return (
                  <button
                    className={`sb-cmd-item${idx === activeIndex ? ' is-selected' : ''}`}
                    key={entry.key}
                    onClick={() => executeEntry(entry)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    type="button"
                  >
                    <SbIcon name="library" size={15} />
                    <span className="sb-cmd-label">{entry.asset.displayName}</span>
                    <span className="sb-cmd-meta">{entry.asset.mediaType}</span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
