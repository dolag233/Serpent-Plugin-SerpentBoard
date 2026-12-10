import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

import { hostBridge } from '../bridge';
import type { Locale } from '../i18n';
import { translate } from '../i18n';
import type { AssetSummary, CollectionSummary, FolderSummary, TagSummary } from '../types';
import { SbIcon } from './Icons';

interface LibraryDrawerProps {
  open: boolean;
  locale: Locale;
  onClose: () => void;
  onInsertAsset: (asset: AssetSummary) => void;
  onPointerDragAsset?: (
    asset: AssetSummary,
    startEvent: ReactMouseEvent<HTMLButtonElement>,
    onDragStarted: () => void,
  ) => void;
}

function LibraryThumb({ asset }: { asset: AssetSummary }) {
  const [stage, setStage] = useState<'thumbnail' | 'preview' | 'fallback'>(() =>
    asset.mediaType === 'audio' || asset.mediaType === 'other' ? 'fallback' : 'thumbnail',
  );

  if (stage === 'fallback' || !asset.assetId) {
    return (
      <div className="sb-drawer-thumb-fallback" aria-hidden="true">
        <SbIcon
          name={asset.mediaType === 'audio' ? 'audio' : asset.mediaType === 'other' ? 'file' : 'image-fallback'}
          size={20}
        />
      </div>
    );
  }

  return (
    <img
      alt={asset.displayName}
      decoding="async"
      draggable={false}
      loading="lazy"
      onError={() => setStage((cur) => (cur === 'thumbnail' ? 'preview' : 'fallback'))}
      src={hostBridge.buildLibraryMediaUrl(stage, asset.assetId)}
    />
  );
}

export function LibraryDrawer({ open, locale, onClose, onInsertAsset, onPointerDragAsset }: LibraryDrawerProps) {
  const suppressNextClickRef = useRef(false);
  const [query, setQuery] = useState('');
  const [folderId, setFolderId] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [tagName, setTagName] = useState('');
  const [folders, setFolders] = useState<FolderSummary[]>([]);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [tags, setTags] = useState<TagSummary[]>([]);
  const [items, setItems] = useState<AssetSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(296);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void Promise.all([
      hostBridge.invokeCommand<{ folders: FolderSummary[] }>('board.list-folders').catch(() => ({ folders: [] })),
      hostBridge.invokeCommand<{ collections: CollectionSummary[] }>('board.list-collections').catch(() => ({ collections: [] })),
      hostBridge.invokeCommand<{ tags: TagSummary[] }>('board.list-tags').catch(() => ({ tags: [] })),
    ]).then(([fRes, cRes, tRes]) => {
      if (cancelled) return;
      setFolders(fRes.folders ?? []);
      setCollections(cRes.collections ?? []);
      setTags(tRes.tags ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      void hostBridge
        .invokeCommand<{ items: AssetSummary[] }>('board.search-assets', {
          query: query.trim() || null,
          ...(folderId ? { folderId } : {}),
          ...(collectionId ? { collectionId } : {}),
          ...(tagName ? { tagName } : {}),
          limit: 80,
          offset: 0,
        })
        .then((res) => {
          if (cancelled) return;
          setItems(
            res.items.filter((it) => !it.displayName.toLowerCase().endsWith('.serpboard')),
          );
        })
        .catch(() => {
          if (!cancelled) setItems([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [collectionId, folderId, open, query, tagName]);

  if (!open) return null;

  const handleStartResizeWidth = (e: ReactMouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = drawerWidth;
    const onMove = (ev: MouseEvent) => {
      const nextWidth = Math.max(248, Math.min(520, startWidth + (startX - ev.clientX)));
      setDrawerWidth(nextWidth);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <aside
      className="sb-library-drawer"
      onMouseDown={(e) => e.stopPropagation()}
      style={{ width: drawerWidth }}
    >
      <div
        aria-hidden="true"
        className="sb-drawer-resize-w"
        onMouseDown={handleStartResizeWidth}
      />
      <div className="sb-drawer-header">
        <div className="sb-drawer-title">
          <strong>{translate(locale, 'toggleLibraryDrawer')}</strong>
          {items.length > 0 && <span className="sb-drawer-count">{items.length}</span>}
        </div>
        <button
          aria-label={translate(locale, 'collapseLabel')}
          className="sb-icon-btn sb-icon-btn--sm sb-icon-btn--ghost"
          data-hover-tip={translate(locale, 'collapseLabel')}
          onClick={onClose}
          type="button"
        >
          <SbIcon name="panel-right-close" size={14} />
        </button>
      </div>
      <div className="sb-drawer-search">
        <span className="sb-drawer-search-icon" aria-hidden="true">
          <SbIcon name="search" size={13} />
        </span>
        <input
          onChange={(e) => setQuery(e.target.value)}
          placeholder={translate(locale, 'librarySearchPlaceholder')}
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
      <div className="sb-drawer-filters">
        <div className={`sb-drawer-filter-pill${folderId ? ' is-active' : ''}`}>
          <select
            aria-label={translate(locale, 'folderFilterAll')}
            onChange={(e) => setFolderId(e.target.value)}
            value={folderId}
          >
            <option value="">{translate(locale, 'folderFilterAll')}</option>
            {folders.map((folder) => (
              <option key={folder.folderId} value={folder.folderId}>
                {folder.relativePath || folder.name}
              </option>
            ))}
          </select>
        </div>
        <div className={`sb-drawer-filter-pill${collectionId ? ' is-active' : ''}`}>
          <select
            aria-label={translate(locale, 'collectionFilterAll')}
            onChange={(e) => setCollectionId(e.target.value)}
            value={collectionId}
          >
            <option value="">{translate(locale, 'collectionFilterAll')}</option>
            {collections.map((col) => (
              <option key={col.collectionId} value={col.collectionId}>
                {col.name}
              </option>
            ))}
          </select>
        </div>
        <div className={`sb-drawer-filter-pill${tagName ? ' is-active' : ''}`}>
          <select
            aria-label={translate(locale, 'tagFilterAll')}
            onChange={(e) => setTagName(e.target.value)}
            value={tagName}
          >
            <option value="">{translate(locale, 'tagFilterAll')}</option>
            {tags.map((tag) => (
              <option key={tag.tagId} value={tag.name}>
                {tag.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="sb-drawer-grid">
        {loading && items.length === 0 ? (
          <div className="sb-drawer-empty">…</div>
        ) : items.length === 0 ? (
          <div className="sb-drawer-empty">{translate(locale, 'libraryEmpty')}</div>
        ) : (
          items.map((asset) => (
            <button
              className="sb-drawer-card"
              key={asset.assetId}
              onClick={() => {
                if (suppressNextClickRef.current) {
                  suppressNextClickRef.current = false;
                  return;
                }
                onInsertAsset(asset);
              }}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                suppressNextClickRef.current = false;
                onPointerDragAsset?.(asset, e, () => {
                  suppressNextClickRef.current = true;
                });
              }}
              data-hover-tip={`${asset.displayName} — ${translate(locale, 'addToBoard')}`}
              type="button"
            >
              <div className="sb-drawer-card-thumb">
                <LibraryThumb asset={asset} />
                <span className="sb-drawer-card-add" aria-hidden="true">
                  <SbIcon name="plus" size={12} />
                </span>
              </div>
              <span className="sb-drawer-card-name">{asset.displayName}</span>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
