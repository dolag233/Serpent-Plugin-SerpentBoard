import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';

import { hostBridge } from '../bridge';
import type { Locale } from '../i18n';
import { translate } from '../i18n';
import type { AssetSummary, FolderSummary } from '../types';
import { SbIcon } from './Icons';

interface BoardSidebarHubProps {
  boards: readonly AssetSummary[];
  folders: readonly FolderSummary[];
  activeBoardId: string | null;
  defaultFolderId: string | null;
  locale: Locale;
  onClose: () => void;
  onSelectBoard: (board: AssetSummary) => void;
  onBoardCreated: (board: AssetSummary) => void;
}

function BoardThumbnail({ board }: { board: AssetSummary }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div className="sb-board-thumb sb-board-thumb-fallback" aria-hidden="true">
        <svg width="20" height="16" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <rect x="1.5" y="1.5" width="17" height="13" rx="2" />
          <rect x="4" y="4" width="5" height="4" rx="0.8" />
          <rect x="10.5" y="4.5" width="5.5" height="7" rx="0.8" />
          <line x1="4" y1="10.5" x2="8.5" y2="10.5" />
        </svg>
      </div>
    );
  }

  return (
    <img
      alt={board.displayName}
      className="sb-board-thumb"
      onError={() => setImgFailed(true)}
      src={hostBridge.buildLibraryMediaUrl('thumbnail', board.assetId)}
    />
  );
}

export function BoardSidebarHub({
  boards,
  folders,
  activeBoardId,
  defaultFolderId,
  locale,
  onClose,
  onSelectBoard,
  onBoardCreated,
}: BoardSidebarHubProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [targetFolderId, setTargetFolderId] = useState<string>(defaultFolderId ?? '');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sidebarWidth, setSidebarWidth] = useState(256);

  const folderNameById = new Map(folders.map((f) => [f.folderId, f.relativePath || f.name]));
  const normalizedQuery = query.trim().toLowerCase();
  const filteredBoards = normalizedQuery
    ? boards.filter((board) => {
        const folderLabel = board.managedFolderId
          ? folderNameById.get(board.managedFolderId) ?? ''
          : translate(locale, 'rootFolder');
        return (
          board.displayName.toLowerCase().includes(normalizedQuery)
          || folderLabel.toLowerCase().includes(normalizedQuery)
        );
      })
    : boards;

  const handleStartResizeWidth = (e: ReactMouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      const nextWidth = Math.max(220, Math.min(420, startWidth + (ev.clientX - startX)));
      setSidebarWidth(nextWidth);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleCreate = async () => {
    if (creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await hostBridge.invokeCommand<{ board: AssetSummary }>('board.create', {
        title: newTitle.trim() || undefined,
        folderId: targetFolderId || null,
      });
      setCreateOpen(false);
      setNewTitle('');
      onBoardCreated(res.board);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      setCreateError(translate(locale, 'createBoardFailed', { reason }));
    } finally {
      setCreating(false);
    }
  };

  return (
    <aside
      className="sb-boards-sidebar"
      onMouseDown={(e) => e.stopPropagation()}
      style={{ width: sidebarWidth }}
    >
      <div
        aria-hidden="true"
        className="sb-sidebar-resize-e"
        onMouseDown={handleStartResizeWidth}
      />
      <div className="sb-drawer-header">
        <div className="sb-drawer-title">
          <strong>{translate(locale, 'boardsList')}</strong>
          {boards.length > 0 && <span className="sb-drawer-count">{boards.length}</span>}
        </div>
        <div className="sb-sidebar-header-actions">
          <button
            className="sb-primary-btn sb-primary-btn--sm"
            onClick={() => {
              setTargetFolderId(defaultFolderId ?? '');
              setCreateError(null);
              setCreateOpen(true);
            }}
            type="button"
          >
            <SbIcon name="plus" size={12} />
            <span>{translate(locale, 'newBoard')}</span>
          </button>
          <button
            aria-label={translate(locale, 'collapseLabel')}
            className="sb-icon-btn sb-icon-btn--sm sb-icon-btn--ghost"
            data-hover-tip={translate(locale, 'collapseLabel')}
            onClick={onClose}
            type="button"
          >
            <SbIcon name="panel-left-close" size={14} />
          </button>
        </div>
      </div>

      <div className="sb-drawer-search">
        <span className="sb-drawer-search-icon" aria-hidden="true">
          <SbIcon name="search" size={13} />
        </span>
        <input
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder={translate(locale, 'searchBoards')}
          type="search"
          value={query}
        />
        {query && (
          <button
            aria-label={translate(locale, 'cancel')}
            className="sb-drawer-search-clear"
            onClick={() => setQuery('')}
            type="button"
          >
            <SbIcon name="close" size={11} />
          </button>
        )}
      </div>

      <div className="sb-board-list">
        {boards.length === 0 ? (
          <div className="sb-sidebar-empty">
            <p>{translate(locale, 'noBoards')}</p>
            <small>{translate(locale, 'noBoardsHint')}</small>
          </div>
        ) : filteredBoards.length === 0 ? (
          <div className="sb-drawer-empty">{translate(locale, 'libraryEmpty')}</div>
        ) : (
          filteredBoards.map((board) => {
            const folderLabel = board.managedFolderId
              ? folderNameById.get(board.managedFolderId) ?? ''
              : translate(locale, 'rootFolder');
            return (
              <button
                className={`sb-board-row${board.assetId === activeBoardId ? ' is-active' : ''}`}
                key={board.assetId}
                onClick={() => onSelectBoard(board)}
                type="button"
              >
                <BoardThumbnail
                  board={board}
                  key={`${board.assetId}:${board.currentRevisionId}`}
                />
                <div className="sb-board-meta">
                  <span className="sb-board-name">{board.displayName}</span>
                  <span className="sb-board-folder">{folderLabel}</span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {createOpen && createPortal(
        <div className="sb-modal-backdrop" onClick={() => { if (!creating) setCreateOpen(false); }}>
          <div className="sb-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{translate(locale, 'createBoardTitle')}</h3>
            <label className="sb-field">
              <span>{translate(locale, 'boardNameLabel')}</span>
              <input
                autoFocus
                disabled={creating}
                onChange={(e) => {
                  setNewTitle(e.target.value);
                  if (createError) setCreateError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCreate();
                  else if (e.key === 'Escape' && !creating) {
                    e.stopPropagation();
                    setCreateOpen(false);
                  }
                }}
                placeholder={translate(locale, 'boardNamePlaceholder')}
                value={newTitle}
              />
            </label>
            <label className="sb-field">
              <span>{translate(locale, 'saveFolderLabel')}</span>
              <select
                disabled={creating}
                onChange={(e) => setTargetFolderId(e.target.value)}
                value={targetFolderId}
              >
                <option value="">{translate(locale, 'rootFolder')}</option>
                {folders.map((folder) => (
                  <option key={folder.folderId} value={folder.folderId}>
                    {folder.relativePath || folder.name}
                  </option>
                ))}
              </select>
            </label>
            {createError && (
              <p className="sb-modal-error" role="alert">
                {createError}
              </p>
            )}
            <div className="sb-modal-actions">
              <button
                className="sb-mini-btn"
                disabled={creating}
                onClick={() => setCreateOpen(false)}
                type="button"
              >
                {translate(locale, 'cancel')}
              </button>
              <button
                className="sb-primary-btn"
                disabled={creating}
                onClick={() => void handleCreate()}
                type="button"
              >
                {translate(locale, creating ? 'creating' : 'create')}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </aside>
  );
}
