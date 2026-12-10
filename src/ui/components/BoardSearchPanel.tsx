import { useEffect, useMemo, useRef, useState } from 'react';

import {
  getBoardSearchSections,
  searchBoardItems,
  type BoardSearchMetadataIndex,
} from '../canvas/board-search';
import { getFrameMemberCount } from '../canvas/frame-collapse';
import type { BoardItem } from '../types';
import './board-search-panel.css';

export interface BoardSearchPanelLabels {
  title: string;
  placeholder: string;
  sections: string;
  results: string;
  close: string;
  noSections: string;
  noResults: string;
  searchHint: string;
  memberCount: (count: number) => string;
}

export interface BoardSearchPanelProps {
  open: boolean;
  items: readonly BoardItem[];
  mediaMetadata?: BoardSearchMetadataIndex;
  labels: BoardSearchPanelLabels;
  onClose: () => void;
  onNavigate: (itemId: string) => void;
  /** Parent can temporarily dim non-matching nodes while a query is active. */
  onQueryChange?: (query: string, matchingIds: ReadonlySet<string>) => void;
}

export function BoardSearchPanel({
  open,
  items,
  mediaMetadata,
  labels,
  onClose,
  onNavigate,
  onQueryChange,
}: BoardSearchPanelProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sections = useMemo(() => getBoardSearchSections(items), [items]);
  const results = useMemo(
    () => searchBoardItems(query, items, mediaMetadata),
    [items, mediaMetadata, query],
  );
  const itemResults = useMemo(() => results.filter((result) => result.kind !== 'section'), [results]);
  const visibleSections = useMemo(() => {
    const needle = query.trim().normalize('NFKC').toLocaleLowerCase();
    return needle
      ? sections.filter((section) => section.title.normalize('NFKC').toLocaleLowerCase().includes(needle))
      : sections;
  }, [query, sections]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      onQueryChange?.('', new Set());
      return;
    }
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [onQueryChange, open]);

  useEffect(() => {
    if (!open) return;
    onQueryChange?.(query, new Set(results.map((result) => result.id)));
  }, [onQueryChange, open, query, results]);

  if (!open) return null;

  const navigate = (itemId: string) => {
    onNavigate(itemId);
    setQuery('');
    onQueryChange?.('', new Set());
    onClose();
  };

  return (
    <section
      aria-label={labels.title}
      className="sb-board-search-panel"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onQueryChange?.('', new Set());
          onClose();
        }
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
      role="dialog"
    >
      <header className="sb-board-search-header">
        <strong>{labels.title}</strong>
        <button
          aria-label={labels.close}
          className="sb-icon-btn sb-board-search-close"
          data-hover-tip={labels.close}
          onClick={() => {
            onQueryChange?.('', new Set());
            onClose();
          }}
          type="button"
        >
          ×
        </button>
      </header>
      <input
        className="sb-board-search-input"
        onChange={(event) => setQuery(event.target.value)}
        placeholder={labels.placeholder}
        ref={inputRef}
        type="search"
        value={query}
      />

      <div className="sb-board-search-list">
        <h3>{labels.sections}</h3>
        {visibleSections.length === 0 ? (
          <p className="sb-board-search-empty">{labels.noSections}</p>
        ) : (
          visibleSections.map((section) => (
            <button
              className="sb-board-search-result"
              key={`section:${section.id}`}
              onClick={() => navigate(section.id)}
              type="button"
            >
              <span className="sb-board-search-result-label">{section.title}</span>
              <span className="sb-board-search-result-meta">
                {labels.memberCount(getFrameMemberCount(items, section.id))}
              </span>
            </button>
          ))
        )}

        {query.trim().length > 0 && (
          <>
            <h3>{labels.results}</h3>
            {itemResults.length === 0 ? (
              <p className="sb-board-search-empty">{labels.noResults}</p>
            ) : (
              itemResults.map((result) => (
                <button
                  className="sb-board-search-result"
                  key={`item:${result.id}`}
                  onClick={() => navigate(result.id)}
                  type="button"
                >
                  <span className="sb-board-search-result-label">{result.label}</span>
                  <span className="sb-board-search-result-meta">{result.kind}</span>
                </button>
              ))
            )}
          </>
        )}
        {!query.trim() && <p className="sb-board-search-empty">{labels.searchHint}</p>}
      </div>
    </section>
  );
}
