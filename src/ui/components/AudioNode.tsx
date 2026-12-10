import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';

import type { Locale } from '../i18n';
import { translate } from '../i18n';
import { shouldPrioritizeItemDragFromHandle } from '../canvas/hit-testing';
import type { AssetSummary, AudioBoardItem } from '../types';
import { SbIcon } from './Icons';

interface AudioNodeProps {
  item: AudioBoardItem;
  src: string;
  selected: boolean;
  linkedAsset?: AssetSummary;
  locale: Locale;
  onPointerDownNode: (e: ReactMouseEvent, item: AudioBoardItem) => void;
  onDoubleClickNode: (item: AudioBoardItem) => void;
  onUpdateItem: (id: string, patch: Partial<AudioBoardItem>, commit?: boolean) => void;
  onStartResize: (e: ReactMouseEvent, item: AudioBoardItem, handle: string) => void;
}

const WAVE_BAR_COUNT = 56;
const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2] as const;
const decodedPeaksCache = new Map<string, number[]>();

function fallbackWavePeaks(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < WAVE_BAR_COUNT; i += 1) {
    h ^= i + 0x9e3779b9;
    h = Math.imul(h, 0x85ebca6b);
    const val = ((h >>> 0) % 72) / 100 + 0.22;
    bars.push(val);
  }
  return bars;
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export const AudioNode = memo(function AudioNode({
  item,
  src,
  selected,
  linkedAsset,
  locale,
  onPointerDownNode,
  onDoubleClickNode,
  onUpdateItem,
  onStartResize,
}: AudioNodeProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    typeof item.durationMs === 'number' && item.durationMs > 0 ? item.durationMs / 1000 : 0,
  );
  const [peaks, setPeaks] = useState<number[]>(() =>
    (src ? decodedPeaksCache.get(src) : undefined) ?? fallbackWavePeaks(item.id),
  );

  const isEmbedded = item.source.kind === 'embedded';
  const isMissing = item.source.kind === 'asset'
    && (!linkedAsset || Boolean(linkedAsset.deletedAt) || linkedAsset.availability === 'missing');
  const fileName = useMemo(() => {
    if (item.source.kind === 'embedded') return item.source.fileName;
    return linkedAsset?.displayName ?? item.source.assetId;
  }, [item.source, linkedAsset?.displayName]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = item.playbackRate || 1;
    audio.muted = Boolean(item.muted);
    audio.loop = Boolean(item.loop);
  }, [item.playbackRate, item.muted, item.loop]);

  useEffect(() => {
    if (!src) return;
    const cached = decodedPeaksCache.get(src);
    if (cached) {
      setPeaks(cached);
      return;
    }

    let cancelled = false;
    let audioCtx: AudioContext | null = null;
    const abortController = new AbortController();

    void fetch(src, { signal: abortController.signal })
      .then((res) => {
        if (!res.ok) throw new Error('Audio fetch failed');
        return res.arrayBuffer();
      })
      .then(async (buf) => {
        if (cancelled) return;
        const AudioCtx = window.AudioContext
          || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        audioCtx = new AudioCtx();
        const decoded = await audioCtx.decodeAudioData(buf.slice(0));
        if (cancelled || decoded.length === 0) return;

        const channelData = decoded.getChannelData(0);
        const blockSize = Math.max(1, Math.floor(channelData.length / WAVE_BAR_COUNT));
        const rawPeaks: number[] = [];
        let maxPeak = 0.001;
        for (let i = 0; i < WAVE_BAR_COUNT; i += 1) {
          const start = i * blockSize;
          const end = Math.min(channelData.length, start + blockSize);
          let peak = 0;
          const step = Math.max(1, Math.floor((end - start) / 64));
          for (let j = start; j < end; j += step) {
            const amp = Math.abs(channelData[j] ?? 0);
            if (amp > peak) peak = amp;
          }
          if (peak > maxPeak) maxPeak = peak;
          rawPeaks.push(peak);
        }
        const normalized = rawPeaks.map((v) => Math.max(0.14, Math.min(1, v / maxPeak)));
        decodedPeaksCache.set(src, normalized);
        if (!cancelled) {
          setPeaks(normalized);
          if (!item.durationMs && Number.isFinite(decoded.duration) && decoded.duration > 0) {
            onUpdateItem(item.id, { durationMs: Math.round(decoded.duration * 1000) }, false);
          }
        }
      })
      .catch(() => {
        // Keep fallback waveform bars cleanly when offline/unsupported.
      })
      .finally(() => {
        if (audioCtx && audioCtx.state !== 'closed') {
          void audioCtx.close().catch(() => undefined);
        }
      });

    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [item.durationMs, item.id, onUpdateItem, src]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !src) return;
    if (audio.paused) {
      audio.playbackRate = item.playbackRate || 1;
      void audio.play().catch(() => {
        setPlaying(false);
      });
    } else {
      audio.pause();
    }
  };

  const seekFromClientX = (clientX: number) => {
    const el = waveRef.current;
    const audio = audioRef.current;
    if (!el || !audio) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    if (total > 0) {
      const nextTime = ratio * total;
      audio.currentTime = nextTime;
      setCurrentTime(nextTime);
    }
  };

  const handleWavePointerDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    seekFromClientX(e.clientX);
    const onMove = (ev: MouseEvent) => seekFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const safeX = Number.isFinite(item.x) ? item.x : 0;
  const safeY = Number.isFinite(item.y) ? item.y : 0;
  const safeW = Number.isFinite(item.w) ? Math.max(200, item.w) : 360;
  const safeH = Number.isFinite(item.h) ? Math.max(56, item.h) : 78;

  return (
    <div
      className={`sb-node sb-audio-node${selected ? ' is-selected' : ''}${item.locked ? ' is-locked' : ''}`}
      data-node-id={item.id}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClickNode(item);
      }}
      onMouseDown={(e) => onPointerDownNode(e, item)}
      style={{
        left: safeX,
        top: safeY,
        width: safeW,
        height: safeH,
        zIndex: item.zIndex,
        opacity: item.opacity,
        transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
      }}
    >
      <audio
        crossOrigin="anonymous"
        loop={item.loop}
        muted={item.muted}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          const a = e.currentTarget;
          a.playbackRate = item.playbackRate || 1;
          if (Number.isFinite(a.duration) && a.duration > 0) {
            setDuration(a.duration);
            if (!item.durationMs) {
              onUpdateItem(item.id, { durationMs: Math.round(a.duration * 1000) }, false);
            }
          }
        }}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        preload="metadata"
        ref={audioRef}
        src={src || undefined}
      />

      <button
        aria-label={translate(locale, playing ? 'pauseMedia' : 'playMedia')}
        className={`sb-audio-play-btn${playing ? ' is-playing' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          togglePlay();
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        type="button"
      >
        <SbIcon name={playing ? 'pause' : 'play'} size={14} />
      </button>

      <div className="sb-audio-body">
        <div className="sb-audio-meta-row">
          <span className="sb-audio-title" title={fileName}>
            {fileName}
          </span>
          <span className="sb-audio-time">
            {formatAudioTime(currentTime)} / {formatAudioTime(duration)}
          </span>
          <div className="sb-audio-actions" onMouseDown={(e) => e.stopPropagation()}>
            <button
              aria-label={translate(locale, 'playbackSpeed')}
              className="sb-audio-mini-btn"
              onClick={() => {
                const idx = PLAYBACK_RATES.indexOf((item.playbackRate as 0.5 | 1 | 1.25 | 1.5 | 2) ?? 1);
                const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length] ?? 1;
                onUpdateItem(item.id, { playbackRate: nextRate }, true);
              }}
              title={translate(locale, 'playbackSpeed')}
              type="button"
            >
              {item.playbackRate || 1}x
            </button>
            <button
              aria-label={translate(locale, 'muteToggle')}
              className={`sb-audio-mini-btn${item.muted ? '' : ' is-active'}`}
              onClick={() => onUpdateItem(item.id, { muted: !item.muted }, true)}
              title={translate(locale, 'muteToggle')}
              type="button"
            >
              <SbIcon name={item.muted ? 'volume-mute' : 'volume'} size={12} />
            </button>
            <button
              aria-label={translate(locale, 'loopToggle')}
              className={`sb-audio-mini-btn${item.loop ? ' is-active' : ''}`}
              onClick={() => onUpdateItem(item.id, { loop: !item.loop }, true)}
              title={translate(locale, 'loopToggle')}
              type="button"
            >
              <SbIcon name="repeat" size={12} />
            </button>
          </div>
        </div>

        <div
          className="sb-audio-wave"
          onDoubleClick={(e) => e.stopPropagation()}
          onMouseDown={handleWavePointerDown}
          ref={waveRef}
        >
          {peaks.map((amp, idx) => {
            const barPos = (idx + 0.5) / peaks.length;
            const active = barPos <= progress;
            return (
              <span
                className={`sb-audio-bar${active ? ' is-played' : ''}`}
                key={idx}
                style={{ height: `${Math.round(amp * 100)}%` }}
              />
            );
          })}
        </div>
      </div>

      {isEmbedded && (
        <div
          className="sb-embedded-chip"
          aria-label={translate(locale, 'embeddedBadge')}
          title={translate(locale, 'embeddedBadge')}
        >
          <span className="sb-embedded-label">{translate(locale, 'embeddedBadge')}</span>
        </div>
      )}

      {isMissing && (
        <div className="sb-missing-badge" title={translate(locale, 'missingBadge')}>
          ! {translate(locale, 'missingBadge')}
        </div>
      )}

      {selected && !item.locked && (
        <>
          {(['nw', 'ne', 'sw', 'se', 'w', 'e'] as const).map((handle) => (
            <div
              className={`sb-resize-handle is-${handle}`}
              key={handle}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                if (shouldPrioritizeItemDragFromHandle(e.currentTarget, e.clientX, e.clientY)) return;
                e.preventDefault();
                e.stopPropagation();
                onStartResize(e, item, handle);
              }}
            />
          ))}
        </>
      )}
    </div>
  );
});
