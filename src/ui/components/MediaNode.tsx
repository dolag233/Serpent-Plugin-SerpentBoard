import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';

import { hostBridge } from '../bridge';
import type { Locale } from '../i18n';
import { translate } from '../i18n';
import { shouldPrioritizeItemDragFromHandle } from '../canvas/hit-testing';
import {
  BOARD_MID_MIP_MAX_EDGE,
  boardLargeImageCache,
  computeCardViewportSlice,
  computeCoverCropMapping,
  sourcePointToCardLocal,
  rasterToCardTransform,
  drawSliceFromTilePyramid,
  isSliceStillCoveringViewport,
  type BoardViewportBus,
  type BoardViewportSnapshot,
  type CardViewportSlice,
  type LargeImageDetailPyramid,
} from '../canvas/large-image-cache';
import type { AssetSummary, ImageBoardItem, VideoBoardItem } from '../types';
import { SbIcon } from './Icons';

function formatMediaTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

const FULL_IMAGE = { x: 0, y: 0, w: 1, h: 1 } as const;

const PLAYBACK_RATES = [0.5, 1, 1.5, 2] as const;

interface MediaNodeProps {
  item: ImageBoardItem | VideoBoardItem;
  src: string;
  selected: boolean;
  isCropping: boolean;
  linkedAsset?: AssetSummary;
  locale: Locale;
  viewportBus: BoardViewportBus;
  onPointerDownNode: (e: ReactMouseEvent, item: ImageBoardItem | VideoBoardItem) => void;
  onDoubleClickNode: (item: ImageBoardItem | VideoBoardItem) => void;
  onUpdateItem: (id: string, patch: Partial<ImageBoardItem> | Partial<VideoBoardItem>, commit?: boolean) => void;
  onExtractVideoFrame: (item: VideoBoardItem, videoEl: HTMLVideoElement) => void;
  onStartResize: (e: ReactMouseEvent, item: ImageBoardItem | VideoBoardItem, handle: string) => void;
  registerImageEl: (id: string, el: HTMLImageElement | null) => void;
  registerVideoEl: (id: string, el: HTMLVideoElement | null) => void;
  forcePaused?: boolean;
  resumeAfterGlobalPause?: boolean;
  onGlobalResumeConsumed?: (id: string) => void;
}

export const MediaNode = memo(function MediaNode({
  item,
  src,
  selected,
  isCropping,
  linkedAsset,
  locale,
  viewportBus,
  onPointerDownNode,
  onDoubleClickNode,
  onUpdateItem,
  onExtractVideoFrame,
  onStartResize,
  registerImageEl,
  registerVideoEl,
  forcePaused = false,
  resumeAfterGlobalPause = false,
  onGlobalResumeConsumed,
}: MediaNodeProps) {
  const nodeRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const detailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const resumedAfterGlobalPauseRef = useRef(false);
  const retainedCacheKeyRef = useRef<string | null>(null);
  const activeFullSourceRef = useRef<{ cacheKey: string; url: string } | null>(null);
  const renderedSliceRef = useRef<CardViewportSlice | null>(null);
  const settleTimerRef = useRef<number | null>(null);

  const [hovered, setHovered] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [displayedSrc, setDisplayedSrc] = useState<string>('');
  const [isLargeSource, setIsLargeSource] = useState(false);
  const [activeSourceReadyNonce, setActiveSourceReadyNonce] = useState(0);
  const [staticGifSrc, setStaticGifSrc] = useState<string>('');
  const [fallbackMode, setFallbackMode] = useState(false);
  const [currentTime, setCurrentTime] = useState(item.kind === 'video' ? item.posterTime : 0);
  const [duration, setDuration] = useState(
    item.kind === 'video' && typeof item.durationMs === 'number' && item.durationMs > 0
      ? item.durationMs / 1000
      : 0,
  );

  const assetKey = item.source.kind === 'asset' ? `asset:${item.source.assetId}` : `emb:${item.source.attachmentId}`;
  const displayedSrcRef = useRef(displayedSrc);
  displayedSrcRef.current = displayedSrc;

  const isEmbedded = item.source.kind === 'embedded';
  const isMissing = item.source.kind === 'asset'
    && (!linkedAsset || Boolean(linkedAsset.deletedAt) || linkedAsset.availability === 'missing');
  const isNonVisualFile = Boolean(
    linkedAsset && linkedAsset.mediaType !== 'image' && linkedAsset.mediaType !== 'video' && linkedAsset.mediaType !== 'audio',
  );
  const isGif = item.kind === 'image' && (
    item.source.kind === 'embedded'
      ? (item.source.mimeType === 'image/gif' || item.source.fileName.toLowerCase().endsWith('.gif'))
      : Boolean(
          (linkedAsset?.displayName || linkedAsset?.relativeFilePath || '')
            .toLowerCase()
            .endsWith('.gif'),
        )
  );
  const gifAutoPlay = item.kind === 'image' ? item.autoPlay !== false && !forcePaused : false;

  const fileLabel = useMemo(() => {
    const name = item.source.kind === 'embedded'
      ? item.source.fileName
      : (linkedAsset?.displayName ?? item.source.assetId);
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.slice(dot + 1).toUpperCase() : '';
    return { name, ext };
  }, [item.source, linkedAsset?.displayName]);

  const isSvg = useMemo(() => {
    if (/\.svg$/iu.test(fileLabel.name.trim())) return true;
    const cleanSrc = src.split(/[?#]/u, 1)[0] ?? '';
    return /\.svg$/iu.test(cleanSrc) || /^data:image\/svg\+xml/iu.test(src);
  }, [fileLabel.name, src]);

  const crop = item.kind === 'image' && item.crop ? item.crop : FULL_IMAGE;
  const itemFlipX = item.kind === 'image' ? Boolean(item.flipX) : false;
  const itemFlipY = item.kind === 'image' ? Boolean(item.flipY) : false;
  const safeX = Number.isFinite(item.x) ? item.x : 0;
  const safeY = Number.isFinite(item.y) ? item.y : 0;
  const safeW = Number.isFinite(item.w) ? Math.max(40, item.w) : 300;
  const safeH = Number.isFinite(item.h) ? Math.max(40, item.h) : 200;

  // Thumbnails and intermediate mips have rounded pixel dimensions. Fit the
  // original aspect once, then map every raster level onto the same rectangle.
  const naturalW = linkedAsset?.width || item.naturalWidth;
  const naturalH = linkedAsset?.height || item.naturalHeight;
  const overviewStyle = useMemo(() => {
    if (!naturalW || !naturalH || isSvg || isGif) {
      return {
        width: `${100 / Math.max(0.05, crop.w)}%`,
        height: `${100 / Math.max(0.05, crop.h)}%`,
        left: `${(-crop.x / Math.max(0.05, crop.w)) * 100}%`,
        top: `${(-crop.y / Math.max(0.05, crop.h)) * 100}%`,
        transform: `scale(${itemFlipX ? -1 : 1}, ${itemFlipY ? -1 : 1})`,
      };
    }
    const mapping = computeCoverCropMapping({ cardW: safeW, cardH: safeH, naturalW, naturalH, crop });
    const { lx, ly } = sourcePointToCardLocal(0, 0, mapping, itemFlipX, itemFlipY);
    const w = naturalW * mapping.coverScale;
    const h = naturalH * mapping.coverScale;
    const width = Math.ceil(w);
    const height = Math.ceil(h);
    return {
      width, height, objectFit: 'fill' as const, transformOrigin: '0 0',
      transform: rasterToCardTransform({
        x: lx, y: ly, w: itemFlipX ? -w : w, h: itemFlipY ? -h : h,
      }, width, height),
    };
  }, [crop, isGif, isSvg, itemFlipX, itemFlipY, naturalH, naturalW, safeH, safeW]);

  const releaseRetainedCacheKey = useCallback(() => {
    if (retainedCacheKeyRef.current) {
      boardLargeImageCache.release(retainedCacheKeyRef.current);
      retainedCacheKeyRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      releaseRetainedCacheKey();
    };
  }, [releaseRetainedCacheKey]);

  // Reset painted URL only when the underlying item source changes, not on LOD switches.
  useEffect(() => {
    setDisplayedSrc('');
    setIsLargeSource(false);
    setStaticGifSrc('');
    setFallbackMode(false);
    activeFullSourceRef.current = null;
    renderedSliceRef.current = null;
    resumedAfterGlobalPauseRef.current = false;
  }, [assetKey]);

  // Preload image LOD changes off-screen and convert >2048px images into <=2048px mid-mips
  // so 80+ MP bitmaps never blow past Chromium's cc::GpuImageDecodeCache.
  useEffect(() => {
    if (item.kind !== 'image') return;
    if (!src) {
      if (!displayedSrcRef.current) setFallbackMode(true);
      return;
    }

    let cancelled = false;
    const thumbnailUrl = item.source.kind === 'asset'
      ? hostBridge.buildLibraryMediaUrl('thumbnail', item.source.assetId)
      : '';

    if (isGif || isSvg) {
      if (src === displayedSrcRef.current) return;
      const loadDirect = (url: string, isRetry: boolean) => {
        const loader = new Image();
        loader.crossOrigin = 'anonymous';
        loader.onload = () => {
          if (cancelled) return;
          releaseRetainedCacheKey();
          activeFullSourceRef.current = null;
          setIsLargeSource(false);
          setDisplayedSrc(url);
          setFallbackMode(false);
          if (!item.naturalWidth && loader.naturalWidth > 0) {
            onUpdateItem(item.id, {
              naturalWidth: loader.naturalWidth,
              naturalHeight: loader.naturalHeight,
            }, false);
          }
        };
        loader.onerror = () => {
          if (cancelled) return;
          if (!isRetry && thumbnailUrl && url !== thumbnailUrl) {
            loadDirect(thumbnailUrl, true);
            return;
          }
          if (!displayedSrcRef.current) setFallbackMode(true);
        };
        loader.src = url;
      };
      loadDirect(src, false);
      return () => {
        cancelled = true;
      };
    }

    const cw = Math.max(0.05, crop.w);
    const ch = Math.max(0.05, crop.h);
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const snap = viewportBus.getSnapshot();
    const currentScreenEdge = Math.max(safeW / cw, safeH / ch) * snap.viewport.zoom * dpr;
    const eagerTiles = currentScreenEdge > 1200;

    const loadThroughCache = (url: string, isRetry: boolean) => {
      const cacheKey = `${assetKey}:${url}`;
      boardLargeImageCache
        .acquireMidMip({
          cacheKey,
          sourceUrl: url,
          isGif: false,
          fileName: fileLabel.name,
          eagerTiles,
        })
        .then((res) => {
          if (cancelled) return;
          if (retainedCacheKeyRef.current !== cacheKey) {
            releaseRetainedCacheKey();
            boardLargeImageCache.retain(cacheKey);
            retainedCacheKeyRef.current = cacheKey;
          }
          activeFullSourceRef.current = { cacheKey, url };
          setIsLargeSource(res.isLarge);
          setDisplayedSrc(res.displayUrl);
          setFallbackMode(false);
          setActiveSourceReadyNonce((n) => n + 1);
          const isFullSourceUrl = !thumbnailUrl || url !== thumbnailUrl;
          if (
            res.naturalWidth > 0 &&
            res.naturalHeight > 0 &&
            (!item.naturalWidth ||
              (isFullSourceUrl &&
                (item.naturalWidth !== res.naturalWidth || item.naturalHeight !== res.naturalHeight)))
          ) {
            onUpdateItem(item.id, {
              naturalWidth: res.naturalWidth,
              naturalHeight: res.naturalHeight,
            }, false);
          }
        })
        .catch(() => {
          if (cancelled) return;
          if (!isRetry && thumbnailUrl && url !== thumbnailUrl) {
            loadThroughCache(thumbnailUrl, true);
            return;
          }
          if (!displayedSrcRef.current) {
            setFallbackMode(true);
          }
        });
    };

    loadThroughCache(src, false);
    return () => {
      cancelled = true;
    };
  }, [
    assetKey,
    crop.h,
    crop.w,
    fileLabel.name,
    isGif,
    isSvg,
    item.id,
    item.kind,
    item.naturalWidth,
    item.source,
    onUpdateItem,
    releaseRetainedCacheKey,
    safeH,
    safeW,
    src,
    viewportBus,
  ]);

  // Capture static frame 0 for embedded GIFs when auto-play is turned off.
  useEffect(() => {
    if (!isGif || !isEmbedded || gifAutoPlay || !displayedSrc) {
      setStaticGifSrc('');
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        setStaticGifSrc(c.toDataURL('image/png'));
      } catch {
        setStaticGifSrc('');
      }
    };
    img.src = displayedSrc;
    return () => {
      cancelled = true;
    };
  }, [displayedSrc, gifAutoPlay, isEmbedded, isGif]);

  // Viewport-clamped detail tile canvas for high-zoom / large-image rendering (up to 6400% zoom).
  // Runs via direct DOM/Canvas updates from `viewportBus` without triggering React re-renders!
  useEffect(() => {
    if (item.kind !== 'image' || isGif || isSvg || fallbackMode || !displayedSrc) {
      return;
    }
    const activeSource = activeFullSourceRef.current;
    if (!activeSource) return;

    let disposed = false;
    const cw = Math.max(0.05, crop.w);
    const ch = Math.max(0.05, crop.h);
    const rotationDeg = item.rotation || 0;
    const flipX = itemFlipX;
    const flipY = itemFlipY;

    const deactivateDetailCanvas = () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      renderedSliceRef.current = null;
      const canvas = detailCanvasRef.current;
      if (canvas && canvas.style.display !== 'none') {
        canvas.style.display = 'none';
        canvas.width = 1;
        canvas.height = 1;
      }
      if (imgRef.current && imgRef.current.style.visibility === 'hidden') {
        imgRef.current.style.visibility = '';
      }
      if (nodeRef.current?.dataset.detailCanvas) {
        delete nodeRef.current.dataset.detailCanvas;
      }
    };

    const paintDetailSlice = (snap: BoardViewportSnapshot, pyramid: LargeImageDetailPyramid) => {
      if (disposed) return;
      const canvas = detailCanvasRef.current;
      if (!canvas) return;
      const slice = computeCardViewportSlice({
        cardX: safeX,
        cardY: safeY,
        cardW: safeW,
        cardH: safeH,
        rotationDeg,
        viewport: snap.viewport,
        stageWidth: snap.stageWidth,
        stageHeight: snap.stageHeight,
      });

      if (!slice) {
        // Card is zoomed-in but currently panned completely outside the padded screen viewport:
        // keep both detail canvas and <img> hidden so Blink allocates zero off-screen tiles.
        renderedSliceRef.current = null;
        canvas.style.display = 'none';
        canvas.width = 1;
        canvas.height = 1;
        if (imgRef.current) {
          imgRef.current.style.visibility = 'hidden';
        }
        return;
      }

      const ok = drawSliceFromTilePyramid({
        canvas,
        pyramid,
        slice,
        cardW: safeW,
        cardH: safeH,
        crop,
        flipX,
        flipY,
        zoom: snap.viewport.zoom,
      });

      if (ok) {
        // Let the canvas keep its integer backing size. Layout would quantize
        // fractional world coordinates before the parent applies up to 64x zoom.
        canvas.style.transform = rasterToCardTransform(slice, canvas.width, canvas.height);
        canvas.style.display = 'block';
        renderedSliceRef.current = slice;
        if (imgRef.current) {
          imgRef.current.style.visibility = 'hidden';
        }
        if (nodeRef.current) {
          nodeRef.current.dataset.detailCanvas = 'active';
        }
      } else {
        deactivateDetailCanvas();
      }
    };

    const evaluateViewport = (snap: BoardViewportSnapshot, forcePaint = false) => {
      if (disposed) return;
      const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      const fullBoxScreenEdge = Math.max(safeW / cw, safeH / ch) * snap.viewport.zoom * dpr;
      if (isLargeSource && fullBoxScreenEdge > 1200 && fullBoxScreenEdge <= BOARD_MID_MIP_MAX_EDGE) {
        // Pre-warm tile pyramid slightly ahead of crossing 2048px so high-zoom transition is instant.
        if (!boardLargeImageCache.getCachedDetailPyramid(activeSource.cacheKey, activeSource.url)) {
          void boardLargeImageCache.acquireDetailPyramid(activeSource.cacheKey, activeSource.url);
        }
      }
      const threshold = isLargeSource ? BOARD_MID_MIP_MAX_EDGE : 2560;
      if (fullBoxScreenEdge <= threshold) {
        deactivateDetailCanvas();
        return;
      }

      const cachedPyramid = boardLargeImageCache.getCachedDetailPyramid(
        activeSource.cacheKey,
        activeSource.url,
      );
      if (!cachedPyramid) {
        void boardLargeImageCache
          .acquireDetailPyramid(activeSource.cacheKey, activeSource.url)
          .then((pyr) => {
            if (!disposed && pyr) {
              evaluateViewport(viewportBus.getSnapshot(), true);
            }
          });
        return;
      }

      const prevSlice = renderedSliceRef.current;
      if (
        !forcePaint &&
        prevSlice &&
        isSliceStillCoveringViewport(prevSlice, snap, {
          cardX: safeX,
          cardY: safeY,
          cardW: safeW,
          cardH: safeH,
          rotationDeg,
        })
      ) {
        const zoomDrift = Math.abs(snap.viewport.zoom - prevSlice.zoom) / Math.max(0.01, prevSlice.zoom);
        if (zoomDrift > 0.02) {
          if (settleTimerRef.current !== null) {
            window.clearTimeout(settleTimerRef.current);
          }
          settleTimerRef.current = window.setTimeout(() => {
            settleTimerRef.current = null;
            if (!disposed) {
              evaluateViewport(viewportBus.getSnapshot(), true);
            }
          }, 80);
        }
        return;
      }

      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      paintDetailSlice(snap, cachedPyramid);
    };

    // Force an immediate slice update when card geometry / crop / flip / source changes
    renderedSliceRef.current = null;
    evaluateViewport(viewportBus.getSnapshot(), true);
    const unsub = viewportBus.subscribe((snap) => evaluateViewport(snap, false));

    return () => {
      disposed = true;
      unsub();
      deactivateDetailCanvas();
    };
  }, [
    activeSourceReadyNonce,
    crop,
    displayedSrc,
    fallbackMode,
    isGif,
    isLargeSource,
    isSvg,
    itemFlipX,
    itemFlipY,
    item.kind,
    item.rotation,
    safeH,
    safeW,
    safeX,
    safeY,
    viewportBus,
  ]);

  const videoPosterTime = item.kind === 'video' ? item.posterTime : 0;
  const videoAutoPlay = item.kind === 'video' ? item.autoPlay === true && !forcePaused : false;
  const videoPlaybackRate = item.kind === 'video' ? item.playbackRate : 1;
  useEffect(() => {
    if (item.kind !== 'video') return;
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = videoPlaybackRate || 1;
    if (!playing && Math.abs(video.currentTime - videoPosterTime) > 0.25 && video.readyState >= 1) {
      video.currentTime = videoPosterTime;
    }
    // Only seek to posterTime when posterTime itself changes (not on unrelated position/size/mute updates)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.kind, videoPosterTime]);

  useEffect(() => {
    if (item.kind !== 'video') return;
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = videoPlaybackRate || 1;
  }, [item.kind, videoPlaybackRate]);
  useEffect(() => {
    if (item.kind !== 'video') return;
    const video = videoRef.current;
    if (!video) return;
    if (forcePaused) {
      resumedAfterGlobalPauseRef.current = false;
      if (!video.paused) video.pause();
    } else if (resumeAfterGlobalPause && !resumedAfterGlobalPauseRef.current) {
      if (video.paused && video.readyState >= 1) {
        video.playbackRate = videoPlaybackRate || 1;
        void video.play().then(() => {
          if (video.paused || forcePaused) return;
          resumedAfterGlobalPauseRef.current = true;
          onGlobalResumeConsumed?.(item.id);
        }).catch(() => setPlaying(false));
      } else if (!video.paused) {
        resumedAfterGlobalPauseRef.current = true;
        onGlobalResumeConsumed?.(item.id);
      }
    } else if (videoAutoPlay) {
      if (video.paused && video.readyState >= 1) {
        video.playbackRate = videoPlaybackRate || 1;
        void video.play().catch(() => setPlaying(false));
      }
    } else if (!video.paused && !resumedAfterGlobalPauseRef.current) {
      video.pause();
    }
  }, [forcePaused, item.id, item.kind, onGlobalResumeConsumed, resumeAfterGlobalPause, videoPlaybackRate, videoAutoPlay]);

  const toggleVideoPlay = () => {
    const v = videoRef.current;
    if (!v || item.kind !== 'video' || forcePaused) return;
    if (v.paused) {
      v.playbackRate = item.playbackRate || 1;
      void v.play().catch(() => {
        setPlaying(false);
      });
    } else {
      v.pause();
    }
  };

  const handleMouseDown = (e: ReactMouseEvent) => {
    onPointerDownNode(e, item);
  };

  return (
    <div
      className={`sb-node sb-media-node${selected ? ' is-selected' : ''}${item.locked ? ' is-locked' : ''}`}
      data-node-id={item.id}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClickNode(item);
      }}
      onMouseDown={handleMouseDown}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      ref={nodeRef}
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
      <div className="sb-media-clip">
        {item.kind === 'image' ? (
          fallbackMode || (!displayedSrc && isNonVisualFile) ? (
            <div className="sb-media-fallback">
              <SbIcon name={isNonVisualFile ? 'file' : 'image-fallback'} size={24} />
              {fileLabel.ext && <span className="sb-media-ext-pill">{fileLabel.ext}</span>}
              <span title={fileLabel.name}>{fileLabel.name}</span>
            </div>
          ) : !displayedSrc ? (
            <div className="sb-media-loading" />
          ) : (
            <>
              <img
                alt={fileLabel.name}
                className="sb-media-img"
                crossOrigin="anonymous"
                decoding="async"
                draggable={false}
                onLoad={(e) => {
                  const el = e.currentTarget;
                  registerImageEl(item.id, el);
                }}
                ref={(el) => {
                  imgRef.current = el;
                  registerImageEl(item.id, el);
                }}
                src={staticGifSrc || displayedSrc}
                style={overviewStyle}
              />
              {!isGif && !isSvg ? (
                <canvas
                  aria-hidden="true"
                  className="sb-media-detail-canvas"
                  ref={detailCanvasRef}
                  style={{ display: 'none' }}
                />
              ) : null}
            </>
          )
        ) : (
          <>
            <video
              className="sb-media-video"
              crossOrigin="anonymous"
              loop={item.loop}
              muted={item.muted}
              onEnded={() => setPlaying(false)}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                registerVideoEl(item.id, v);
                v.playbackRate = item.playbackRate || 1;
                setDuration(Number.isFinite(v.duration) ? v.duration : 0);
                if (item.posterTime > 0 && Number.isFinite(v.duration)) {
                  v.currentTime = Math.min(item.posterTime, v.duration);
                }
                if (!item.naturalWidth && v.videoWidth > 0) {
                  onUpdateItem(item.id, {
                    naturalWidth: v.videoWidth,
                    naturalHeight: v.videoHeight,
                    durationMs: Number.isFinite(v.duration) ? Math.round(v.duration * 1000) : undefined,
                  }, false);
                }
                if (item.kind === 'video' && !forcePaused && (item.autoPlay === true || resumeAfterGlobalPause) && v.paused) {
                  void v.play().catch(() => setPlaying(false));
                }
              }}
              onPause={() => setPlaying(false)}
              onPlay={() => setPlaying(true)}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              playsInline
              preload="metadata"
              ref={(el) => {
                videoRef.current = el;
                registerVideoEl(item.id, el);
              }}
              src={src}
            />
            {!playing && hovered && (
              <button
                aria-label={translate(locale, 'playMedia')}
                className="sb-video-center-play"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleVideoPlay();
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                type="button"
              >
                <SbIcon name="play" size={18} />
              </button>
            )}
          </>
        )}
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

      {item.kind === 'video' && (hovered || playing || selected) && (
        <div
          className="sb-video-controls"
          onDoubleClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            aria-label={translate(locale, playing ? 'pauseMedia' : 'playMedia')}
            className="sb-vc-btn"
            onClick={toggleVideoPlay}
            type="button"
          >
            <SbIcon name={playing ? 'pause' : 'play'} size={13} />
          </button>
          <span className="sb-vc-time">
            {formatMediaTime(currentTime)} / {formatMediaTime(duration)}
          </span>
          <input
            className="sb-vc-slider"
            max={Math.max(0.1, duration || 1)}
            min={0}
            onChange={(e) => {
              const next = Number(e.target.value);
              setCurrentTime(next);
              if (videoRef.current && Number.isFinite(next)) {
                videoRef.current.currentTime = next;
              }
            }}
            step={0.05}
            type="range"
            value={Math.min(currentTime, Math.max(0.1, duration || 1))}
          />
          <button
            aria-label={translate(locale, 'playbackSpeed')}
            className="sb-vc-rate-btn"
            onClick={() => {
              const idx = PLAYBACK_RATES.indexOf((item.playbackRate as 0.5 | 1 | 1.5 | 2) ?? 1);
              const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length] ?? 1;
              if (videoRef.current) videoRef.current.playbackRate = nextRate;
              onUpdateItem(item.id, { playbackRate: nextRate }, true);
            }}
            title={translate(locale, 'playbackSpeed')}
            type="button"
          >
            {item.playbackRate || 1}x
          </button>
          <button
            aria-label={translate(locale, 'muteToggle')}
            className={`sb-vc-btn${item.muted ? '' : ' is-active'}`}
            onClick={() => onUpdateItem(item.id, { muted: !item.muted }, true)}
            title={translate(locale, 'muteToggle')}
            type="button"
          >
            <SbIcon name={item.muted ? 'volume-mute' : 'volume'} size={13} />
          </button>
          <button
            className="sb-vc-btn"
            onClick={() => {
              if (videoRef.current) onExtractVideoFrame(item, videoRef.current);
            }}
            title={translate(locale, 'extractFrame')}
            type="button"
          >
            <SbIcon name="image-fallback" size={12} />
          </button>
        </div>
      )}

      {selected && !item.locked && (
        <>
          {(['nw', 'ne', 'sw', 'se'] as const).map((handle) => (
            <div
              className={`sb-resize-handle is-${handle}${isCropping ? ' is-crop' : ''}`}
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
