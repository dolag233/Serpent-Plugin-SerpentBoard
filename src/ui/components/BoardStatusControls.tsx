import type { CSSProperties } from 'react';

import './board-ux-controls.css';

import { SbIcon } from './Icons';

export interface BoardStatusControlsProps {
  itemCount: number;
  dynamicMediaCount: number;
  dynamicMediaPaused: boolean;
  countLabel: (count: number) => string;
  pauseAllLabel: string;
  resumeAllLabel: string;
  onToggleDynamicMedia: () => void;
  showCount?: boolean;
  showPlayback?: boolean;
}

const hitAreaStyle: CSSProperties = {
  minWidth: 28,
  minHeight: 28,
};

/** Small, caller-localized top-bar status surface for board count and playback. */
export function BoardStatusControls({
  itemCount,
  dynamicMediaCount,
  dynamicMediaPaused,
  countLabel,
  pauseAllLabel,
  resumeAllLabel,
  onToggleDynamicMedia,
  showCount = true,
  showPlayback = true,
}: BoardStatusControlsProps) {
  const safeCount = Number.isFinite(itemCount) ? Math.max(0, Math.trunc(itemCount)) : 0;
  const safeDynamicCount = Number.isFinite(dynamicMediaCount)
    ? Math.max(0, Math.trunc(dynamicMediaCount))
    : 0;
  const playbackLabel = dynamicMediaPaused ? resumeAllLabel : pauseAllLabel;

  return (
    <div className="sb-board-status-controls">
      {showCount && (
        <span aria-live="polite" className="sb-board-status-count">
          {countLabel(safeCount)}
        </span>
      )}
      {showPlayback && (
        <button
          aria-label={playbackLabel}
          className="sb-icon-btn sb-board-status-playback"
          data-hover-tip={playbackLabel}
          disabled={safeDynamicCount === 0}
          onClick={onToggleDynamicMedia}
          style={hitAreaStyle}
          type="button"
        >
          <SbIcon name={dynamicMediaPaused ? 'play' : 'pause'} size={14} />
        </button>
      )}
    </div>
  );
}
