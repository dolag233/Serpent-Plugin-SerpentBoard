import { useEffect, useState } from 'react';

import type { Locale } from '../i18n';
import { translate } from '../i18n';
import type { FolderSummary, FrameBoardItem } from '../types';

export interface ExportOptions {
  scope: 'all' | 'selection' | 'frame';
  frameId?: string;
  format: 'png' | 'jpeg' | 'svg';
  scale: 1 | 2;
  destination: 'download' | 'library';
  targetFolderId?: string | null;
}

interface ExportModalProps {
  open: boolean;
  locale: Locale;
  hasSelection: boolean;
  frames: readonly FrameBoardItem[];
  folders: readonly FolderSummary[];
  defaultFolderId: string | null;
  onClose: () => void;
  onExport: (options: ExportOptions) => Promise<void>;
}

export function ExportModal({
  open,
  locale,
  hasSelection,
  frames,
  folders,
  defaultFolderId,
  onClose,
  onExport,
}: ExportModalProps) {
  const [scope, setScope] = useState<'all' | 'selection' | 'frame'>('all');
  const [frameId, setFrameId] = useState(frames[0]?.id ?? '');
  const [format, setFormat] = useState<'png' | 'jpeg' | 'svg'>('png');
  const [scale, setScale] = useState<1 | 2>(2);
  const [targetFolderId, setTargetFolderId] = useState<string>(defaultFolderId ?? '');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setScope((cur) => {
      if (cur === 'selection' && !hasSelection) return 'all';
      if (cur === 'frame' && frames.length === 0) return 'all';
      return cur;
    });
    setFrameId((cur) => (cur && frames.some((f) => f.id === cur) ? cur : (frames[0]?.id ?? '')));
    setTargetFolderId(defaultFolderId ?? '');
    setErrorMsg(null);
  }, [open, hasSelection, frames, defaultFolderId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, busy, onClose]);

  if (!open) return null;

  const run = async (destination: 'download' | 'library') => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await onExport({
        scope,
        ...(scope === 'frame' ? { frameId: frameId || frames[0]?.id } : {}),
        format,
        scale,
        destination,
        targetFolderId: targetFolderId || null,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sb-modal-backdrop" onClick={onClose}>
      <div className="sb-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{translate(locale, 'exportModalTitle')}</h3>

        <label className="sb-field">
          <span>{translate(locale, 'exportScope')}</span>
          <select
            onChange={(e) => setScope(e.target.value as 'all' | 'selection' | 'frame')}
            value={scope}
          >
            <option value="all">{translate(locale, 'exportScopeAll')}</option>
            {hasSelection && <option value="selection">{translate(locale, 'exportScopeSelection')}</option>}
            {frames.length > 0 && <option value="frame">{translate(locale, 'exportScopeFrame')}</option>}
          </select>
        </label>

        {scope === 'frame' && frames.length > 0 && (
          <label className="sb-field">
            <span>Frame</span>
            <select onChange={(e) => setFrameId(e.target.value)} value={frameId || frames[0]?.id}>
              {frames.map((f) => (
                <option key={f.id} value={f.id}>{f.title}</option>
              ))}
            </select>
          </label>
        )}

        <label className="sb-field">
          <span>{translate(locale, 'exportFormat')}</span>
          <select onChange={(e) => setFormat(e.target.value as 'png' | 'jpeg' | 'svg')} value={format}>
            <option value="png">PNG</option>
            <option value="jpeg">JPEG</option>
            <option value="svg">SVG</option>
          </select>
        </label>

        {format !== 'svg' && (
          <label className="sb-field">
            <span>{translate(locale, 'exportScale')}</span>
            <select onChange={(e) => setScale(Number(e.target.value) as 1 | 2)} value={scale}>
              <option value={1}>1x</option>
              <option value={2}>2x</option>
            </select>
          </label>
        )}

        <label className="sb-field">
          <span>{translate(locale, 'saveFolderLabel')}</span>
          <select onChange={(e) => setTargetFolderId(e.target.value)} value={targetFolderId}>
            <option value="">{translate(locale, 'rootFolder')}</option>
            {folders.map((folder) => (
              <option key={folder.folderId} value={folder.folderId}>
                {folder.relativePath || folder.name}
              </option>
            ))}
          </select>
        </label>

        {errorMsg && (
          <p className="sb-modal-error" role="alert">
            {errorMsg}
          </p>
        )}

        <div className="sb-modal-actions">
          <button className="sb-mini-btn" onClick={onClose} type="button">
            {translate(locale, 'cancel')}
          </button>
          <button
            className="sb-mini-btn"
            disabled={busy}
            onClick={() => void run('download')}
            type="button"
          >
            {translate(locale, 'exportDownload')}
          </button>
          <button
            className="sb-primary-btn"
            disabled={busy}
            onClick={() => void run('library')}
            type="button"
          >
            {translate(locale, 'exportToSerpent')}
          </button>
        </div>
      </div>
    </div>
  );
}
