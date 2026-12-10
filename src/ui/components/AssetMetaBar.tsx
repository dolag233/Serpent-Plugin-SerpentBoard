import { useEffect, useState } from 'react';

import { hostBridge } from '../bridge';
import { extractDominantColorsFromImage } from '../canvas/color';
import type { Locale } from '../i18n';
import { translate } from '../i18n';
import type {
  AssetSummary,
  AudioBoardItem,
  FolderSummary,
  ImageBoardItem,
  VideoBoardItem,
} from '../types';
import { SbIcon } from './Icons';

interface AssetMetaBarProps {
  asset?: AssetSummary | null;
  mediaItem?: ImageBoardItem | VideoBoardItem | AudioBoardItem | null;
  embeddedItem?: ImageBoardItem | VideoBoardItem | AudioBoardItem | null;
  imageEl?: HTMLImageElement | null;
  folders?: readonly FolderSummary[];
  defaultFolderId?: string | null;
  importingEmbedded?: boolean;
  onSaveEmbeddedToLibrary?: (
    item: ImageBoardItem | VideoBoardItem | AudioBoardItem,
    targetFolderId: string | null,
  ) => void;
  onToggleAutoPlay?: (itemId: string, autoPlay: boolean) => void;
  locale: Locale;
  onCopyColor?: (hex: string) => void;
  onUpdated?: () => void;
}

interface AssetMetaData {
  assetId: string;
  rating: number;
  tags: Array<{ tagId: string; name: string }>;
  palette?: string[];
  description?: string | null;
  author?: string | null;
  sourceUrl?: string | null;
}

export function AssetMetaBar({
  asset,
  mediaItem,
  embeddedItem,
  imageEl,
  folders = [],
  defaultFolderId,
  importingEmbedded = false,
  onSaveEmbeddedToLibrary,
  onToggleAutoPlay,
  locale,
  onCopyColor,
  onUpdated,
}: AssetMetaBarProps) {
  const [meta, setMeta] = useState<AssetMetaData | null>(null);
  const [fallbackColors, setFallbackColors] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(defaultFolderId ?? '');

  useEffect(() => {
    setSelectedFolderId(defaultFolderId ?? '');
  }, [defaultFolderId, embeddedItem?.id]);

  useEffect(() => {
    if (!asset) {
      setMeta(null);
      return;
    }
    let cancelled = false;
    void hostBridge
      .invokeCommand<{ metadata: AssetMetaData }>('board.get-asset-meta', { assetId: asset.assetId })
      .then((res) => {
        if (!cancelled) setMeta(res.metadata);
      })
      .catch(() => {
        if (!cancelled) setMeta(null);
      });
    return () => {
      cancelled = true;
    };
  }, [asset]);

  useEffect(() => {
    if (!imageEl || (meta?.palette && meta.palette.length > 0)) {
      setFallbackColors([]);
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        setFallbackColors(extractDominantColorsFromImage(imageEl, 5));
      } catch {
        setFallbackColors([]);
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [imageEl, meta?.palette, asset?.assetId, embeddedItem?.id]);

  const setRating = async (rating: number) => {
    if (!asset) return;
    const next = meta?.rating === rating ? 0 : rating;
    try {
      const res = await hostBridge.invokeCommand<{ metadata: AssetMetaData }>('board.update-asset-meta', {
        assetId: asset.assetId,
        rating: next,
      });
      setMeta(res.metadata);
      onUpdated?.();
    } catch {
      // Preserve current metadata state on failure
    }
  };

  const addTag = async () => {
    if (!asset) return;
    const name = newTag.trim();
    if (!name) return;
    try {
      const res = await hostBridge.invokeCommand<{ metadata: AssetMetaData }>('board.update-asset-meta', {
        assetId: asset.assetId,
        addTagName: name,
      });
      setNewTag('');
      setMeta(res.metadata);
      onUpdated?.();
    } catch {
      // Preserve draft tag input on failure
    }
  };

  const removeTag = async (tagId: string) => {
    if (!asset) return;
    try {
      const res = await hostBridge.invokeCommand<{ metadata: AssetMetaData }>('board.update-asset-meta', {
        assetId: asset.assetId,
        removeTagId: tagId,
      });
      setMeta(res.metadata);
      onUpdated?.();
    } catch {
      // Preserve current metadata state on failure
    }
  };

  if (collapsed) {
    return (
      <button
        aria-label={translate(locale, 'metaPanelTitle')}
        className="sb-icon-btn sb-meta-collapsed-btn"
        data-hover-tip={translate(locale, 'metaPanelTitle')}
        onClick={() => setCollapsed(false)}
        onMouseDown={(e) => e.stopPropagation()}
        type="button"
      >
        <SbIcon name="info" size={15} />
      </button>
    );
  }

  const palette = meta?.palette && meta.palette.length > 0
    ? meta.palette
    : fallbackColors;

  const targetPlayable = mediaItem ?? embeddedItem ?? null;
  const isPlayableGif = Boolean(
    targetPlayable
      && targetPlayable.kind === 'image'
      && (targetPlayable.source.kind === 'embedded'
        ? (targetPlayable.source.mimeType === 'image/gif' || targetPlayable.source.fileName.toLowerCase().endsWith('.gif'))
        : Boolean((asset?.displayName || asset?.relativeFilePath || '').toLowerCase().endsWith('.gif'))),
  );
  const supportsAutoPlay = Boolean(
    targetPlayable && (targetPlayable.kind === 'video' || isPlayableGif),
  );
  const autoPlayChecked = targetPlayable?.kind === 'video'
    ? targetPlayable.autoPlay === true
    : targetPlayable?.kind === 'image'
      ? targetPlayable.autoPlay !== false
      : false;

  const renderAutoPlayRow = () =>
    supportsAutoPlay && targetPlayable && onToggleAutoPlay ? (
      <label className="sb-meta-row sb-meta-autoplay-row">
        <span className="sb-meta-label">{translate(locale, 'autoPlay')}</span>
        <input
          checked={autoPlayChecked}
          className="sb-meta-checkbox"
          onChange={(e) => onToggleAutoPlay(targetPlayable.id, e.target.checked)}
          type="checkbox"
        />
      </label>
    ) : null;

  if (!asset && embeddedItem && embeddedItem.source.kind === 'embedded') {
    return (
      <div className="sb-meta-bar" onMouseDown={(e) => e.stopPropagation()}>
        <div className="sb-meta-header">
          <span className="sb-meta-title" title={embeddedItem.source.fileName}>
            {embeddedItem.source.fileName}
          </span>
          <div className="sb-meta-header-right">
            <span className="sb-meta-embedded-pill">{translate(locale, 'embeddedBadge')}</span>
            {'naturalWidth' in embeddedItem
              && embeddedItem.naturalWidth
              && embeddedItem.naturalHeight && (
                <span className="sb-meta-dim">
                  {embeddedItem.naturalWidth}×{embeddedItem.naturalHeight}
                </span>
            )}
            <button
              aria-label={translate(locale, 'collapseLabel')}
              className="sb-icon-btn sb-icon-btn--sm"
              data-hover-tip={translate(locale, 'collapseLabel')}
              onClick={() => setCollapsed(true)}
              type="button"
            >
              <SbIcon name="minus" size={12} />
            </button>
          </div>
        </div>

        {palette.length > 0 && (
          <div className="sb-meta-palette" data-hover-tip={translate(locale, 'dominantColorsLabel')}>
            {palette.slice(0, 7).map((hex, idx) => (
              <button
                aria-label={hex}
                className="sb-meta-palette-seg"
                data-hover-tip={hex}
                key={`${hex}-${idx}`}
                onClick={() => onCopyColor?.(hex)}
                style={{ backgroundColor: hex }}
                type="button"
              />
            ))}
          </div>
        )}

        {renderAutoPlayRow()}

        <div className="sb-meta-embed-save">
          <select
            aria-label={translate(locale, 'saveFolderLabel')}
            className="sb-meta-folder-select"
            disabled={importingEmbedded}
            onChange={(e) => setSelectedFolderId(e.target.value)}
            value={selectedFolderId}
          >
            <option value="">{translate(locale, 'rootFolder')}</option>
            {folders.map((folder) => (
              <option key={folder.folderId} value={folder.folderId}>
                {folder.relativePath || folder.name}
              </option>
            ))}
          </select>
          <button
            className="sb-primary-btn sb-meta-save-btn"
            disabled={importingEmbedded}
            onClick={() => onSaveEmbeddedToLibrary?.(embeddedItem, selectedFolderId || null)}
            type="button"
          >
            {importingEmbedded ? translate(locale, 'savingToLibrary') : translate(locale, 'saveToLibrary')}
          </button>
        </div>
      </div>
    );
  }

  if (!asset) return null;

  return (
    <div className="sb-meta-bar" onMouseDown={(e) => e.stopPropagation()}>
      <div className="sb-meta-header">
        <span className="sb-meta-title" title={asset.relativeFilePath}>
          {asset.displayName}
        </span>
        <div className="sb-meta-header-right">
          {asset.width && asset.height && (
            <span className="sb-meta-dim">{asset.width}×{asset.height}</span>
          )}
          <button
            aria-label={translate(locale, 'collapseLabel')}
            className="sb-icon-btn sb-icon-btn--sm"
            data-hover-tip={translate(locale, 'collapseLabel')}
            onClick={() => setCollapsed(true)}
            type="button"
          >
            <SbIcon name="minus" size={12} />
          </button>
        </div>
      </div>

      {palette.length > 0 && (
        <div className="sb-meta-palette" data-hover-tip={translate(locale, 'dominantColorsLabel')}>
          {palette.slice(0, 7).map((hex, idx) => (
            <button
              aria-label={hex}
              className="sb-meta-palette-seg"
              data-hover-tip={hex}
              key={`${hex}-${idx}`}
              onClick={() => onCopyColor?.(hex)}
              style={{ backgroundColor: hex }}
              type="button"
            />
          ))}
        </div>
      )}

      {meta?.description && (
        <div className="sb-meta-note" title={meta.description}>{meta.description}</div>
      )}

      {(meta?.author || meta?.sourceUrl) && (
        <div className="sb-meta-subrow">
          {meta.author && <span>{meta.author}</span>}
          {meta.sourceUrl && (
            <span className="sb-meta-url" title={meta.sourceUrl}>{meta.sourceUrl}</span>
          )}
        </div>
      )}

      <div className="sb-meta-row">
        <span className="sb-meta-label">{translate(locale, 'ratingLabel')}</span>
        <div className="sb-stars">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              aria-label={`${translate(locale, 'ratingLabel')} ${star}/5`}
              className={`sb-star-btn${(meta?.rating ?? asset.rating) >= star ? ' is-filled' : ''}`}
              data-hover-tip={`${translate(locale, 'ratingLabel')} ${star}/5`}
              key={star}
              onClick={() => void setRating(star)}
              type="button"
            >
              ★
            </button>
          ))}
        </div>
      </div>

      <div className="sb-meta-row sb-meta-tags-row">
        <div className="sb-tag-chips">
          {(meta?.tags ?? []).map((tag) => (
            <span className="sb-tag-chip" key={tag.tagId}>
              <span>{tag.name}</span>
              <button
                aria-label={translate(locale, 'deleteLabel')}
                data-hover-tip={translate(locale, 'deleteLabel')}
                onClick={() => void removeTag(tag.tagId)}
                type="button"
              >
                <SbIcon name="close" size={11} />
              </button>
            </span>
          ))}
        </div>
        <input
          className="sb-tag-input"
          onChange={(e) => setNewTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void addTag();
            }
          }}
          placeholder={translate(locale, 'addTagPlaceholder')}
          value={newTag}
        />
      </div>

      {renderAutoPlayRow()}

      <div className="sb-meta-actions">
        <button
          className="sb-mini-btn"
          onClick={() => void hostBridge.invokeCommand('board.reveal-asset', { assetId: asset.assetId, openViewer: false })}
          type="button"
        >
          {translate(locale, 'revealInLibrary')}
        </button>
        <button
          className="sb-mini-btn"
          onClick={() => void hostBridge.invokeCommand('board.reveal-asset', { assetId: asset.assetId, openViewer: true })}
          type="button"
        >
          {translate(locale, 'openInViewer')}
        </button>
      </div>
    </div>
  );
}
