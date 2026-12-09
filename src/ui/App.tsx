import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';

import { hostBridge } from './bridge';
import { extractDominantColorsFromImage } from './canvas/color';
import { buildCircleCursor } from './canvas/cursors';
import { eraseStrokesAlongSegment } from './canvas/erase';
import {
  exportBoardToSvgString,
  generateThumbnailPngBase64,
  renderBoardToCanvas,
} from './canvas/export';
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryStack,
} from './canvas/history';
import {
  alignItems,
  arrangeItemsAuto,
  computeResizeSnap,
  computeSnapDelta,
  findNearestAnchorOnItems,
  moveItemBy,
  reorderZIndex,
  resolveAnchorPoint,
  type AlignMode,
  type SnapGuide,
} from './canvas/layout';
import {
  computeArrowNudgeDelta,
  computeExternalFileBounds,
  computeLinkedInsertSlots,
  computeModifiedBoxDraw,
  computeModifiedLineSegment,
  computeModifiedResizeBox,
  computeSnappedDropPlacement,
  constrainDragDeltaAxis,
  filterUnlockedSelectionIds,
} from './canvas/modifiers';
import {
  classifyBoardWheelGesture,
  fitBoundsInViewport,
  getCombinedBounds,
  getItemBounds,
  rectsIntersect,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
  type BoardWheelSessionState,
  type WorldBounds,
} from './canvas/viewport';
import { AnnotationNodes } from './components/AnnotationNodes';
import { AssetMetaBar } from './components/AssetMetaBar';
import { AudioNode } from './components/AudioNode';
import { BoardSidebarHub } from './components/BoardSidebarHub';
import { CommandPalette, type CommandPaletteAction } from './components/CommandPalette';
import { ContextMenu, type ContextMenuEntry } from './components/ContextMenu';
import { ExportModal, type ExportOptions } from './components/ExportModal';
import { SbIcon } from './components/Icons';
import { LibraryDrawer } from './components/LibraryDrawer';
import { MediaNode } from './components/MediaNode';
import { Minimap } from './components/Minimap';
import { PropertyBar, type TextStyleValues } from './components/PropertyBar';
import { Toolbar } from './components/Toolbar';
import { VectorLayer } from './components/VectorLayer';
import { resolveLocale, translate, type Locale } from './i18n';
import type {
  AssetSummary,
  AudioBoardItem,
  BoardItem,
  BoardViewport,
  ConnectorBoardItem,
  EmbeddedBlobEntry,
  FolderSummary,
  FrameBoardItem,
  ImageBoardItem,
  LineDashStyle,
  LineEndStyle,
  PluginSettings,
  SerpboardDocument,
  ShapeBoardItem,
  StrokeBoardItem,
  ToolId,
  VideoBoardItem,
  ViewMountInfo,
} from './types';

const IS_MAC = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);

const TOOL_SHORTCUT_BY_CODE: Record<string, ToolId> = {
  KeyV: 'select',
  KeyP: 'pen',
  KeyM: 'highlighter',
  KeyE: 'eraser',
  KeyL: 'line',
  KeyR: 'rect',
  KeyO: 'ellipse',
  KeyT: 'text',
  KeyF: 'frame',
};

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const r = Number.parseInt(m[1]!.slice(0, 2), 16);
  const g = Number.parseInt(m[1]!.slice(2, 4), 16);
  const b = Number.parseInt(m[1]!.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType || 'application/octet-stream' }));
}

function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : '');
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function externalClipboardFilesToFiles(
  externalFiles?: ReadonlyArray<{ fileName: string; mimeType: string; base64?: string; dataBase64?: string }>,
): File[] {
  if (!externalFiles || externalFiles.length === 0) return [];
  const result: File[] = [];
  for (const f of externalFiles) {
    const encoded = f.base64 ?? f.dataBase64;
    if (!encoded) continue;
    const bin = atob(encoded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    result.push(new File([bytes], f.fileName, { type: f.mimeType }));
  }
  return result;
}

function nextZ(items: readonly BoardItem[]): number {
  let max = 0;
  for (const it of items) {
    if (it.zIndex > max) max = it.zIndex;
  }
  return max + 1;
}

function findContainingFrame(
  items: readonly BoardItem[],
  centerX: number,
  centerY: number,
  excludeId?: string,
): FrameBoardItem | null {
  let match: FrameBoardItem | null = null;
  for (const it of items) {
    if (it.kind !== 'frame' || it.hidden || it.id === excludeId) continue;
    const b = getItemBounds(it);
    if (centerX >= b.minX && centerX <= b.maxX && centerY >= b.minY && centerY <= b.maxY) {
      if (!match || it.zIndex >= match.zIndex) {
        match = it;
      }
    }
  }
  return match;
}

function isGifMediaItem(item: ImageBoardItem, linked?: AssetSummary): boolean {
  const mime = (item.source.kind === 'embedded' ? item.source.mimeType : '').toLowerCase();
  const filePath = (
    linked?.relativeFilePath
    ?? linked?.displayName
    ?? (item.source.kind === 'embedded' ? item.source.fileName : '')
  ).toLowerCase();
  return mime.includes('gif') || filePath.endsWith('.gif');
}

function cloneItemsBatchWithOffset(
  selected: readonly BoardItem[],
  dx: number,
  dy: number,
  startZ: number,
): BoardItem[] {
  const idMap = new Map<string, string>();
  for (const item of selected) {
    idMap.set(item.id, crypto.randomUUID());
  }
  const now = new Date().toISOString();
  return selected.map((item, idx) => {
    const shifted = moveItemBy(item, dx, dy);
    const remappedFrameId = shifted.frameId && idMap.has(shifted.frameId)
      ? idMap.get(shifted.frameId)!
      : shifted.frameId;
    return {
      ...shifted,
      id: idMap.get(item.id)!,
      ...(remappedFrameId !== undefined ? { frameId: remappedFrameId } : {}),
      zIndex: startZ + idx,
      createdAt: now,
    } as BoardItem;
  });
}

function isPassiveMetaPatch(patch: Record<string, unknown>): boolean {
  const keys = Object.keys(patch);
  if (keys.length === 0) return false;
  return keys.every((k) => k === 'naturalWidth' || k === 'naturalHeight' || k === 'durationMs' || k === 'w' || k === 'h');
}

export function App() {
  const [mountInfo, setMountInfo] = useState<ViewMountInfo | null>(null);
  const [locale, setLocale] = useState<Locale>(() => resolveLocale());
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [boards, setBoards] = useState<AssetSummary[]>([]);
  const [folders, setFolders] = useState<FolderSummary[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [libraryDrawerOpen, setLibraryDrawerOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const [settings, setSettings] = useState<PluginSettings>({
    showGrid: true,
    snapToGuides: true,
    autoSaveIntervalMs: 0,
    pasteExternalAsLibraryAsset: false,
  });

  const [activeBoardAsset, setActiveBoardAsset] = useState<AssetSummary | null>(null);
  const [boardDoc, setBoardDoc] = useState<SerpboardDocument | null>(null);
  const [revisionId, setRevisionId] = useState<string>('');
  const [history, setHistory] = useState<HistoryStack>(() => createHistory([]));
  const [viewport, setViewport] = useState<BoardViewport>({ x: 0, y: 0, zoom: 1 });
  const [linkedAssets, setLinkedAssets] = useState<Record<string, AssetSummary>>({});
  const [embeddedBlobs, setEmbeddedBlobs] = useState<Record<string, EmbeddedBlobEntry>>({});
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [importingEmbeddedId, setImportingEmbeddedId] = useState<string | null>(null);

  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [croppingId, setCroppingId] = useState<string | null>(null);
  const [strokeColor, setStrokeColor] = useState('#3B82F6');
  const [fillColor, setFillColor] = useState('transparent');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [eraserSize, setEraserSize] = useState(20);
  const [fontSize, setFontSize] = useState(16);
  const [textStyle, setTextStyle] = useState<TextStyleValues>({
    fontWeight: 'normal',
    fontStyle: 'normal',
    textDecoration: 'none',
    align: 'left',
    fontFamily: 'sans',
    strokeColor: '#000000',
    strokeWidth: 0,
  });
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [lineStartHead, setLineStartHead] = useState<LineEndStyle>('none');
  const [lineEndHead, setLineEndHead] = useState<LineEndStyle>('none');
  const [lineDashStyle, setLineDashStyle] = useState<LineDashStyle>('solid');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [hideUi, setHideUi] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    world: { x: number; y: number };
    nodeId: string | null;
  } | null>(null);
  const [showMinimap, setShowMinimap] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [pendingBoardSwitch, setPendingBoardSwitch] = useState<string | null>(null);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [hoverWorldPos, setHoverWorldPos] = useState<{ x: number; y: number } | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    world: { x: number; y: number };
    asset: AssetSummary | null;
    externalCount: number;
  } | null>(null);

  const selectTool = useCallback((tool: ToolId) => {
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT') && active.closest('.sb-node')) {
      active.blur();
    }
    setActiveTool(tool);
    beginEditNodeRef.current(null);
    lastBrushAnchorRef.current = null;
    if (tool !== 'select' && tool !== 'hand') {
      setSelectedIds(new Set());
      setCroppingId(null);
    }
  }, []);

  const isDrawingTool = activeTool !== 'select' && activeTool !== 'hand';
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [draftStroke, setDraftStroke] = useState<StrokeBoardItem | null>(null);
  const [draftShape, setDraftShape] = useState<ShapeBoardItem | null>(null);
  const [draftConnector, setDraftConnector] = useState<ConnectorBoardItem | null>(null);
  const [draftFrame, setDraftFrame] = useState<WorldBounds | null>(null);
  const [marqueeBounds, setMarqueeBounds] = useState<WorldBounds | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 960, height: 640 });
  const imageElsRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoElsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const embeddedBlobsRef = useRef(embeddedBlobs);
  embeddedBlobsRef.current = embeddedBlobs;

  const items = history.present;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const boardDocRef = useRef(boardDoc);
  boardDocRef.current = boardDoc;
  const activeBoardRef = useRef(activeBoardAsset);
  activeBoardRef.current = activeBoardAsset;
  const revisionRef = useRef(revisionId);
  revisionRef.current = revisionId;
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const editingNodeIdRef = useRef(editingNodeId);
  editingNodeIdRef.current = editingNodeId;
  const beginEditNodeRef = useRef<(nodeId: string | null) => void>(() => {});
  const saveStateRef = useRef(saveState);
  saveStateRef.current = saveState;
  const editVersionRef = useRef(0);
  const editBaseItemsRef = useRef<BoardItem[] | null>(null);
  const draftTextIdRef = useRef<string | null>(null);
  const mountViewTypeRef = useRef<string | undefined>(undefined);
  const savingInFlightRef = useRef<Promise<boolean> | null>(null);
  const internalClipboardRef = useRef<{ items: BoardItem[]; copiedAt: number; serpentSigAtCopy: string | null } | null>(null);
  const pointerStagePosRef = useRef<{ x: number; y: number } | null>(null);
  const lastBrushAnchorRef = useRef<{ point: [number, number]; tool: 'pen' | 'highlighter' } | null>(null);
  const draggingLibraryAssetRef = useRef<AssetSummary | null>(null);
  const activeShapeDrawingRef = useRef(false);

  const resolvePasteWorld = useCallback((): { x: number; y: number } => {
    const pos = pointerStagePosRef.current;
    if (pos) {
      return screenToWorld(viewportRef.current, pos.x, pos.y);
    }
    return screenToWorld(viewportRef.current, stageSize.width / 2, stageSize.height / 2);
  }, [stageSize.height, stageSize.width]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setStageSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [boardDoc]);

  const registerImageEl = useCallback((id: string, el: HTMLImageElement | null) => {
    if (el) imageElsRef.current.set(id, el);
    else imageElsRef.current.delete(id);
  }, []);

  const registerVideoEl = useCallback((id: string, el: HTMLVideoElement | null) => {
    if (el) videoElsRef.current.set(id, el);
    else videoElsRef.current.delete(id);
  }, []);

  const revokeAllBlobs = useCallback((blobs: Record<string, EmbeddedBlobEntry>) => {
    for (const entry of Object.values(blobs)) {
      URL.revokeObjectURL(entry.blobUrl);
    }
  }, []);

  const openBoard = useCallback(async (assetId: string) => {
    setLoadingBoard(true);
    setSelectedIds(new Set());
    setCroppingId(null);
    lastBrushAnchorRef.current = null;
    try {
      const res = await hostBridge.invokeCommand<{
        asset: AssetSummary | null;
        revisionId: string;
        document: SerpboardDocument;
        attachments: Record<string, { base64: string; mimeType: string }>;
        linkedAssets: Record<string, AssetSummary>;
      }>('board.load', { assetId });

      revokeAllBlobs(embeddedBlobsRef.current);
      const nextBlobs: Record<string, EmbeddedBlobEntry> = {};
      const normalizedItems: BoardItem[] = res.document.items.map((item) => {
        if (item.kind === 'image' && item.source.kind === 'asset') {
          const linked = res.linkedAssets?.[item.source.assetId];
          if (linked?.mediaType === 'audio') {
            return {
              id: item.id,
              kind: 'audio',
              x: item.x,
              y: item.y,
              w: Math.max(240, Math.min(480, item.w || 360)),
              h: 78,
              rotation: item.rotation ?? 0,
              opacity: item.opacity ?? 1,
              muted: false,
              loop: false,
              playbackRate: 1,
              durationMs: linked.durationMs ?? undefined,
              locked: item.locked,
              hidden: item.hidden,
              zIndex: item.zIndex,
              createdAt: item.createdAt,
              source: item.source,
            };
          }
        }
        return item;
      });
      for (const item of normalizedItems) {
        if ((item.kind === 'image' || item.kind === 'video' || item.kind === 'audio') && item.source.kind === 'embedded') {
          const att = res.attachments[item.source.attachmentId];
          if (att) {
            nextBlobs[item.source.attachmentId] = {
              attachmentId: item.source.attachmentId,
              blobUrl: base64ToBlobUrl(att.base64, att.mimeType || item.source.mimeType),
              fileName: item.source.fileName,
              mimeType: item.source.mimeType,
              byteSize: item.source.byteSize,
              isNew: false,
            };
          }
        }
      }

      setActiveBoardAsset(res.asset);
      setBoardDoc({ ...res.document, items: normalizedItems });
      revisionRef.current = res.revisionId;
      setRevisionId(res.revisionId);
      setHistory(createHistory(normalizedItems));
      setViewport(res.document.viewport ?? { x: 0, y: 0, zoom: 1 });
      setLinkedAssets(res.linkedAssets ?? {});
      setEmbeddedBlobs(nextBlobs);
      setSaveState('saved');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      setActiveBoardAsset(null);
      setBoardDoc(null);
      revisionRef.current = '';
      setRevisionId('');
      showToast(translate(localeRef.current, 'loadBoardFailed', { reason }));
    } finally {
      setLoadingBoard(false);
    }
  }, [revokeAllBlobs, showToast]);

  const requestOpenBoard = useCallback((assetId: string) => {
    const current = activeBoardRef.current;
    if (
      current
      && current.assetId !== assetId
      && (saveStateRef.current === 'dirty' || saveStateRef.current === 'error')
    ) {
      setPendingBoardSwitch(assetId);
      return;
    }
    void openBoard(assetId);
  }, [openBoard]);

  const refreshBoardsList = useCallback(async () => {
    const res = await hostBridge.invokeCommand<{
      boards: AssetSummary[];
      folders: FolderSummary[];
    }>('board.list');
    setBoards(res.boards);
    setFolders(res.folders);
    return res;
  }, []);

  useEffect(() => {
    hostBridge.init();
    const unsubTheme = hostBridge.onThemeChanged((nextTheme) => setTheme(nextTheme));
    const unsubState = hostBridge.onStateChanged((state) => {
      if (state?.locale) setLocale(resolveLocale(state.locale));
      if (
        mountViewTypeRef.current === 'format-viewer'
        && typeof state?.assetId === 'string'
        && state.assetId.length > 0
        && state.assetId !== activeBoardRef.current?.assetId
      ) {
        void openBoard(state.assetId);
      }
    });
    const unsubMount = hostBridge.onMounted((info) => {
      mountViewTypeRef.current = info.viewType;
      setMountInfo(info);
      if (info.state?.locale) setLocale(resolveLocale(info.state.locale));
      if (info.viewType === 'format-viewer') {
        setSidebarOpen(false);
      }

      void hostBridge.invokeCommand<PluginSettings>('board.get-settings')
        .then((s) => {
          setSettings(s);
          setSnapEnabled(s.snapToGuides);
        })
        .catch(() => undefined);

      if (info.viewType === 'format-viewer' && info.state?.assetId) {
        void hostBridge.invokeCommand<{ folders: FolderSummary[] }>('board.list-folders')
          .then((r) => setFolders(r.folders))
          .catch(() => undefined);
        void openBoard(info.state.assetId);
      } else {
        void refreshBoardsList().then((res) => {
          if (res.boards[0] && !activeBoardRef.current) {
            void openBoard(res.boards[0].assetId);
          }
        });
      }
    });

    return () => {
      unsubTheme();
      unsubState();
      unsubMount();
      revokeAllBlobs(embeddedBlobsRef.current);
    };
  }, [openBoard, refreshBoardsList, revokeAllBlobs]);

  const commitItems = useCallback((nextItems: BoardItem[], recordUndo = true, markDirty = true) => {
    itemsRef.current = nextItems;
    setHistory((prev) => (recordUndo ? pushHistory(prev, nextItems) : { ...prev, present: nextItems }));
    if (markDirty) {
      editVersionRef.current += 1;
      setSaveState('dirty');
    }
  }, []);

  const beginEditNode = useCallback((nodeId: string | null) => {
    if (nodeId) {
      if (editingNodeIdRef.current !== nodeId) {
        editBaseItemsRef.current = itemsRef.current;
      }
    } else {
      const draftId = draftTextIdRef.current;
      if (draftId) {
        draftTextIdRef.current = null;
        const draftNode = itemsRef.current.find((it) => it.id === draftId && it.kind === 'text');
        if (!draftNode || (draftNode.kind === 'text' && draftNode.text.trim().length === 0)) {
          const base = editBaseItemsRef.current ?? itemsRef.current.filter((it) => it.id !== draftId);
          editBaseItemsRef.current = null;
          commitItems(base, false, false);
          setSelectedIds((prev) => {
            if (!prev.has(draftId)) return prev;
            const s = new Set(prev);
            s.delete(draftId);
            return s;
          });
          editingNodeIdRef.current = null;
          setEditingNodeId(null);
          return;
        }
      }
      editBaseItemsRef.current = null;
    }
    editingNodeIdRef.current = nodeId;
    setEditingNodeId(nodeId);
  }, [commitItems]);
  beginEditNodeRef.current = beginEditNode;

  const updateItem = useCallback((
    id: string,
    patch: Record<string, unknown>,
    recordUndo = true,
  ) => {
    if (recordUndo && draftTextIdRef.current === id) {
      draftTextIdRef.current = null;
      const existing = itemsRef.current.find((it) => it.id === id && it.kind === 'text');
      const finalText = typeof patch.text === 'string'
        ? patch.text
        : (existing && existing.kind === 'text' ? existing.text : '');
      if (finalText.trim().length === 0) {
        const base = editBaseItemsRef.current ?? itemsRef.current.filter((it) => it.id !== id);
        editBaseItemsRef.current = null;
        commitItems(base, false, false);
        setSelectedIds((prev) => {
          if (!prev.has(id)) return prev;
          const s = new Set(prev);
          s.delete(id);
          return s;
        });
        return;
      }
    }
    const next = itemsRef.current.map((it) => (it.id === id ? ({ ...it, ...patch } as BoardItem) : it));
    if (recordUndo) {
      const base = editBaseItemsRef.current;
      if (base && editingNodeIdRef.current === id) {
        editBaseItemsRef.current = null;
        itemsRef.current = next;
        setHistory((prev) => pushHistory({ ...prev, present: base }, next));
        editVersionRef.current += 1;
        setSaveState('dirty');
        return;
      }
      commitItems(next, true, true);
      return;
    }
    const markDirty = draftTextIdRef.current === id ? false : !isPassiveMetaPatch(patch);
    commitItems(next, false, markDirty);
  }, [commitItems]);

  const saveBoard = useCallback(async (): Promise<boolean> => {
    if (savingInFlightRef.current) {
      const prevOk = await savingInFlightRef.current;
      if (saveStateRef.current !== 'dirty') return prevOk;
    }
    const doc = boardDocRef.current;
    const asset = activeBoardRef.current;
    if (!doc || !asset) return true;

    const run = (async (): Promise<boolean> => {
      const versionAtStart = editVersionRef.current;
      setSaveState('saving');
      try {
        const currentItems = itemsRef.current;
        const keepAttachmentIds: string[] = [];
        const newAttachments: Record<string, { base64: string; fileName: string; mimeType: string }> = {};

        for (const item of currentItems) {
          if ((item.kind === 'image' || item.kind === 'video' || item.kind === 'audio') && item.source.kind === 'embedded') {
            const id = item.source.attachmentId;
            const entry = embeddedBlobsRef.current[id];
            if (entry?.isNew && entry.base64) {
              newAttachments[id] = {
                base64: entry.base64,
                fileName: entry.fileName,
                mimeType: entry.mimeType,
              };
            } else {
              keepAttachmentIds.push(id);
            }
          }
        }

        const previewPngBase64 = await generateThumbnailPngBase64({
          items: currentItems,
          backgroundColor: theme === 'light' ? '#f5f6f8' : '#1b1d22',
          imageElements: imageElsRef.current,
          videoElements: videoElsRef.current,
          resolveImageSrc: (imgItem) => (
            imgItem.source.kind === 'embedded'
              ? embeddedBlobsRef.current[imgItem.source.attachmentId]?.blobUrl
              : hostBridge.buildLibraryMediaUrl('preview', imgItem.source.assetId)
          ),
        }).catch(() => undefined);

        const nextDoc: SerpboardDocument = {
          ...doc,
          viewport: viewportRef.current,
          items: currentItems,
        };

        const res = await hostBridge.invokeCommand<{
          assetId: string;
          revisionId: string;
        }>('board.save', {
          assetId: asset.assetId,
          expectedRevisionId: revisionRef.current || undefined,
          document: nextDoc,
          keepAttachmentIds,
          newAttachments,
          ...(previewPngBase64 ? { previewPngBase64 } : {}),
        });

        revisionRef.current = res.revisionId;
        setRevisionId(res.revisionId);
        setBoardDoc(nextDoc);
        setBoards((prev) => prev.map((b) => (
          b.assetId === asset.assetId ? { ...b, currentRevisionId: res.revisionId } : b
        )));
        setEmbeddedBlobs((prev) => {
          const updated = { ...prev };
          for (const id of Object.keys(newAttachments)) {
            const entry = updated[id];
            if (entry) {
              updated[id] = { ...entry, isNew: false, base64: undefined };
            }
          }
          return updated;
        });
        if (editVersionRef.current === versionAtStart) {
          setSaveState('saved');
        } else {
          setSaveState('dirty');
        }
        return true;
      } catch (err) {
        console.error('[SerpentBoard] saveBoard failed:', err);
        setSaveState('error');
        return false;
      } finally {
        savingInFlightRef.current = null;
      }
    })();

    savingInFlightRef.current = run;
    return run;
  }, [theme]);

  useEffect(() => {
    const isDirty = Boolean(boardDoc) && (saveState === 'dirty' || saveState === 'error');
    hostBridge.notifyDirtyState(isDirty, activeBoardAsset?.displayName ?? boardDoc?.title);
  }, [activeBoardAsset?.displayName, boardDoc, saveState]);

  useEffect(() => hostBridge.onSaveRequested(() => saveBoard()), [saveBoard]);

  useEffect(() => {
    if (saveState !== 'dirty' || settings.autoSaveIntervalMs <= 0) return;
    const timer = window.setTimeout(() => {
      void saveBoard();
    }, settings.autoSaveIntervalMs);
    return () => window.clearTimeout(timer);
  }, [saveState, settings.autoSaveIntervalMs, saveBoard, items]);

  const insertLinkedAssets = useCallback((
    assetsToInsert: readonly AssetSummary[],
    centerWorld?: { x: number; y: number },
  ) => {
    if (assetsToInsert.length === 0) return;
    const origin = centerWorld ?? screenToWorld(viewportRef.current, stageSize.width / 2, stageSize.height / 2);
    const slots = computeLinkedInsertSlots(assetsToInsert, origin);
    let z = nextZ(itemsRef.current);
    const created: BoardItem[] = [];
    const nextLinked = { ...linkedAssets };

    slots.forEach(({ asset, bounds }) => {
      nextLinked[asset.assetId] = asset;
      const x = bounds.minX;
      const y = bounds.minY;
      const w = bounds.width;
      const h = bounds.height;
      const now = new Date().toISOString();

      if (asset.mediaType === 'audio') {
        created.push({
          id: crypto.randomUUID(),
          kind: 'audio',
          x,
          y,
          w: 360,
          h: 78,
          rotation: 0,
          opacity: 1,
          muted: false,
          loop: false,
          playbackRate: 1,
          durationMs: asset.durationMs ?? undefined,
          source: { kind: 'asset', assetId: asset.assetId },
          zIndex: z++,
          createdAt: now,
        });
      } else if (asset.mediaType === 'video') {
        created.push({
          id: crypto.randomUUID(),
          kind: 'video',
          x,
          y,
          w,
          h,
          rotation: 0,
          opacity: 1,
          posterTime: 0,
          muted: true,
          loop: true,
          playbackRate: 1,
          naturalWidth: asset.width ?? undefined,
          naturalHeight: asset.height ?? undefined,
          durationMs: asset.durationMs ?? undefined,
          source: { kind: 'asset', assetId: asset.assetId },
          zIndex: z++,
          createdAt: now,
        });
      } else {
        created.push({
          id: crypto.randomUUID(),
          kind: 'image',
          x,
          y,
          w,
          h,
          rotation: 0,
          opacity: 1,
          flipX: false,
          flipY: false,
          naturalWidth: asset.width ?? undefined,
          naturalHeight: asset.height ?? undefined,
          source: { kind: 'asset', assetId: asset.assetId },
          zIndex: z++,
          createdAt: now,
        });
      }
    });

    setLinkedAssets(nextLinked);
    commitItems([...itemsRef.current, ...created], true);
    setSelectedIds(new Set(created.map((c) => c.id)));
  }, [commitItems, linkedAssets, stageSize.height, stageSize.width]);

  const insertExternalFiles = useCallback(async (
    files: readonly File[],
    centerWorld?: { x: number; y: number },
  ) => {
    const mediaFiles = files.filter((f) =>
      f.type.startsWith('image/') || f.type.startsWith('video/') || f.type.startsWith('audio/'));
    if (mediaFiles.length === 0) return;

    if (settings.pasteExternalAsLibraryAsset) {
      const imported: AssetSummary[] = [];
      for (const file of mediaFiles) {
        const base64 = await fileToBase64(file);
        const res = await hostBridge.invokeCommand<{ asset: AssetSummary }>(
          'board.embed-to-library',
          {
            dataBase64: base64,
            fileName: file.name || `pasted-${Date.now()}.png`,
            targetFolderId: activeBoardRef.current?.managedFolderId ?? null,
          },
          120_000,
        );
        imported.push(res.asset);
      }
      insertLinkedAssets(imported, centerWorld);
      showToast(translate(locale, 'pasteAssetsToast', { count: imported.length }));
      return;
    }

    const origin = centerWorld ?? screenToWorld(viewportRef.current, stageSize.width / 2, stageSize.height / 2);
    let z = nextZ(itemsRef.current);
    const created: BoardItem[] = [];
    const newBlobs: Record<string, EmbeddedBlobEntry> = {};

    for (let i = 0; i < mediaFiles.length; i += 1) {
      const file = mediaFiles[i]!;
      const attachmentId = crypto.randomUUID();
      const base64 = await fileToBase64(file);
      const blobUrl = URL.createObjectURL(file);
      const mimeType = file.type || 'application/octet-stream';
      const fileName = file.name || `media-${Date.now()}.${mimeType.startsWith('video/') ? 'mp4' : 'png'}`;

      newBlobs[attachmentId] = {
        attachmentId,
        blobUrl,
        base64,
        fileName,
        mimeType,
        byteSize: file.size,
        isNew: true,
      };

      const now = new Date().toISOString();
      const mediaKind = mimeType.startsWith('audio/')
        ? 'audio'
        : mimeType.startsWith('video/')
          ? 'video'
          : 'image';
      const { x, y, w, h } = computeExternalFileBounds(mediaFiles.length, i, origin, mediaKind);

      if (mediaKind === 'audio') {
        created.push({
          id: crypto.randomUUID(),
          kind: 'audio',
          x,
          y,
          w,
          h,
          rotation: 0,
          opacity: 1,
          muted: false,
          loop: false,
          playbackRate: 1,
          source: { kind: 'embedded', attachmentId, fileName, mimeType, byteSize: file.size },
          zIndex: z++,
          createdAt: now,
        });
      } else if (mediaKind === 'video') {
        created.push({
          id: crypto.randomUUID(),
          kind: 'video',
          x,
          y,
          w,
          h,
          rotation: 0,
          opacity: 1,
          posterTime: 0,
          muted: true,
          loop: true,
          playbackRate: 1,
          source: { kind: 'embedded', attachmentId, fileName, mimeType, byteSize: file.size },
          zIndex: z++,
          createdAt: now,
        });
      } else {
        created.push({
          id: crypto.randomUUID(),
          kind: 'image',
          x,
          y,
          w,
          h,
          rotation: 0,
          opacity: 1,
          flipX: false,
          flipY: false,
          source: { kind: 'embedded', attachmentId, fileName, mimeType, byteSize: file.size },
          zIndex: z++,
          createdAt: now,
        });
      }
    }

    setEmbeddedBlobs((prev) => ({ ...prev, ...newBlobs }));
    commitItems([...itemsRef.current, ...created], true);
    setSelectedIds(new Set(created.map((c) => c.id)));
    showToast(translate(locale, 'pasteEmbeddedToast', { count: created.length }));
  }, [commitItems, insertLinkedAssets, locale, settings.pasteExternalAsLibraryAsset, showToast, stageSize.height, stageSize.width]);

  const handleSaveEmbeddedToLibrary = useCallback(async (
    item: ImageBoardItem | VideoBoardItem | AudioBoardItem,
    targetFolderId?: string | null,
  ) => {
    if (item.source.kind !== 'embedded') return;
    const { attachmentId, fileName } = item.source;
    const blobEntry = embeddedBlobsRef.current[attachmentId];
    if (!blobEntry) return;
    setImportingEmbeddedId(item.id);
    try {
      let base64 = blobEntry.base64;
      if (!base64) {
        const resp = await fetch(blobEntry.blobUrl);
        const blob = await resp.blob();
        base64 = await fileToBase64(blob);
      }
      const res = await hostBridge.invokeCommand<{ asset: AssetSummary }>(
        'board.embed-to-library',
        {
          dataBase64: base64,
          fileName,
          targetFolderId: targetFolderId === undefined ? (activeBoardRef.current?.managedFolderId ?? null) : targetFolderId,
        },
        120_000,
      );
      setLinkedAssets((prev) => ({ ...prev, [res.asset.assetId]: res.asset }));
      updateItem(item.id, { source: { kind: 'asset', assetId: res.asset.assetId } }, true);
      const stillReferencedInCurrent = itemsRef.current.some((other) => (
        other.id !== item.id
        && (other.kind === 'image' || other.kind === 'video' || other.kind === 'audio')
        && other.source.kind === 'embedded'
        && other.source.attachmentId === attachmentId
      ));
      const stillReferencedInUndo = history.past.some((snap) => snap.some((other) => (
        (other.kind === 'image' || other.kind === 'video' || other.kind === 'audio')
        && other.source.kind === 'embedded'
        && other.source.attachmentId === attachmentId
      )));
      if (!stillReferencedInCurrent && !stillReferencedInUndo) {
        setEmbeddedBlobs((prev) => {
          const next = { ...prev };
          const old = next[attachmentId];
          if (old) URL.revokeObjectURL(old.blobUrl);
          delete next[attachmentId];
          return next;
        });
      }
      showToast(translate(localeRef.current, 'savedToLibrary'));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error('[SerpentBoard] embed-to-library failed:', error);
      showToast(translate(localeRef.current, 'saveFailed') + `: ${reason}`);
    } finally {
      setImportingEmbeddedId(null);
    }
  }, [updateItem, showToast]);

  const handleExtractVideoFrame = useCallback((item: VideoBoardItem, videoEl: HTMLVideoElement) => {
    if (videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      void fileToBase64(blob).then((base64) => {
        const attachmentId = crypto.randomUUID();
        const blobUrl = URL.createObjectURL(blob);
        const fileName = `frame-${Math.round(videoEl.currentTime * 10) / 10}s.png`;
        setEmbeddedBlobs((prev) => ({
          ...prev,
          [attachmentId]: {
            attachmentId,
            blobUrl,
            base64,
            fileName,
            mimeType: 'image/png',
            byteSize: blob.size,
            isNew: true,
          },
        }));
        const nextItem: ImageBoardItem = {
          id: crypto.randomUUID(),
          kind: 'image',
          x: item.x + item.w + 24,
          y: item.y,
          w: item.w,
          h: Math.round(item.w * (videoEl.videoHeight / videoEl.videoWidth)),
          rotation: 0,
          opacity: 1,
          flipX: false,
          flipY: false,
          naturalWidth: videoEl.videoWidth,
          naturalHeight: videoEl.videoHeight,
          source: {
            kind: 'embedded',
            attachmentId,
            fileName,
            mimeType: 'image/png',
            byteSize: blob.size,
          },
          zIndex: nextZ(itemsRef.current),
          createdAt: new Date().toISOString(),
        };
        commitItems([...itemsRef.current, nextItem], true);
        setSelectedIds(new Set([nextItem.id]));
        showToast(translate(locale, 'frameExtracted'));
      });
    }, 'image/png');
  }, [commitItems, locale, showToast]);

  const handleExtractPalette = useCallback((itemId: string) => {
    const img = imageElsRef.current.get(itemId);
    const target = itemsRef.current.find((it) => it.id === itemId);
    if (!img || !target || target.kind !== 'image') return;
    const colors = extractDominantColorsFromImage(img, 5);
    if (colors.length === 0) return;
    const swatch: BoardItem = {
      id: crypto.randomUUID(),
      kind: 'swatch',
      x: target.x,
      y: target.y + target.h + 14,
      w: Math.max(220, Math.min(360, target.w)),
      h: 40,
      title: translate(locale, 'swatchDefaultTitle'),
      colors,
      zIndex: nextZ(itemsRef.current),
      createdAt: new Date().toISOString(),
    };
    commitItems([...itemsRef.current, swatch], true);
    setSelectedIds(new Set([swatch.id]));
  }, [commitItems, locale]);

  const copySelectedToInternalClipboard = useCallback(() => {
    const selected = itemsRef.current.filter((it) => selectedIds.has(it.id));
    if (selected.length === 0) return;
    const copiedAt = Date.now();
    internalClipboardRef.current = { items: selected, copiedAt, serpentSigAtCopy: null };
    void hostBridge
      .invokeCommand<{ assets: AssetSummary[] }>('board.paste-clipboard')
      .then((clip) => {
        const current = internalClipboardRef.current;
        if (!current || current.copiedAt !== copiedAt) return;
        const sig = (clip.assets ?? []).map((a) => a.assetId).sort().join(',');
        internalClipboardRef.current = {
          ...current,
          serpentSigAtCopy: sig || null,
        };
      })
      .catch(() => undefined);
  }, [selectedIds]);

  const pasteInternalClipboard = useCallback((targetWorld?: { x: number; y: number }): boolean => {
    const buf = internalClipboardRef.current;
    if (!buf || buf.items.length === 0) return false;
    const z = nextZ(itemsRef.current);
    let dx = 24;
    let dy = 24;
    if (targetWorld) {
      const bounds = getCombinedBounds(buf.items);
      if (bounds) {
        dx = Math.round(targetWorld.x - (bounds.minX + bounds.maxX) / 2);
        dy = Math.round(targetWorld.y - (bounds.minY + bounds.maxY) / 2);
      }
    }
    const clones = cloneItemsBatchWithOffset(buf.items, dx, dy, z);
    commitItems([...itemsRef.current, ...clones], true);
    setSelectedIds(new Set(clones.map((c) => c.id)));
    internalClipboardRef.current = { ...buf, items: clones };
    return true;
  }, [commitItems]);

  const createRegionFromSelection = useCallback((targetIds?: ReadonlySet<string>) => {
    const ids = targetIds ?? selectedIds;
    const sel = itemsRef.current.filter((it) => ids.has(it.id) && !it.hidden);
    if (sel.length === 0) return;
    const bounds = getCombinedBounds(sel);
    if (!bounds) return;
    const frameZ = nextZ(itemsRef.current);
    const frame: FrameBoardItem = {
      id: crypto.randomUUID(),
      kind: 'frame',
      x: Math.round(bounds.minX - 24),
      y: Math.round(bounds.minY - 44),
      w: Math.max(200, Math.round(bounds.width + 48)),
      h: Math.max(140, Math.round(bounds.height + 68)),
      title: translate(localeRef.current, 'frameDefaultTitle'),
      backgroundColor: 'rgba(59, 130, 246, 0.06)',
      borderColor: '#3B82F6',
      zIndex: frameZ,
      createdAt: new Date().toISOString(),
    };
    let memberZ = frameZ + 1;
    const next = itemsRef.current.map((it) => {
      if (!ids.has(it.id) || it.kind === 'frame') return it;
      const z = Math.max(it.zIndex, memberZ);
      memberZ = z + 1;
      return { ...it, frameId: frame.id, zIndex: z } as BoardItem;
    });
    commitItems([...next, frame], true);
    setSelectedIds(new Set([frame.id]));
  }, [commitItems, selectedIds]);

  // Global paste handler: prioritize internal board copies when newer than Serpent library clipboard
  const nativePasteHandledRef = useRef(0);
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!boardDocRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      nativePasteHandledRef.current = Date.now();
      e.preventDefault();
      const files = e.clipboardData ? Array.from(e.clipboardData.files) : [];
      const text = e.clipboardData?.getData('text/plain') ?? '';
      const targetWorld = resolvePasteWorld();

      void (async () => {
        try {
          const clip = await hostBridge.invokeCommand<{
            assets: AssetSummary[];
            externalFiles?: Array<{ fileName: string; mimeType: string; base64?: string; dataBase64?: string }>;
          }>('board.paste-clipboard');
          const sig = (clip.assets ?? []).map((a) => a.assetId).sort().join(',') || null;
          const internal = internalClipboardRef.current;
          if (internal && internal.items.length > 0 && (sig === internal.serpentSigAtCopy || Date.now() - internal.copiedAt < 1500)) {
            if (files.length > 0) {
              await insertExternalFiles(files, targetWorld);
              return;
            }
            if (pasteInternalClipboard(targetWorld)) return;
          }
          if (clip.assets && clip.assets.length > 0) {
            insertLinkedAssets(clip.assets, targetWorld);
            showToast(translate(locale, 'pasteAssetsToast', { count: clip.assets.length }));
            return;
          }
          if (files.length > 0) {
            await insertExternalFiles(files, targetWorld);
            return;
          }
          const converted = externalClipboardFilesToFiles(clip.externalFiles);
          if (converted.length > 0) {
            await insertExternalFiles(converted, targetWorld);
            return;
          }
          if (pasteInternalClipboard(targetWorld)) return;
        } catch {
          // Fall back to external clipboard data or internal clipboard
          if (files.length > 0) {
            await insertExternalFiles(files, targetWorld);
            return;
          }
          if (pasteInternalClipboard(targetWorld)) return;
        }
        if (text.trim().length > 0) {
          const pastedText = text.trim();
          const w = Math.max(220, Math.min(480, Math.ceil(fontSize * 12)));
          const h = Math.max(40, Math.ceil(fontSize * 1.4) + 12);
          const txtNode: BoardItem = {
            id: crypto.randomUUID(),
            kind: 'text',
            x: Math.round(targetWorld.x - w / 2),
            y: Math.round(targetWorld.y - h / 2),
            w,
            h,
            text: pastedText,
            fontSize,
            fontWeight: textStyle.fontWeight,
            fontStyle: textStyle.fontStyle,
            textDecoration: textStyle.textDecoration,
            fontFamily: textStyle.fontFamily,
            align: textStyle.align,
            color: strokeColor,
            ...(textStyle.strokeWidth > 0
              ? { strokeColor: textStyle.strokeColor, strokeWidth: textStyle.strokeWidth }
              : {}),
            showBackground: false,
            zIndex: nextZ(itemsRef.current),
            createdAt: new Date().toISOString(),
          };
          commitItems([...itemsRef.current, txtNode], true);
          setSelectedIds(new Set([txtNode.id]));
        }
      })();
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [commitItems, fontSize, insertExternalFiles, insertLinkedAssets, locale, pasteInternalClipboard, resolvePasteWorld, showToast, strokeColor, textStyle]);

  // Global keyboard shortcuts (no bare single-letter hotkeys that conflict with typing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(true);
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT') && activeEl.closest('.sb-node')) {
          activeEl.blur();
          window.setTimeout(() => void saveBoard(), 0);
        } else {
          void saveBoard();
        }
        return;
      }
      if (editingNodeIdRef.current !== null) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        hostBridge.toggleHostSidePanels();
        return;
      }
      if (!mod && !e.altKey && !e.shiftKey && !e.isComposing && !commandPaletteOpen && !pendingBoardSwitch && e.code === 'KeyH') {
        e.preventDefault();
        setHideUi((v) => !v);
        return;
      }
      const toolShortcut = !mod && !e.altKey && !e.shiftKey && !e.isComposing && !commandPaletteOpen && !pendingBoardSwitch
        ? TOOL_SHORTCUT_BY_CODE[e.code]
        : undefined;
      if (toolShortcut) {
        e.preventDefault();
        selectTool(toolShortcut);
        return;
      }
      if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (boardDocRef.current) {
          setCommandPaletteOpen((v) => !v);
        }
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!activeShapeDrawingRef.current) {
          setSpaceHeld(true);
        }
        return;
      }
      if (mod && e.key.toLowerCase() === 'c' && selectedIds.size > 0) {
        copySelectedToInternalClipboard();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd' && selectedIds.size > 0) {
        e.preventDefault();
        copySelectedToInternalClipboard();
        pasteInternalClipboard();
        return;
      }
      if (e.altKey && !mod && (e.code === 'KeyG' || e.key.toLowerCase() === 'g') && selectedIds.size > 0) {
        e.preventDefault();
        createRegionFromSelection();
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        const keyDownAt = Date.now();
        const targetWorld = resolvePasteWorld();
        window.setTimeout(() => {
          if (nativePasteHandledRef.current >= keyDownAt - 10) return;
          if (!boardDocRef.current) return;
          void hostBridge
            .invokeCommand<{
              assets: AssetSummary[];
              externalFiles?: Array<{ fileName: string; mimeType: string; base64?: string; dataBase64?: string }>;
            }>('board.paste-clipboard')
            .then(async (clip) => {
              const sig = (clip.assets ?? []).map((a) => a.assetId).sort().join(',') || null;
              const internal = internalClipboardRef.current;
              if (internal && internal.items.length > 0 && (sig === internal.serpentSigAtCopy || Date.now() - internal.copiedAt < 1500)) {
                pasteInternalClipboard(targetWorld);
                return;
              }
              if (clip.assets && clip.assets.length > 0) {
                insertLinkedAssets(clip.assets, targetWorld);
                showToast(translate(localeRef.current, 'pasteAssetsToast', { count: clip.assets.length }));
              } else {
                const converted = externalClipboardFilesToFiles(clip.externalFiles);
                if (converted.length > 0) {
                  await insertExternalFiles(converted, targetWorld);
                } else {
                  pasteInternalClipboard(targetWorld);
                }
              }
            })
            .catch(() => {
              pasteInternalClipboard(targetWorld);
            });
        }, 40);
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        lastBrushAnchorRef.current = null;
        setHistory((prev) => {
          const canChange = e.shiftKey ? prev.future.length > 0 : prev.past.length > 0;
          if (!canChange) return prev;
          editVersionRef.current += 1;
          setSaveState('dirty');
          return e.shiftKey ? redoHistory(prev) : undoHistory(prev);
        });
        return;
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedIds(new Set(itemsRef.current.filter((it) => !it.hidden).map((it) => it.id)));
        return;
      }
      if (mod && e.key === '0') {
        e.preventDefault();
        setViewport((vp) => zoomAtScreenPoint(vp, 1, stageSize.width / 2, stageSize.height / 2));
        return;
      }
      if (e.shiftKey && !mod && !e.altKey && e.code === 'Digit1') {
        e.preventDefault();
        const bounds = getCombinedBounds(itemsRef.current);
        if (bounds) setViewport(fitBoundsInViewport(bounds, stageSize.width, stageSize.height));
        return;
      }
      if (e.shiftKey && !mod && !e.altKey && e.code === 'Digit2') {
        e.preventDefault();
        const sel = itemsRef.current.filter((it) => selectedIds.has(it.id));
        const bounds = getCombinedBounds(sel);
        if (bounds) setViewport(fitBoundsInViewport(bounds, stageSize.width, stageSize.height));
        return;
      }
      if ((e.key === 'Backspace' || e.key === 'Delete') && selectedIds.size > 0) {
        e.preventDefault();
        const remaining = itemsRef.current.filter((it) => !selectedIds.has(it.id) || it.locked);
        if (remaining.length !== itemsRef.current.length) {
          lastBrushAnchorRef.current = null;
          commitItems(remaining, true);
          setSelectedIds(new Set());
        }
        return;
      }
      if (!mod && !e.altKey && selectedIds.size > 0) {
        const delta = computeArrowNudgeDelta(e.key, e.shiftKey);
        if (delta) {
          e.preventDefault();
          const currentItems = itemsRef.current;
          const moveIds = filterUnlockedSelectionIds(currentItems, selectedIds);
          for (const id of [...moveIds]) {
            const owner = currentItems.find((it) => it.id === id);
            if (owner?.kind !== 'frame') continue;
            for (const candidate of currentItems) {
              if (candidate.id === owner.id || candidate.locked || candidate.hidden) continue;
              if (candidate.frameId === owner.id) {
                moveIds.add(candidate.id);
              }
            }
          }
          if (moveIds.size > 0) {
            const next = currentItems.map((it) => (moveIds.has(it.id) ? moveItemBy(it, delta.dx, delta.dy) : it));
            commitItems(next, true);
          }
          return;
        }
      }
      if (e.key === 'Escape') {
        lastBrushAnchorRef.current = null;
        if (pendingBoardSwitch) {
          setPendingBoardSwitch(null);
          return;
        }
        if (commandPaletteOpen) {
          setCommandPaletteOpen(false);
          return;
        }
        setSelectedIds(new Set());
        setCroppingId(null);
        selectTool('select');
        return;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
      if (e.code === 'Space') setSpaceHeld(false);
    };
    const onWindowBlur = () => {
      setSpaceHeld(false);
      setShiftHeld(false);
      setDragPreview(null);
      draggingLibraryAssetRef.current = null;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [commandPaletteOpen, commitItems, copySelectedToInternalClipboard, createRegionFromSelection, insertExternalFiles, insertLinkedAssets, pasteInternalClipboard, pendingBoardSwitch, resolvePasteWorld, saveBoard, selectTool, selectedIds, showToast, stageSize.height, stageSize.width]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const wheelSession: BoardWheelSessionState = { lastIntent: null, lastEventAt: 0 };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const wheelDeltaY = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
      const intent = classifyBoardWheelGesture(
        {
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          deltaX: e.deltaX,
          deltaY: e.deltaY,
          deltaMode: e.deltaMode,
          ...(typeof wheelDeltaY === 'number' ? { wheelDeltaY } : {}),
        },
        wheelSession,
        IS_MAC,
      );
      if (intent === 'pan') {
        setViewport((vp) => ({
          ...vp,
          x: vp.x - e.deltaX,
          y: vp.y - e.deltaY,
        }));
        return;
      }
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const rawDelta = e.deltaMode === 1
        ? e.deltaY * 24
        : e.deltaMode === 2
          ? e.deltaY * 400
          : e.deltaY;
      const clamped = Math.max(-240, Math.min(240, rawDelta));
      const sensitivity = (e.ctrlKey || e.metaKey) ? 0.008 : 0.0018;
      const factor = Math.exp(-clamped * sensitivity);
      setViewport((vp) => zoomAtScreenPoint(vp, vp.zoom * factor, sx, sy));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [boardDoc]);

  const handleStageMouseDown = (e: ReactMouseEvent) => {
    setContextMenu(null);
    if (!stageRef.current || !boardDoc) return;
    if (e.button === 2) return;
    const rect = stageRef.current.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = screenToWorld(viewportRef.current, sx, sy);

    if (e.button === 1 || spaceHeld || activeTool === 'hand') {
      e.preventDefault();
      const startVp = viewportRef.current;
      const startX = e.clientX;
      const startY = e.clientY;
      document.body.style.cursor = 'grabbing';
      const onMove = (ev: MouseEvent) => {
        setViewport({
          ...startVp,
          x: startVp.x + (ev.clientX - startX),
          y: startVp.y + (ev.clientY - startY),
        });
      };
      const onUp = () => {
        document.body.style.cursor = '';
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    if (activeTool === 'select') {
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT') && active.closest('.sb-node')) {
        active.blur();
      }
      setSelectedIds(new Set());
      setCroppingId(null);
      beginEditNode(null);
      const startW = world;
      const onMove = (ev: MouseEvent) => {
        const cur = screenToWorld(viewportRef.current, ev.clientX - rect.left, ev.clientY - rect.top);
        const minX = Math.min(startW.x, cur.x);
        const minY = Math.min(startW.y, cur.y);
        const maxX = Math.max(startW.x, cur.x);
        const maxY = Math.max(startW.y, cur.y);
        setMarqueeBounds({ minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY });
      };
      const onUp = (ev: MouseEvent) => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        const cur = screenToWorld(viewportRef.current, ev.clientX - rect.left, ev.clientY - rect.top);
        const box: WorldBounds = {
          minX: Math.min(startW.x, cur.x),
          minY: Math.min(startW.y, cur.y),
          maxX: Math.max(startW.x, cur.x),
          maxY: Math.max(startW.y, cur.y),
          width: Math.abs(cur.x - startW.x),
          height: Math.abs(cur.y - startW.y),
        };
        setMarqueeBounds(null);
        if (box.width > 4 || box.height > 4) {
          const hits = itemsRef.current
            .filter((it) => !it.hidden && rectsIntersect(box, getItemBounds(it)))
            .map((it) => it.id);
          setSelectedIds(new Set(hits));
        }
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    if (activeTool === 'pen' || activeTool === 'highlighter') {
      const priorAnchor = e.shiftKey && lastBrushAnchorRef.current?.tool === activeTool
        ? lastBrushAnchorRef.current.point
        : null;
      const straightLineMode = e.shiftKey;
      const strokeColorVal = strokeColor;
      const strokeWidthVal = activeTool === 'highlighter' ? Math.max(12, strokeWidth * 3) : strokeWidth;
      const strokeOpacityVal = activeTool === 'highlighter' ? 0.42 : 1;
      const initialPoints: Array<[number, number]> = priorAnchor
        ? [priorAnchor, [world.x, world.y]]
        : [[world.x, world.y]];
      const stroke: StrokeBoardItem = {
        id: crypto.randomUUID(),
        kind: 'stroke',
        tool: activeTool,
        points: initialPoints,
        color: strokeColorVal,
        strokeWidth: strokeWidthVal,
        opacity: strokeOpacityVal,
        ...(straightLineMode ? { linear: true } : {}),
        zIndex: nextZ(itemsRef.current),
        createdAt: new Date().toISOString(),
      };
      let current = stroke;
      setDraftStroke(current);
      const onMove = (ev: MouseEvent) => {
        const pt = screenToWorld(viewportRef.current, ev.clientX - rect.left, ev.clientY - rect.top);
        if (straightLineMode) {
          const originPt = priorAnchor ?? [world.x, world.y];
          if (priorAnchor || Math.hypot(pt.x - originPt[0], pt.y - originPt[1]) >= 2) {
            current = { ...current, linear: true, points: [originPt, [pt.x, pt.y]] };
            setDraftStroke(current);
          }
          return;
        }
        const last = current.points[current.points.length - 1];
        if (!last || Math.hypot(pt.x - last[0], pt.y - last[1]) >= 2) {
          current = { ...current, points: [...current.points, [pt.x, pt.y]] };
          setDraftStroke(current);
        }
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        setDraftStroke(null);
        const endPt = current.points[current.points.length - 1];
        if (current.points.length >= 2 && endPt) {
          const prevItems = itemsRef.current;
          const tail = prevItems[prevItems.length - 1];
          const tailLastPt = tail?.kind === 'stroke' ? tail.points[tail.points.length - 1] : undefined;
          if (
            priorAnchor
            && tail?.kind === 'stroke'
            && !tail.locked
            && tail.linear
            && tail.tool === current.tool
            && tail.color === current.color
            && tail.strokeWidth === current.strokeWidth
            && tail.opacity === current.opacity
            && tailLastPt
            && tailLastPt[0] === priorAnchor[0]
            && tailLastPt[1] === priorAnchor[1]
          ) {
            const extended: StrokeBoardItem = { ...tail, points: [...tail.points, endPt] };
            commitItems([...prevItems.slice(0, -1), extended], true);
          } else {
            commitItems([...prevItems, current], true);
          }
          lastBrushAnchorRef.current = { point: endPt, tool: activeTool };
          setHoverWorldPos({ x: endPt[0], y: endPt[1] });
        } else if (straightLineMode) {
          lastBrushAnchorRef.current = { point: [world.x, world.y], tool: activeTool };
          setHoverWorldPos({ x: world.x, y: world.y });
        }
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    if (activeTool === 'line' || activeTool === 'rect' || activeTool === 'ellipse') {
      let anchor = { x: world.x, y: world.y };
      let lastPt = { x: world.x, y: world.y };
      let spaceReposition = false;
      activeShapeDrawingRef.current = true;
      const shape: ShapeBoardItem = {
        id: crypto.randomUUID(),
        kind: 'shape',
        shape: activeTool,
        x: world.x,
        y: world.y,
        w: 1,
        h: 1,
        strokeColor,
        fillColor,
        strokeWidth,
        dashed: lineDashStyle !== 'solid',
        lineStyle: lineDashStyle,
        ...(activeTool === 'line'
          ? { startHead: lineStartHead, endHead: lineEndHead }
          : {}),
        zIndex: nextZ(itemsRef.current),
        createdAt: new Date().toISOString(),
      };
      let current = shape;
      setDraftShape(current);
      const onShapeKeyDown = (ke: KeyboardEvent) => {
        if (ke.code === 'Space') {
          ke.preventDefault();
          spaceReposition = true;
        }
      };
      const onShapeKeyUp = (ke: KeyboardEvent) => {
        if (ke.code === 'Space') spaceReposition = false;
      };
      const onMove = (ev: MouseEvent) => {
        const pt = screenToWorld(viewportRef.current, ev.clientX - rect.left, ev.clientY - rect.top);
        if (spaceReposition) {
          const shiftX = pt.x - lastPt.x;
          const shiftY = pt.y - lastPt.y;
          anchor = { x: anchor.x + shiftX, y: anchor.y + shiftY };
          current = {
            ...current,
            x: current.x + shiftX,
            y: current.y + shiftY,
            ...(current.controlPoint
              ? { controlPoint: { x: current.controlPoint.x + shiftX, y: current.controlPoint.y + shiftY } }
              : {}),
          };
          lastPt = pt;
          setDraftShape(current);
          return;
        }
        lastPt = pt;
        if (activeTool === 'line') {
          const seg = computeModifiedLineSegment(anchor, pt, {
            snapAngle: ev.shiftKey,
            fromCenter: ev.altKey,
          });
          current = {
            ...current,
            x: seg.x1,
            y: seg.y1,
            w: seg.dx,
            h: seg.dy,
            controlPoint: undefined,
          };
        } else {
          const box = computeModifiedBoxDraw(anchor, pt, {
            constrainAspect: ev.shiftKey,
            fromCenter: ev.altKey,
          });
          current = {
            ...current,
            x: box.x,
            y: box.y,
            w: box.w,
            h: box.h,
            controlPoint: undefined,
          };
        }
        setDraftShape(current);
      };
      const onUp = () => {
        activeShapeDrawingRef.current = false;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        window.removeEventListener('keydown', onShapeKeyDown);
        window.removeEventListener('keyup', onShapeKeyUp);
        setDraftShape(null);
        const createdSizeOk = activeTool === 'line'
          ? Math.hypot(current.w, current.h) >= 6
          : (current.w >= 4 || current.h >= 4) && Math.hypot(current.w, current.h) >= 6;
        if (createdSizeOk) {
          commitItems([...itemsRef.current, current], true);
          setSelectedIds(new Set([current.id]));
        }
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      window.addEventListener('keydown', onShapeKeyDown);
      window.addEventListener('keyup', onShapeKeyUp);
      return;
    }

    if (activeTool === 'connector') {
      const from = findNearestAnchorOnItems(world.x, world.y, itemsRef.current, 28 / viewportRef.current.zoom);
      const conn: ConnectorBoardItem = {
        id: crypto.randomUUID(),
        kind: 'connector',
        from,
        to: { x: world.x, y: world.y },
        strokeColor,
        strokeWidth,
        arrowEnd: true,
        zIndex: nextZ(itemsRef.current),
        createdAt: new Date().toISOString(),
      };
      let current = conn;
      setDraftConnector(current);
      const onMove = (ev: MouseEvent) => {
        const pt = screenToWorld(viewportRef.current, ev.clientX - rect.left, ev.clientY - rect.top);
        const to = findNearestAnchorOnItems(pt.x, pt.y, itemsRef.current, 28 / viewportRef.current.zoom);
        current = { ...current, to };
        setDraftConnector(current);
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        setDraftConnector(null);
        commitItems([...itemsRef.current, current], true);
        setSelectedIds(new Set([current.id]));
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    if (activeTool === 'eraser') {
      const straightLineMode = e.shiftKey;
      const eraseRadius = (eraserSize / 2) / viewportRef.current.zoom;
      const baseItems = itemsRef.current;
      let prevPt = world;
      let workingItems = baseItems;
      let anyErased = false;
      const firstPass = eraseStrokesAlongSegment(workingItems, prevPt, prevPt, eraseRadius);
      if (firstPass.changed) {
        workingItems = firstPass.items;
        anyErased = true;
        setHistory((prev) => ({ ...prev, present: workingItems }));
      }
      const onMove = (ev: MouseEvent) => {
        const curPt = screenToWorld(viewportRef.current, ev.clientX - rect.left, ev.clientY - rect.top);
        if (straightLineMode) {
          const pass = eraseStrokesAlongSegment(baseItems, world, curPt, eraseRadius);
          workingItems = pass.items;
          anyErased = pass.changed;
          setHistory((prev) => ({ ...prev, present: workingItems }));
          setDraftStroke({
            id: 'draft-eraser-line',
            kind: 'stroke',
            tool: 'highlighter',
            points: [[world.x, world.y], [curPt.x, curPt.y]],
            color: '#94A3B8',
            strokeWidth: eraseRadius * 2,
            opacity: 0.28,
            zIndex: nextZ(baseItems),
            createdAt: '',
          });
          return;
        }
        const pass = eraseStrokesAlongSegment(workingItems, prevPt, curPt, eraseRadius);
        prevPt = curPt;
        if (pass.changed) {
          workingItems = pass.items;
          anyErased = true;
          setHistory((prev) => ({ ...prev, present: workingItems }));
        }
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (straightLineMode) {
          setDraftStroke(null);
        }
        if (anyErased) {
          editVersionRef.current += 1;
          setHistory((prev) => pushHistory({ ...prev, present: baseItems }, workingItems));
          setSaveState('dirty');
        }
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    if (activeTool === 'text') {
      const wasEditing = Boolean(editingNodeIdRef.current);
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT') && activeEl.closest('.sb-node')) {
        activeEl.blur();
      }
      e.preventDefault();
      if (wasEditing || editingNodeIdRef.current) {
        beginEditNode(null);
        return;
      }
      const preCreateItems = itemsRef.current;
      const txt: BoardItem = {
        id: crypto.randomUUID(),
        kind: 'text',
        x: world.x,
        y: world.y,
        w: Math.max(220, Math.min(800, Math.ceil(fontSize * 5))),
        h: Math.max(36, Math.ceil(fontSize * 1.4) + 12),
        text: '',
        fontSize,
        fontWeight: textStyle.fontWeight,
        fontStyle: textStyle.fontStyle,
        textDecoration: textStyle.textDecoration,
        fontFamily: textStyle.fontFamily,
        align: textStyle.align,
        color: strokeColor,
        ...(textStyle.strokeWidth > 0
          ? { strokeColor: textStyle.strokeColor, strokeWidth: textStyle.strokeWidth }
          : {}),
        showBackground: false,
        zIndex: nextZ(preCreateItems),
        createdAt: new Date().toISOString(),
      };
      draftTextIdRef.current = txt.id;
      commitItems([...preCreateItems, txt], false, false);
      setSelectedIds(new Set([txt.id]));
      beginEditNode(txt.id);
      editBaseItemsRef.current = preCreateItems;
      return;
    }

    if (activeTool === 'frame') {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT') && activeEl.closest('.sb-node')) {
        activeEl.blur();
      }
      e.preventDefault();
      let startW = world;
      let lastPt = world;
      let spaceReposition = false;
      activeShapeDrawingRef.current = true;
      let box: WorldBounds = {
        minX: startW.x,
        minY: startW.y,
        maxX: startW.x,
        maxY: startW.y,
        width: 0,
        height: 0,
      };
      setDraftFrame(box);
      const onFrameKeyDown = (ke: KeyboardEvent) => {
        if (ke.code === 'Space') {
          ke.preventDefault();
          spaceReposition = true;
        }
      };
      const onFrameKeyUp = (ke: KeyboardEvent) => {
        if (ke.code === 'Space') spaceReposition = false;
      };
      const onMove = (ev: MouseEvent) => {
        const cur = screenToWorld(viewportRef.current, ev.clientX - rect.left, ev.clientY - rect.top);
        if (spaceReposition) {
          const shiftX = cur.x - lastPt.x;
          const shiftY = cur.y - lastPt.y;
          startW = { x: startW.x + shiftX, y: startW.y + shiftY };
          box = {
            minX: box.minX + shiftX,
            minY: box.minY + shiftY,
            maxX: box.maxX + shiftX,
            maxY: box.maxY + shiftY,
            width: box.width,
            height: box.height,
          };
          lastPt = cur;
          setDraftFrame(box);
          return;
        }
        lastPt = cur;
        const rectBox = computeModifiedBoxDraw(startW, cur, {
          constrainAspect: ev.shiftKey,
          fromCenter: ev.altKey,
        });
        box = {
          minX: rectBox.x,
          minY: rectBox.y,
          maxX: rectBox.x + rectBox.w,
          maxY: rectBox.y + rectBox.h,
          width: rectBox.w,
          height: rectBox.h,
        };
        setDraftFrame(box);
      };
      const onUp = () => {
        activeShapeDrawingRef.current = false;
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        window.removeEventListener('keydown', onFrameKeyDown);
        window.removeEventListener('keyup', onFrameKeyUp);
        setDraftFrame(null);
        const hasDragSize = box.width >= 24 && box.height >= 24;
        const frame: FrameBoardItem = {
          id: crypto.randomUUID(),
          kind: 'frame',
          x: hasDragSize ? Math.round(box.minX) : Math.round(startW.x),
          y: hasDragSize ? Math.round(box.minY) : Math.round(startW.y),
          w: hasDragSize ? Math.round(box.width) : 480,
          h: hasDragSize ? Math.round(box.height) : 340,
          title: translate(locale, 'frameDefaultTitle'),
          backgroundColor: 'rgba(59, 130, 246, 0.06)',
          borderColor: '#3B82F6',
          zIndex: nextZ(itemsRef.current),
          createdAt: new Date().toISOString(),
        };
        commitItems([...itemsRef.current, frame], true);
        setSelectedIds(new Set([frame.id]));
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }
  };

  const handleNodePointerDown = useCallback((e: ReactMouseEvent, item: BoardItem) => {
    if (e.button !== 0 || spaceHeld || activeTool === 'hand') return;
    e.stopPropagation();

    if (activeTool === 'eraser') {
      return;
    }

    const matchesActiveTool =
      (activeTool === 'text' && item.kind === 'text')
      || (activeTool === 'sticky' && item.kind === 'sticky')
      || (activeTool === 'frame' && item.kind === 'frame')
      || (activeTool === 'line' && (item.kind === 'connector' || (item.kind === 'shape' && (item.shape === 'line' || item.shape === 'arrow' || item.shape === 'double-arrow'))))
      || (activeTool === 'rect' && item.kind === 'shape' && item.shape === 'rect')
      || (activeTool === 'ellipse' && item.kind === 'shape' && item.shape === 'ellipse');

    if (activeTool !== 'select' && !matchesActiveTool) return;

    let nextSelected: Set<string>;
    if (e.shiftKey) {
      nextSelected = new Set(selectedIds);
      if (nextSelected.has(item.id)) nextSelected.delete(item.id);
      else nextSelected.add(item.id);
    } else if (selectedIds.has(item.id)) {
      nextSelected = new Set(selectedIds);
    } else {
      nextSelected = new Set([item.id]);
    }
    setSelectedIds(nextSelected);

    if (item.locked) return;

    if (editingNodeIdRef.current && editingNodeIdRef.current !== item.id) {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT') && activeEl.closest('.sb-node')) {
        activeEl.blur();
      }
      beginEditNode(null);
    }

    const enterEditOnClick =
      (activeTool === 'text' && item.kind === 'text')
      || (activeTool === 'sticky' && item.kind === 'sticky');

    const baseItems = itemsRef.current;
    const dragIds = filterUnlockedSelectionIds(baseItems, nextSelected);
    // Moving a Region (frame) carries ONLY unlocked items assigned to that Region (frameId === item.id)
    if (item.kind === 'frame') {
      for (const candidate of baseItems) {
        if (candidate.id === item.id || candidate.locked || candidate.hidden) continue;
        if (candidate.frameId === item.id) {
          dragIds.add(candidate.id);
        }
      }
    }

    const movingItems = baseItems.filter((it) => dragIds.has(it.id));
    const staticItems = baseItems.filter((it) => !dragIds.has(it.id));
    const baseBounds = getCombinedBounds(movingItems);
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const onMove = (ev: MouseEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 3) {
        moved = true;
      }
      if (!moved) return;
      const rawDx = (ev.clientX - startX) / viewportRef.current.zoom;
      const rawDy = (ev.clientY - startY) / viewportRef.current.zoom;
      let { dx, dy } = constrainDragDeltaAxis(rawDx, rawDy, moved && ev.shiftKey);

      if (snapEnabled && baseBounds) {
        const shiftedBounds: WorldBounds = {
          minX: baseBounds.minX + dx,
          minY: baseBounds.minY + dy,
          maxX: baseBounds.maxX + dx,
          maxY: baseBounds.maxY + dy,
          width: baseBounds.width,
          height: baseBounds.height,
        };
        const snap = computeSnapDelta(shiftedBounds, staticItems, 8 / viewportRef.current.zoom);
        dx += snap.dx;
        dy += snap.dy;
        setSnapGuides(snap.guides);
      } else {
        setSnapGuides([]);
      }

      const next = baseItems.map((it) => (dragIds.has(it.id) ? moveItemBy(it, dx, dy) : it));
      setHistory((prev) => ({ ...prev, present: next }));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setSnapGuides([]);
      if (!moved && enterEditOnClick) {
        beginEditNode(item.id);
        return;
      }
      if (moved) {
        let finalItems = itemsRef.current;
        if (item.kind !== 'frame') {
          finalItems = finalItems.map((it) => {
            if (!dragIds.has(it.id) || it.kind === 'frame') return it;
            const cb = getItemBounds(it);
            const cx = (cb.minX + cb.maxX) / 2;
            const cy = (cb.minY + cb.maxY) / 2;
            const hostFrame = findContainingFrame(finalItems, cx, cy, it.id);
            if (hostFrame) {
              const nextZVal = Math.max(it.zIndex, hostFrame.zIndex + 1);
              return { ...it, frameId: hostFrame.id, zIndex: nextZVal } as BoardItem;
            }
            if (it.frameId) {
              return { ...it, frameId: null } as BoardItem;
            }
            return it;
          });
          setHistory((prev) => pushHistory({ ...prev, present: baseItems }, finalItems));
        } else {
          setHistory((prev) => pushHistory({ ...prev, present: baseItems }, finalItems));
        }
        setSaveState('dirty');
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [activeTool, commitItems, selectedIds, snapEnabled, spaceHeld]);

  const handleStartVectorResize = useCallback((
    e: ReactMouseEvent,
    item: ShapeBoardItem | StrokeBoardItem,
    handle: string,
  ) => {
    if (item.locked) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const baseItems = itemsRef.current;
    const origBounds = getItemBounds(item);
    const minSize = 16;

    const onMove = (ev: MouseEvent) => {
      const safeZoom = Math.max(0.05, viewportRef.current.zoom || 1);
      const dx = (ev.clientX - startX) / safeZoom;
      const dy = (ev.clientY - startY) / safeZoom;

      const box = computeModifiedResizeBox(
        {
          x: origBounds.minX,
          y: origBounds.minY,
          w: Math.max(1, origBounds.width),
          h: Math.max(1, origBounds.height),
        },
        handle,
        dx,
        dy,
        minSize,
        minSize,
        { keepAspect: ev.shiftKey, fromCenter: ev.altKey },
      );

      const next = baseItems.map((it) => {
        if (it.id !== item.id) return it;
        if (it.kind === 'shape') {
          return {
            ...it,
            x: box.x,
            y: box.y,
            w: box.w,
            h: box.h,
          };
        }
        if (it.kind === 'stroke') {
          const pad = Math.max(4, it.strokeWidth);
          const origInnerMinX = origBounds.minX + pad;
          const origInnerMinY = origBounds.minY + pad;
          const origInnerW = Math.max(1, origBounds.width - pad * 2);
          const origInnerH = Math.max(1, origBounds.height - pad * 2);
          const newInnerMinX = box.x + pad;
          const newInnerMinY = box.y + pad;
          const newInnerW = Math.max(4, box.w - pad * 2);
          const newInnerH = Math.max(4, box.h - pad * 2);
          return {
            ...it,
            points: it.points.map(([px, py]): [number, number] => [
              newInnerMinX + ((px - origInnerMinX) / origInnerW) * newInnerW,
              newInnerMinY + ((py - origInnerMinY) / origInnerH) * newInnerH,
            ]),
          };
        }
        return it;
      });
      setHistory((prev) => ({ ...prev, present: next }));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      const finalItems = itemsRef.current;
      setHistory((prev) => pushHistory({ ...prev, present: baseItems }, finalItems));
      setSaveState('dirty');
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, []);

  const handleStartLineHandleDrag = useCallback((
    e: ReactMouseEvent,
    item: ShapeBoardItem | ConnectorBoardItem,
    handle: 'start' | 'mid' | 'end',
  ) => {
    if (item.locked) return;
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const baseItems = itemsRef.current;
    const itemsMap = new Map(baseItems.map((it) => [it.id, it]));
    const origP1 = item.kind === 'shape'
      ? { x: item.x, y: item.y }
      : resolveAnchorPoint(item.from, itemsMap);
    const origP2 = item.kind === 'shape'
      ? { x: item.x + item.w, y: item.y + item.h }
      : resolveAnchorPoint(item.to, itemsMap);

    const onMove = (ev: MouseEvent) => {
      const rect = stageEl.getBoundingClientRect();
      const pt = screenToWorld(viewportRef.current, ev.clientX - rect.left, ev.clientY - rect.top);

      const next = baseItems.map((it) => {
        if (it.id !== item.id) return it;
        if (it.kind === 'shape') {
          let x1 = origP1.x;
          let y1 = origP1.y;
          let x2 = origP2.x;
          let y2 = origP2.y;
          let cp = item.controlPoint ?? null;

          if (handle === 'start') {
            x1 = pt.x;
            y1 = pt.y;
            if (ev.shiftKey) {
              const angle = Math.atan2(y1 - y2, x1 - x2);
              const snapped = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
              const dist = Math.hypot(x1 - x2, y1 - y2);
              x1 = x2 + Math.cos(snapped) * dist;
              y1 = y2 + Math.sin(snapped) * dist;
            }
          } else if (handle === 'end') {
            x2 = pt.x;
            y2 = pt.y;
            if (ev.shiftKey) {
              const angle = Math.atan2(y2 - y1, x2 - x1);
              const snapped = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
              const dist = Math.hypot(x2 - x1, y2 - y1);
              x2 = x1 + Math.cos(snapped) * dist;
              y2 = y1 + Math.sin(snapped) * dist;
            }
          } else {
            const chordMidX = (x1 + x2) / 2;
            const chordMidY = (y1 + y2) / 2;
            const snapThresh = 6 / Math.max(0.05, viewportRef.current.zoom || 1);
            if (Math.hypot(pt.x - chordMidX, pt.y - chordMidY) <= snapThresh) {
              cp = null;
            } else {
              cp = {
                x: 2 * pt.x - 0.5 * (x1 + x2),
                y: 2 * pt.y - 0.5 * (y1 + y2),
              };
            }
          }
          return {
            ...it,
            x: x1,
            y: y1,
            w: x2 - x1,
            h: y2 - y1,
            controlPoint: cp,
          };
        }

        if (it.kind === 'connector') {
          let nextFrom = it.from;
          let nextTo = it.to;
          let cp = item.controlPoint ?? null;
          if (handle === 'start') {
            nextFrom = { x: pt.x, y: pt.y };
          } else if (handle === 'end') {
            nextTo = { x: pt.x, y: pt.y };
          } else {
            const p1 = origP1;
            const p2 = origP2;
            const chordMidX = (p1.x + p2.x) / 2;
            const chordMidY = (p1.y + p2.y) / 2;
            const snapThresh = 6 / Math.max(0.05, viewportRef.current.zoom || 1);
            if (Math.hypot(pt.x - chordMidX, pt.y - chordMidY) <= snapThresh) {
              cp = null;
            } else {
              cp = {
                x: 2 * pt.x - 0.5 * (p1.x + p2.x),
                y: 2 * pt.y - 0.5 * (p1.y + p2.y),
              };
            }
          }
          return {
            ...it,
            from: nextFrom,
            to: nextTo,
            controlPoint: cp,
          };
        }

        return it;
      });
      setHistory((prev) => ({ ...prev, present: next }));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      const finalItems = itemsRef.current;
      setHistory((prev) => pushHistory({ ...prev, present: baseItems }, finalItems));
      setSaveState('dirty');
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, []);

  const handleResetLineCurve = useCallback((item: ShapeBoardItem | ConnectorBoardItem) => {
    if (item.locked) return;
    updateItem(item.id, { controlPoint: null }, true);
  }, [updateItem]);

  const handleStartResize = useCallback((e: ReactMouseEvent, item: BoardItem, handle: string) => {
    if (!('x' in item && 'y' in item && 'w' in item && 'h' in item)) return;
    if (!Number.isFinite(item.x) || !Number.isFinite(item.y) || !Number.isFinite(item.w) || !Number.isFinite(item.h)) {
      return;
    }
    const startX = e.clientX;
    const startY = e.clientY;
    const baseItems = itemsRef.current;
    const minW = item.kind === 'audio' ? 200 : 40;
    const minH = item.kind === 'audio' ? 56 : 40;
    const orig = {
      x: item.x,
      y: item.y,
      w: Math.max(minW, item.w),
      h: Math.max(minH, item.h),
    };
    const isCroppingThis = croppingId === item.id && item.kind === 'image';
    const origCrop = item.kind === 'image' ? (item.crop ?? { x: 0, y: 0, w: 1, h: 1 }) : null;

    const onMove = (ev: MouseEvent) => {
      const safeZoom = Math.max(0.05, Number.isFinite(viewportRef.current.zoom) ? viewportRef.current.zoom : 1);
      const dx = (ev.clientX - startX) / safeZoom;
      const dy = (ev.clientY - startY) / safeZoom;

      if (isCroppingThis && origCrop) {
        const normDx = (dx / Math.max(1, orig.w)) * origCrop.w;
        const normDy = (dy / Math.max(1, orig.h)) * origCrop.h;
        let nx = origCrop.x;
        let ny = origCrop.y;
        let nw = origCrop.w;
        let nh = origCrop.h;
        if (handle.includes('e')) nw = Math.max(0.1, Math.min(1 - nx, origCrop.w + normDx));
        if (handle.includes('s')) nh = Math.max(0.1, Math.min(1 - ny, origCrop.h + normDy));
        if (handle.includes('w')) {
          const clampedX = Math.max(0, Math.min(origCrop.x + origCrop.w - 0.1, origCrop.x + normDx));
          nw = origCrop.w - (clampedX - origCrop.x);
          nx = clampedX;
        }
        if (handle.includes('n')) {
          const clampedY = Math.max(0, Math.min(origCrop.y + origCrop.h - 0.1, origCrop.y + normDy));
          nh = origCrop.h - (clampedY - origCrop.y);
          ny = clampedY;
        }
        const next = baseItems.map((it) =>
          it.id === item.id ? { ...it, crop: { x: nx, y: ny, w: nw, h: nh } } : it,
        );
        setHistory((prev) => ({ ...prev, present: next }));
        return;
      }

      const keepRatio = (item.kind === 'image' || item.kind === 'video') ? !ev.shiftKey : ev.shiftKey;
      const ratio = Math.max(0.05, orig.w / Math.max(1, orig.h));
      const resized = computeModifiedResizeBox(orig, handle, dx, dy, minW, minH, {
        keepAspect: keepRatio,
        fromCenter: ev.altKey,
      });
      let x = resized.x;
      let y = resized.y;
      let w = resized.w;
      let h = resized.h;

      if (snapEnabled) {
        const otherItems = baseItems.filter((it) => it.id !== item.id && !it.hidden);
        const snap = computeResizeSnap(
          { minX: x, minY: y, maxX: x + w, maxY: y + h, width: w, height: h },
          {
            left: handle.includes('w'),
            right: handle.includes('e'),
            top: handle.includes('n'),
            bottom: handle.includes('s'),
          },
          otherItems,
          10 / safeZoom,
          minW,
        );
        x = snap.bounds.minX;
        y = snap.bounds.minY;
        w = Math.max(minW, snap.bounds.width);
        h = Math.max(minH, snap.bounds.height);
        if (keepRatio) {
          h = Math.max(minH, w / ratio);
          if (handle.includes('n')) y = snap.bounds.maxY - h;
        }
        setSnapGuides(snap.guides);
      } else {
        setSnapGuides([]);
      }

      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
        return;
      }

      const next = baseItems.map((it) => (it.id === item.id ? { ...it, x, y, w, h } : it));
      setHistory((prev) => ({ ...prev, present: next }));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setSnapGuides([]);
      const finalItems = itemsRef.current;
      setHistory((prev) => pushHistory({ ...prev, present: baseItems }, finalItems));
      setSaveState('dirty');
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [croppingId, snapEnabled]);

  const handleStartLibraryAssetDrag = useCallback((
    asset: AssetSummary,
    startEvent: ReactMouseEvent<HTMLButtonElement>,
    onDragStarted: () => void,
  ) => {
    if (!boardDoc) return;
    const startX = startEvent.clientX;
    const startY = startEvent.clientY;
    let dragging = false;
    let lastDropWorld: { x: number; y: number } | null = null;

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onBlur);
      draggingLibraryAssetRef.current = null;
      setDragPreview(null);
      setSnapGuides([]);
    };

    const updatePlacement = (clientX: number, clientY: number) => {
      const stageEl = stageRef.current;
      if (!stageEl) {
        lastDropWorld = null;
        setDragPreview(null);
        setSnapGuides([]);
        return;
      }
      const rect = stageEl.getBoundingClientRect();
      const insideStage = clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
      const overDrawer = Boolean(document.elementFromPoint(clientX, clientY)?.closest('.sb-drawer'));
      if (!insideStage || overDrawer) {
        lastDropWorld = null;
        setDragPreview(null);
        setSnapGuides([]);
        return;
      }
      const world = screenToWorld(viewportRef.current, clientX - rect.left, clientY - rect.top);
      const snapped = computeSnappedDropPlacement({
        origin: world,
        otherItems: itemsRef.current,
        thresholdWorld: 8 / viewportRef.current.zoom,
        snapEnabled,
        asset,
      });
      lastDropWorld = snapped.world;
      setSnapGuides(snapped.guides);
      setDragPreview({ world: snapped.world, asset, externalCount: 0 });
    };

    const onMove = (ev: MouseEvent) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) <= 4) return;
        dragging = true;
        draggingLibraryAssetRef.current = asset;
        onDragStarted();
        window.getSelection()?.removeAllRanges();
      }
      updatePlacement(ev.clientX, ev.clientY);
    };

    const onUp = (ev: MouseEvent) => {
      if (dragging) updatePlacement(ev.clientX, ev.clientY);
      const dropWorld = lastDropWorld;
      cleanup();
      if (dragging && dropWorld !== null) {
        insertLinkedAssets([asset], dropWorld);
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        dragging = false;
        lastDropWorld = null;
        cleanup();
      }
    };

    const onBlur = () => {
      dragging = false;
      lastDropWorld = null;
      cleanup();
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onBlur);
  }, [boardDoc, insertLinkedAssets, snapEnabled]);

  const handleDrop = (e: ReactDragEvent) => {
    setDragPreview(null);
    setSnapGuides([]);
    const draggingAsset = draggingLibraryAssetRef.current;
    draggingLibraryAssetRef.current = null;
    if (!stageRef.current || !boardDoc) return;
    e.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    const world = screenToWorld(viewportRef.current, e.clientX - rect.left, e.clientY - rect.top);
    const assetJson = e.dataTransfer.getData('application/x-serpentboard-asset');
    if (assetJson) {
      try {
        const asset = JSON.parse(assetJson) as AssetSummary;
        const snapped = computeSnappedDropPlacement({
          origin: world,
          otherItems: itemsRef.current,
          thresholdWorld: 8 / viewportRef.current.zoom,
          snapEnabled,
          asset,
        });
        insertLinkedAssets([asset], snapped.world);
        return;
      } catch {
        // Ignore invalid payload
      }
    }
    if (draggingAsset && e.dataTransfer.files.length === 0) {
      const snapped = computeSnappedDropPlacement({
        origin: world,
        otherItems: itemsRef.current,
        thresholdWorld: 8 / viewportRef.current.zoom,
        snapEnabled,
        asset: draggingAsset,
      });
      insertLinkedAssets([draggingAsset], snapped.world);
      return;
    }
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      const snapped = computeSnappedDropPlacement({
        origin: world,
        otherItems: itemsRef.current,
        thresholdWorld: 8 / viewportRef.current.zoom,
        snapEnabled,
        externalCount: files.length,
      });
      void insertExternalFiles(files, snapped.world);
    }
  };

  const handleExport = async (options: ExportOptions) => {
    let targetItems = items;
    let bounds: WorldBounds | null | undefined;
    if (options.scope === 'selection' && selectedIds.size > 0) {
      targetItems = items.filter((it) => selectedIds.has(it.id));
      bounds = getCombinedBounds(targetItems);
    } else if (options.scope === 'frame' && options.frameId) {
      const frame = items.find((it) => it.id === options.frameId && it.kind === 'frame');
      if (frame) {
        bounds = getItemBounds(frame);
        targetItems = items.filter((it) => rectsIntersect(bounds!, getItemBounds(it)));
      }
    }

    const bgColor = theme === 'light' ? '#f5f6f8' : '#1b1d22';
    const baseName = (boardDoc?.title || 'SerpentBoard').replace(/\.serpboard$/iu, '');
    const fileName = `${baseName}.${options.format}`;

    if (options.format === 'svg') {
      const svg = exportBoardToSvgString({ items: targetItems, bounds, backgroundColor: bgColor });
      if (options.destination === 'download') {
        const blob = new Blob([svg], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const base64 = btoa(unescape(encodeURIComponent(svg)));
        await hostBridge.invokeCommand(
          'board.export-to-library',
          {
            dataBase64: base64,
            fileName,
            targetFolderId: options.targetFolderId ?? null,
          },
          120_000,
        );
      }
      showToast(translate(locale, 'exportSuccess'));
      return;
    }

    const canvas = await renderBoardToCanvas({
      items: targetItems,
      bounds,
      scale: options.scale,
      backgroundColor: bgColor,
      imageElements: imageElsRef.current,
      videoElements: videoElsRef.current,
      resolveImageSrc: (imgItem) => (
        imgItem.source.kind === 'embedded'
          ? embeddedBlobsRef.current[imgItem.source.attachmentId]?.blobUrl
          : hostBridge.buildLibraryMediaUrl('source', imgItem.source.assetId)
      ),
    });
    const mime = options.format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const dataUrl = canvas.toDataURL(mime, 0.92);
    if (options.destination === 'download') {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = fileName;
      a.click();
    } else {
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      await hostBridge.invokeCommand(
        'board.export-to-library',
        {
          dataBase64: base64,
          fileName,
          targetFolderId: options.targetFolderId ?? null,
        },
        120_000,
      );
    }
    showToast(translate(locale, 'exportSuccess'));
  };

  const selectedItems = useMemo(
    () => items.filter((it) => selectedIds.has(it.id)),
    [items, selectedIds],
  );
  const singleMediaItem = useMemo(() => {
    if (selectedItems.length !== 1) return null;
    const first = selectedItems[0];
    if (!first || (first.kind !== 'image' && first.kind !== 'video' && first.kind !== 'audio')) return null;
    return first;
  }, [selectedItems]);

  const singleLinkedAsset = useMemo(() => {
    if (!singleMediaItem || singleMediaItem.source.kind !== 'asset') return null;
    return linkedAssets[singleMediaItem.source.assetId] ?? null;
  }, [linkedAssets, singleMediaItem]);

  const singleEmbeddedItem = useMemo(() => {
    if (!singleMediaItem || singleMediaItem.source.kind !== 'embedded') return null;
    return singleMediaItem;
  }, [singleMediaItem]);

  const visibleMediaWorld = useMemo<WorldBounds>(() => {
    const marginWorld = 400 / Math.max(0.1, viewport.zoom);
    const minX = -viewport.x / viewport.zoom - marginWorld;
    const minY = -viewport.y / viewport.zoom - marginWorld;
    const width = stageSize.width / Math.max(0.1, viewport.zoom) + marginWorld * 2;
    const height = stageSize.height / Math.max(0.1, viewport.zoom) + marginWorld * 2;
    return {
      minX,
      minY,
      maxX: minX + width,
      maxY: minY + height,
      width,
      height,
    };
  }, [stageSize.height, stageSize.width, viewport.x, viewport.y, viewport.zoom]);

  const frames = useMemo(
    () => items.filter((it): it is FrameBoardItem => it.kind === 'frame'),
    [items],
  );
  const mediaItems = useMemo(
    () => items.filter((it): it is ImageBoardItem | VideoBoardItem | AudioBoardItem => {
      if (it.hidden || (it.kind !== 'image' && it.kind !== 'video' && it.kind !== 'audio')) return false;
      if (selectedIds.has(it.id)) return true;
      return rectsIntersect(visibleMediaWorld, getItemBounds(it));
    }),
    [items, selectedIds, visibleMediaWorld],
  );
  const annotationItems = useMemo(
    () => items.filter((it) => it.kind === 'sticky' || it.kind === 'text' || it.kind === 'pin' || it.kind === 'swatch' || it.kind === 'frame'),
    [items],
  );

  const isSidebarMode = mountInfo?.viewType !== 'format-viewer';

  const commandPaletteActions = useMemo<CommandPaletteAction[]>(() => [
    {
      id: 'open-library',
      label: translate(locale, 'toggleLibraryDrawer'),
      icon: 'library',
      run: () => setLibraryDrawerOpen((v) => !v),
    },
    {
      id: 'toggle-hide-ui',
      label: translate(locale, hideUi ? 'showUi' : 'hideUi'),
      icon: hideUi ? 'eye' : 'eye-off',
      run: () => setHideUi((v) => !v),
    },
    {
      id: 'save-board',
      label: translate(locale, 'saveNow'),
      shortcut: '⌘S',
      icon: 'save',
      run: () => void saveBoard(),
    },
    {
      id: 'export-board',
      label: translate(locale, 'exportBoard'),
      icon: 'export',
      run: () => setExportModalOpen(true),
    },
    {
      id: 'fit-all',
      label: translate(locale, 'fitAll'),
      shortcut: '⇧1',
      icon: 'search',
      run: () => {
        const b = getCombinedBounds(itemsRef.current);
        if (b) setViewport(fitBoundsInViewport(b, stageSize.width, stageSize.height));
      },
    },
    {
      id: 'zoom-100',
      label: translate(locale, 'resetZoom'),
      shortcut: '⌘0',
      icon: 'reset-ratio',
      run: () => setViewport((vp) => zoomAtScreenPoint(vp, 1, stageSize.width / 2, stageSize.height / 2)),
    },
    {
      id: 'toggle-grid',
      label: translate(locale, 'gridDots'),
      icon: 'grid-dots',
      run: () => {
        if (!boardDocRef.current) return;
        const order: Array<'dots' | 'grid' | 'none'> = ['dots', 'grid', 'none'];
        const next = order[(order.indexOf(boardDocRef.current.background.pattern) + 1) % order.length]!;
        setBoardDoc({ ...boardDocRef.current, background: { ...boardDocRef.current.background, pattern: next } });
        setSaveState('dirty');
      },
    },
    {
      id: 'toggle-snap',
      label: translate(locale, 'snapGuides'),
      icon: 'magnet',
      run: () => setSnapEnabled((v) => !v),
    },
    {
      id: 'toggle-host-sidebars',
      label: translate(locale, 'toggleHostSidebars'),
      shortcut: IS_MAC ? '⌘B' : 'Ctrl+B',
      icon: 'side-panels',
      run: () => hostBridge.toggleHostSidePanels(),
    },
    {
      id: 'tool-line',
      label: translate(locale, 'toolLine'),
      icon: 'line',
      run: () => selectTool('line'),
    },
    {
      id: 'tool-text',
      label: translate(locale, 'toolText'),
      icon: 'text',
      run: () => selectTool('text'),
    },
    {
      id: 'tool-frame',
      label: translate(locale, 'toolFrame'),
      icon: 'frame',
      run: () => selectTool('frame'),
    },
  ], [hideUi, locale, saveBoard, selectTool, stageSize.height, stageSize.width]);

  const contextMenuEntries = useMemo<ContextMenuEntry[]>(() => {
    if (!contextMenu || !boardDoc) return [];
    const activeIds = contextMenu.nodeId && !selectedIds.has(contextMenu.nodeId)
      ? new Set([contextMenu.nodeId])
      : selectedIds;
    const sel = items.filter((it) => activeIds.has(it.id));

    if (sel.length > 0) {
      const entries: ContextMenuEntry[] = [];
      if (sel.length >= 2) {
        entries.push(
          {
            id: 'ctx-grid',
            label: translate(locale, 'autoArrangeGrid'),
            icon: 'grid-arrange',
            onSelect: () => commitItems(arrangeItemsAuto(items, activeIds, 'grid'), true),
          },
          {
            id: 'ctx-masonry',
            label: translate(locale, 'autoArrangeMasonry'),
            icon: 'masonry',
            onSelect: () => commitItems(arrangeItemsAuto(items, activeIds, 'masonry'), true),
          },
          {
            id: 'ctx-create-region',
            label: translate(locale, 'createRegion'),
            shortcut: IS_MAC ? '⌥G' : 'Alt+G',
            icon: 'frame',
            onSelect: () => createRegionFromSelection(activeIds),
          },
          { id: 'sep-arrange', kind: 'separator' },
          {
            id: 'ctx-align-row',
            kind: 'custom',
            render: () => (
              <div className="sb-ctx-align-row" title={translate(locale, 'alignGroupLabel')}>
                <button className="sb-icon-btn sb-icon-btn--sm" onClick={() => { commitItems(alignItems(items, activeIds, 'left'), true); setContextMenu(null); }} title={translate(locale, 'alignLeft')} type="button"><SbIcon name="align-left" size={14} /></button>
                <button className="sb-icon-btn sb-icon-btn--sm" onClick={() => { commitItems(alignItems(items, activeIds, 'center'), true); setContextMenu(null); }} title={translate(locale, 'alignCenter')} type="button"><SbIcon name="align-center" size={14} /></button>
                <button className="sb-icon-btn sb-icon-btn--sm" onClick={() => { commitItems(alignItems(items, activeIds, 'right'), true); setContextMenu(null); }} title={translate(locale, 'alignRight')} type="button"><SbIcon name="align-right" size={14} /></button>
                <button className="sb-icon-btn sb-icon-btn--sm" onClick={() => { commitItems(alignItems(items, activeIds, 'top'), true); setContextMenu(null); }} title={translate(locale, 'alignTop')} type="button"><SbIcon name="align-top" size={14} /></button>
                <button className="sb-icon-btn sb-icon-btn--sm" onClick={() => { commitItems(alignItems(items, activeIds, 'middle'), true); setContextMenu(null); }} title={translate(locale, 'alignMiddle')} type="button"><SbIcon name="align-middle" size={14} /></button>
                <button className="sb-icon-btn sb-icon-btn--sm" onClick={() => { commitItems(alignItems(items, activeIds, 'bottom'), true); setContextMenu(null); }} title={translate(locale, 'alignBottom')} type="button"><SbIcon name="align-bottom" size={14} /></button>
              </div>
            ),
          },
          { id: 'sep-align', kind: 'separator' },
        );
      }

      if (sel.length === 1) {
        const single = sel[0]!;
        if (single.kind === 'image') {
          entries.push(
            {
              id: 'ctx-palette',
              label: translate(locale, 'extractPalette'),
              icon: 'palette',
              onSelect: () => handleExtractPalette(single.id),
            },
            {
              id: 'ctx-crop',
              label: translate(locale, croppingId === single.id ? 'resetCrop' : 'cropImage'),
              icon: 'crop',
              onSelect: () => setCroppingId((cur) => (cur === single.id ? null : single.id)),
            },
          );
          if (single.naturalWidth && single.naturalHeight) {
            entries.push({
              id: 'ctx-reset-ratio',
              label: translate(locale, 'resetTransform'),
              icon: 'reset-ratio',
              onSelect: () => {
                const nw = single.naturalWidth!;
                const nh = single.naturalHeight!;
                updateItem(single.id, { h: Math.round((single.w * nh) / Math.max(1, nw)), rotation: 0, flipX: false, flipY: false }, true);
              },
            });
          }
        }
        if ((single.kind === 'image' || single.kind === 'video' || single.kind === 'audio') && single.source.kind === 'asset') {
          const assetId = single.source.assetId;
          entries.push(
            {
              id: 'ctx-locate',
              label: translate(locale, 'revealInLibrary'),
              icon: 'search',
              onSelect: () => void hostBridge.invokeCommand('board.reveal-asset', { assetId, openViewer: false }),
            },
            {
              id: 'ctx-view',
              label: translate(locale, 'openInViewer'),
              icon: 'eye',
              onSelect: () => void hostBridge.invokeCommand('board.reveal-asset', { assetId, openViewer: true }),
            },
          );
        }
        if ((single.kind === 'image' || single.kind === 'video' || single.kind === 'audio') && single.source.kind === 'embedded') {
          entries.push({
            id: 'ctx-embed-save',
            label: translate(locale, 'saveToLibrary'),
            icon: 'library',
            onSelect: () => void handleSaveEmbeddedToLibrary(single),
          });
        }
        if (entries.length > 0) entries.push({ id: 'sep-single', kind: 'separator' });
      }

      const allLocked = sel.every((it) => it.locked);
      const hasUnlocked = sel.some((it) => !it.locked);
      entries.push(
        {
          id: 'ctx-front',
          label: translate(locale, 'bringToFront'),
          icon: 'bring-front',
          onSelect: () => commitItems(reorderZIndex(items, activeIds, 'front'), true),
        },
        {
          id: 'ctx-back',
          label: translate(locale, 'sendToBack'),
          icon: 'send-back',
          onSelect: () => commitItems(reorderZIndex(items, activeIds, 'back'), true),
        },
        {
          id: 'ctx-lock',
          label: translate(locale, allLocked ? 'unlockLabel' : 'lockLabel'),
          icon: allLocked ? 'unlock' : 'lock',
          onSelect: () => commitItems(items.map((it) => (activeIds.has(it.id) ? { ...it, locked: !allLocked } : it)), true),
        },
        ...(hasUnlocked
          ? [
              { id: 'sep-del', kind: 'separator' as const },
              {
                id: 'ctx-delete',
                label: translate(locale, 'deleteLabel'),
                icon: 'trash' as const,
                danger: true,
                onSelect: () => {
                  const remaining = items.filter((it) => !activeIds.has(it.id) || it.locked);
                  if (remaining.length !== items.length) {
                    commitItems(remaining, true);
                  }
                  setSelectedIds(new Set());
                },
              },
            ]
          : []),
      );
      return entries;
    }

    const menuPasteWorld = contextMenu.world;
    return [
      {
        id: 'ctx-paste',
        label: translate(locale, 'pasteAction'),
        shortcut: IS_MAC ? '⌘V' : 'Ctrl+V',
        icon: 'library',
        onSelect: () => {
          void hostBridge
            .invokeCommand<{
              assets: AssetSummary[];
              externalFiles?: Array<{ fileName: string; mimeType: string; base64?: string; dataBase64?: string }>;
            }>('board.paste-clipboard')
            .then(async (clip) => {
              const sig = (clip.assets ?? []).map((a) => a.assetId).sort().join(',') || null;
              const internal = internalClipboardRef.current;
              if (internal && internal.items.length > 0 && (sig === internal.serpentSigAtCopy || Date.now() - internal.copiedAt < 1500)) {
                pasteInternalClipboard(menuPasteWorld);
                return;
              }
              if (clip.assets && clip.assets.length > 0) {
                insertLinkedAssets(clip.assets, menuPasteWorld);
                showToast(translate(locale, 'pasteAssetsToast', { count: clip.assets.length }));
              } else {
                const converted = externalClipboardFilesToFiles(clip.externalFiles);
                if (converted.length > 0) {
                  await insertExternalFiles(converted, menuPasteWorld);
                } else {
                  pasteInternalClipboard(menuPasteWorld);
                }
              }
            })
            .catch(() => {
              pasteInternalClipboard(menuPasteWorld);
            });
        },
      },
      {
        id: 'ctx-cmd',
        label: translate(locale, 'tabCommandTitle'),
        icon: 'command',
        onSelect: () => setCommandPaletteOpen(true),
      },
      { id: 'sep-view', kind: 'separator' },
      {
        id: 'ctx-fit',
        label: translate(locale, 'fitAll'),
        icon: 'search',
        onSelect: () => {
          const b = getCombinedBounds(items);
          if (b) setViewport(fitBoundsInViewport(b, stageSize.width, stageSize.height));
        },
      },
      {
        id: 'ctx-100',
        label: translate(locale, 'resetZoom'),
        icon: 'reset-ratio',
        onSelect: () => setViewport((vp) => zoomAtScreenPoint(vp, 1, stageSize.width / 2, stageSize.height / 2)),
      },
      { id: 'sep-export', kind: 'separator' },
      {
        id: 'ctx-export',
        label: translate(locale, 'exportBoard'),
        icon: 'export',
        onSelect: () => setExportModalOpen(true),
      },
      { id: 'sep-sidebar', kind: 'separator' as const },
      {
        id: 'ctx-toggle-host-sidebars',
        icon: 'side-panels' as const,
        label: translate(locale, 'toggleHostSidebars'),
        shortcut: IS_MAC ? '⌘B' : 'Ctrl+B',
        onSelect: () => hostBridge.toggleHostSidePanels(),
      },
    ];
  }, [
    boardDoc,
    commitItems,
    contextMenu,
    croppingId,
    handleExtractPalette,
    handleSaveEmbeddedToLibrary,
    insertExternalFiles,
    insertLinkedAssets,
    items,
    locale,
    pasteInternalClipboard,
    selectedIds,
    showToast,
    stageSize.height,
    stageSize.width,
    updateItem,
  ]);

  return (
    <div className="sb-root">
      <header className="sb-topbar">
        <div className="sb-topbar-left">
          {isSidebarMode && (
            <button
              aria-label={translate(locale, 'toggleSidebar')}
              className={`sb-icon-btn${sidebarOpen ? ' is-active' : ''}`}
              onClick={() => setSidebarOpen((v) => !v)}
              title={translate(locale, 'toggleSidebar')}
              type="button"
            >
              <SbIcon name="sidebar" size={15} />
            </button>
          )}
          {(boardDoc || !isSidebarMode) && (
            <span className="sb-brand" title={boardDoc?.title ?? translate(locale, 'appName')}>
              {boardDoc?.title ?? translate(locale, 'appName')}
            </span>
          )}
          {boardDoc && (
            <>
              <span className={`sb-save-status is-${saveState}`}>
                {saveState === 'saving'
                  ? translate(locale, 'saving')
                  : saveState === 'dirty'
                    ? translate(locale, 'unsaved')
                    : saveState === 'error'
                      ? translate(locale, 'saveFailed')
                      : translate(locale, 'saved')}
              </span>
              <button
                aria-label={translate(locale, 'saveNow')}
                className={`sb-mini-btn${saveState === 'dirty' || saveState === 'error' ? ' is-active' : ''}`}
                disabled={saveState === 'saving'}
                onClick={() => void saveBoard()}
                title={translate(locale, 'saveNow')}
                type="button"
              >
                <SbIcon name="save" size={14} />
                <span>{translate(locale, 'saveShort')}</span>
              </button>
            </>
          )}
        </div>

        <div className="sb-topbar-center">
          {boardDoc && (
            <>
              <button
                aria-label={translate(locale, 'undo')}
                className="sb-icon-btn"
                disabled={history.past.length === 0}
                onClick={() => {
                  setHistory((prev) => undoHistory(prev));
                  setSaveState('dirty');
                }}
                title={translate(locale, 'undo')}
                type="button"
              >
                <SbIcon name="undo" size={15} />
              </button>
              <button
                aria-label={translate(locale, 'redo')}
                className="sb-icon-btn"
                disabled={history.future.length === 0}
                onClick={() => {
                  setHistory((prev) => redoHistory(prev));
                  setSaveState('dirty');
                }}
                title={translate(locale, 'redo')}
                type="button"
              >
                <SbIcon name="redo" size={15} />
              </button>
              <span className="sb-sep" />
              <button
                className="sb-mini-btn sb-zoom-btn"
                onClick={() => {
                  const b = getCombinedBounds(items);
                  if (b) setViewport(fitBoundsInViewport(b, stageSize.width, stageSize.height));
                }}
                title={translate(locale, 'fitAll')}
                type="button"
              >
                {Math.round(viewport.zoom * 100)}%
              </button>
              <button
                aria-label={translate(locale, 'snapGuides')}
                className={`sb-icon-btn${snapEnabled ? ' is-active' : ''}`}
                onClick={() => setSnapEnabled((v) => !v)}
                title={translate(locale, 'snapGuides')}
                type="button"
              >
                <SbIcon name="magnet" size={15} />
              </button>
              <button
                aria-label={
                  boardDoc.background.pattern === 'dots'
                    ? translate(locale, 'gridDots')
                    : boardDoc.background.pattern === 'grid'
                      ? translate(locale, 'gridLines')
                      : translate(locale, 'gridNone')
                }
                className="sb-icon-btn"
                onClick={() => {
                  if (!boardDoc) return;
                  const order: Array<'dots' | 'grid' | 'none'> = ['dots', 'grid', 'none'];
                  const next = order[(order.indexOf(boardDoc.background.pattern) + 1) % order.length]!;
                  setBoardDoc({ ...boardDoc, background: { ...boardDoc.background, pattern: next } });
                  setSaveState('dirty');
                }}
                title={
                  boardDoc.background.pattern === 'dots'
                    ? translate(locale, 'gridDots')
                    : boardDoc.background.pattern === 'grid'
                      ? translate(locale, 'gridLines')
                      : translate(locale, 'gridNone')
                }
                type="button"
              >
                <SbIcon
                  name={
                    boardDoc.background.pattern === 'dots'
                      ? 'grid-dots'
                      : boardDoc.background.pattern === 'grid'
                        ? 'grid-lines'
                        : 'grid-none'
                  }
                  size={15}
                />
              </button>
              <button
                aria-label={translate(locale, 'tabCommandTitle')}
                className={`sb-mini-btn sb-cmd-trigger${commandPaletteOpen ? ' is-active' : ''}`}
                onClick={() => setCommandPaletteOpen((v) => !v)}
                title={translate(locale, 'tabCommandTitle')}
                type="button"
              >
                <SbIcon name="command" size={14} />
                <kbd className="sb-kbd">Tab</kbd>
              </button>
              <button
                aria-label={translate(locale, hideUi ? 'showUi' : 'hideUi')}
                className={`sb-icon-btn${hideUi ? ' is-active' : ''}`}
                onClick={() => setHideUi((v) => !v)}
                title={translate(locale, hideUi ? 'showUi' : 'hideUi')}
                type="button"
              >
                <SbIcon name={hideUi ? 'eye-off' : 'eye'} size={15} />
              </button>
            </>
          )}
        </div>

        <div className="sb-topbar-right">
          {boardDoc && (
            <button
              className={`sb-mini-btn${libraryDrawerOpen ? ' is-active' : ''}`}
              onClick={() => {
                setHideUi(false);
                setLibraryDrawerOpen((v) => !v);
              }}
              title={translate(locale, 'toggleLibraryDrawer')}
              type="button"
            >
              <SbIcon name="library" size={14} />
              <span>{translate(locale, 'toggleLibraryDrawer')}</span>
            </button>
          )}
        </div>
      </header>

      <div className="sb-body">
        {isSidebarMode && sidebarOpen && !hideUi && (
          <BoardSidebarHub
            activeBoardId={activeBoardAsset?.assetId ?? null}
            boards={boards}
            defaultFolderId={mountInfo?.state?.activeFolderId ?? null}
            folders={folders}
            locale={locale}
            onBoardCreated={(board) => {
              void refreshBoardsList();
              requestOpenBoard(board.assetId);
            }}
            onClose={() => setSidebarOpen(false)}
            onSelectBoard={(board) => requestOpenBoard(board.assetId)}
          />
        )}

        <main
          className={`sb-stage is-pattern-${boardDoc?.background.pattern ?? 'dots'} is-tool-${activeTool}${isDrawingTool ? ' is-drawing-tool' : ''}${spaceHeld || activeTool === 'hand' ? ' is-panning' : ''}`}
          onContextMenu={(e) => {
            if (!boardDoc || !stageRef.current) return;
            e.preventDefault();
            const rect = stageRef.current.getBoundingClientRect();
            const world = screenToWorld(viewportRef.current, e.clientX - rect.left, e.clientY - rect.top);
            const targetEl = (e.target as HTMLElement | null)?.closest('[data-node-id]');
            const nodeId = targetEl?.getAttribute('data-node-id') ?? null;
            if (nodeId && !selectedIds.has(nodeId)) {
              setSelectedIds(new Set([nodeId]));
            }
            setContextMenu({ x: e.clientX, y: e.clientY, world, nodeId });
          }}
          onDragLeave={(e) => {
            const related = e.relatedTarget as Node | null;
            if (!related || !e.currentTarget.contains(related)) {
              setDragPreview(null);
              setSnapGuides([]);
            }
          }}
          onDragOver={(e) => {
            if (!boardDoc || !stageRef.current) return;
            e.preventDefault();
            const rect = stageRef.current.getBoundingClientRect();
            const world = screenToWorld(viewportRef.current, e.clientX - rect.left, e.clientY - rect.top);
            const asset = draggingLibraryAssetRef.current;
            let externalCount = 0;
            if (!asset && e.dataTransfer.types.includes('Files')) {
              const itemsList = Array.from(e.dataTransfer.items ?? []).filter((it) => it.kind === 'file');
              externalCount = Math.max(1, itemsList.length);
            }
            if (asset || externalCount > 0) {
              const snapped = computeSnappedDropPlacement({
                origin: world,
                otherItems: itemsRef.current,
                thresholdWorld: 8 / viewportRef.current.zoom,
                snapEnabled,
                asset,
                externalCount,
              });
              setSnapGuides(snapped.guides);
              setDragPreview({ world: snapped.world, asset, externalCount });
            }
          }}
          onDrop={handleDrop}
          onMouseDown={handleStageMouseDown}
          onMouseLeave={() => {
            pointerStagePosRef.current = null;
            setHoverWorldPos(null);
          }}
          onMouseMove={(e) => {
            if (!stageRef.current) return;
            const rect = stageRef.current.getBoundingClientRect();
            const sx = e.clientX - rect.left;
            const sy = e.clientY - rect.top;
            pointerStagePosRef.current = { x: sx, y: sy };
            if (e.shiftKey && !shiftHeld) setShiftHeld(true);
            else if (!e.shiftKey && shiftHeld) setShiftHeld(false);
            if (
              e.shiftKey
              && (activeTool === 'pen' || activeTool === 'highlighter')
              && lastBrushAnchorRef.current?.tool === activeTool
            ) {
              setHoverWorldPos(screenToWorld(viewportRef.current, sx, sy));
            } else if (hoverWorldPos !== null) {
              setHoverWorldPos(null);
            }
          }}
          ref={stageRef}
          style={(() => {
            let gridWorldStep = 24;
            while (gridWorldStep * viewport.zoom < 14 && gridWorldStep < 1536) {
              gridWorldStep *= 2;
            }
            while (gridWorldStep * viewport.zoom > 56 && gridWorldStep > 6) {
              gridWorldStep /= 2;
            }
            const scaledGridSize = gridWorldStep * viewport.zoom;
            let stageCursor: string | undefined;
            if (!spaceHeld && activeTool !== 'hand') {
              if (activeTool === 'pen') {
                stageCursor = buildCircleCursor(strokeWidth * viewport.zoom, 'pen', strokeColor);
              } else if (activeTool === 'highlighter') {
                stageCursor = buildCircleCursor(
                  Math.max(12, strokeWidth * 3) * viewport.zoom,
                  'highlighter',
                  strokeColor,
                );
              } else if (activeTool === 'eraser') {
                stageCursor = buildCircleCursor(eraserSize, 'eraser');
              }
            }
            return {
              backgroundPosition: `${viewport.x}px ${viewport.y}px`,
              backgroundSize: `${scaledGridSize}px ${scaledGridSize}px`,
              ...(stageCursor ? { cursor: stageCursor } : {}),
            };
          })()}
        >
          {loadingBoard ? (
            <div className="sb-empty-stage">{translate(locale, 'loadingBoard')}</div>
          ) : !boardDoc ? (
            <div className="sb-empty-stage">{translate(locale, 'openBoardHint')}</div>
          ) : (
            <>
              <div
                className="sb-world"
                style={{
                  transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
                  '--sb-zoom': viewport.zoom,
                } as CSSProperties}
              >
                <AnnotationNodes
                  editingId={editingNodeId}
                  items={annotationItems}
                  locale={locale}
                  onChangeEditingId={beginEditNode}
                  onCopyColor={(hex) => {
                    void navigator.clipboard?.writeText(hex).catch(() => undefined);
                    setStrokeColor(hex);
                    showToast(translate(locale, 'pickedColorToast', { color: hex }));
                  }}
                  onPointerDownNode={handleNodePointerDown}
                  onStartResize={handleStartResize}
                  onUpdateItem={(id, patch, commit) => updateItem(id, patch, commit)}
                  selectedIds={selectedIds}
                />

                {mediaItems.map((item) => {
                  const linked = item.source.kind === 'asset' ? linkedAssets[item.source.assetId] : undefined;
                  const isAudio = item.kind === 'audio' || (item.kind === 'image' && linked?.mediaType === 'audio');
                  const isGif = item.kind === 'image' && isGifMediaItem(item, linked);
                  const gifPlaying = isGif && item.autoPlay !== false;
                  const mediaKind = isAudio || item.kind === 'video' || gifPlaying
                    ? 'source'
                    : isGif
                      ? 'thumbnail'
                      : (Math.max(item.w, item.h) * viewport.zoom < 520 || (linked && linked.mediaType !== 'image'))
                        ? 'thumbnail'
                        : 'preview';
                  const src = item.source.kind === 'embedded'
                    ? embeddedBlobs[item.source.attachmentId]?.blobUrl ?? ''
                    : hostBridge.buildLibraryMediaUrl(mediaKind, item.source.assetId);

                  if (isAudio) {
                    const audioItem: AudioBoardItem = item.kind === 'audio'
                      ? item
                      : {
                          ...item,
                          kind: 'audio',
                          muted: false,
                          loop: false,
                          playbackRate: 1,
                          durationMs: linked?.durationMs ?? undefined,
                        };
                    return (
                      <AudioNode
                        item={audioItem}
                        key={item.id}
                        linkedAsset={linked}
                        locale={locale}
                        onDoubleClickNode={(node) => {
                          if (node.source.kind === 'asset') {
                            void hostBridge.invokeCommand('board.reveal-asset', {
                              assetId: node.source.assetId,
                              openViewer: true,
                            });
                          }
                        }}
                        onPointerDownNode={handleNodePointerDown}
                        onStartResize={handleStartResize}
                        onUpdateItem={(id, patch, commit) => updateItem(id, patch, commit)}
                        selected={selectedIds.has(item.id)}
                        src={src}
                      />
                    );
                  }

                  return (
                    <MediaNode
                      isCropping={croppingId === item.id}
                      item={item}
                      key={item.id}
                      linkedAsset={linked}
                      locale={locale}
                      onDoubleClickNode={(node) => {
                        if (node.source.kind === 'asset') {
                          void hostBridge.invokeCommand('board.reveal-asset', {
                            assetId: node.source.assetId,
                            openViewer: true,
                          });
                        }
                      }}
                      onExtractVideoFrame={handleExtractVideoFrame}
                      onPointerDownNode={handleNodePointerDown}
                      onStartResize={handleStartResize}
                      onUpdateItem={(id, patch, commit) => updateItem(id, patch, commit)}
                      registerImageEl={registerImageEl}
                      registerVideoEl={registerVideoEl}
                      selected={selectedIds.has(item.id)}
                      src={src}
                    />
                  );
                })}

                <VectorLayer
                  allItems={items}
                  draftConnector={draftConnector}
                  draftFrame={draftFrame}
                  draftPolylineGuide={
                    shiftHeld
                    && hoverWorldPos
                    && !draftStroke
                    && (activeTool === 'pen' || activeTool === 'highlighter')
                    && lastBrushAnchorRef.current?.tool === activeTool
                      ? {
                          from: lastBrushAnchorRef.current.point,
                          to: [hoverWorldPos.x, hoverWorldPos.y],
                          color: strokeColor,
                          strokeWidth: activeTool === 'highlighter' ? Math.max(12, strokeWidth * 3) : strokeWidth,
                          opacity: activeTool === 'highlighter' ? 0.42 : 1,
                        }
                      : null
                  }
                  draftShape={draftShape}
                  draftStroke={draftStroke}
                  marqueeBounds={marqueeBounds}
                  onPointerDownVector={handleNodePointerDown}
                  onResetLineCurve={handleResetLineCurve}
                  onStartLineHandleDrag={handleStartLineHandleDrag}
                  onStartVectorResize={handleStartVectorResize}
                  selectedIds={selectedIds}
                  snapGuides={snapGuides}
                  zoom={viewport.zoom}
                />

                {dragPreview && (() => {
                  const previewZ = nextZ(items) + 10;
                  if (dragPreview.asset) {
                    const slots = computeLinkedInsertSlots([dragPreview.asset], dragPreview.world);
                    return slots.map(({ asset, bounds }) => {
                      const thumbUrl = asset.mediaType === 'audio' || asset.mediaType === 'other'
                        ? null
                        : hostBridge.buildLibraryMediaUrl(
                            Math.max(bounds.width, bounds.height) * viewport.zoom < 520 ? 'thumbnail' : 'preview',
                            asset.assetId,
                          );
                      return (
                        <div
                          aria-hidden="true"
                          className="sb-drop-preview-card"
                          key={`drop-prev-${asset.assetId}`}
                          style={{
                            left: bounds.minX,
                            top: bounds.minY,
                            width: bounds.width,
                            height: bounds.height,
                            zIndex: previewZ,
                          }}
                        >
                          {thumbUrl ? (
                            <img alt="" src={thumbUrl} />
                          ) : (
                            <SbIcon name={asset.mediaType === 'audio' ? 'audio' : 'image-fallback'} size={36} />
                          )}
                        </div>
                      );
                    });
                  }
                  const count = Math.min(9, dragPreview.externalCount);
                  return Array.from({ length: count }, (_, idx) => {
                    const box = computeExternalFileBounds(count, idx, dragPreview.world, 'image');
                    return (
                      <div
                        aria-hidden="true"
                        className="sb-drop-preview-card"
                        key={`drop-ext-${idx}`}
                        style={{
                          left: box.x,
                          top: box.y,
                          width: box.w,
                          height: box.h,
                          zIndex: previewZ,
                        }}
                      >
                        <SbIcon name="image-fallback" size={36} />
                      </div>
                    );
                  });
                })()}
              </div>

              {!hideUi && !editingNodeId && selectedItems.length > 0 && (() => {
                const selBounds = getCombinedBounds(selectedItems);
                if (!selBounds) return null;
                const topRight = worldToScreen(viewport, selBounds.maxX, selBounds.minY);
                const railLeft = Math.max(8, Math.min(stageSize.width - 42, Math.round(topRight.x + 8)));
                const railTop = Math.max(8, Math.min(stageSize.height - 68, Math.round(topRight.y)));
                const allLocked = selectedItems.every((it) => it.locked);
                const hasUnlocked = selectedItems.some((it) => !it.locked);
                return (
                  <div
                    className="sb-selection-rail"
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{ left: railLeft, top: railTop }}
                  >
                    <button
                      aria-label={translate(locale, allLocked ? 'unlockLabel' : 'lockLabel')}
                      className={`sb-icon-btn sb-icon-btn--sm${allLocked ? ' is-active' : ''}`}
                      data-tip={translate(locale, allLocked ? 'unlockLabel' : 'lockLabel')}
                      onClick={() => {
                        commitItems(
                          items.map((it) => (selectedIds.has(it.id) ? ({ ...it, locked: !allLocked } as BoardItem) : it)),
                          true,
                        );
                      }}
                      title={translate(locale, allLocked ? 'unlockLabel' : 'lockLabel')}
                      type="button"
                    >
                      <SbIcon name={allLocked ? 'lock' : 'unlock'} size={14} />
                    </button>
                    {hasUnlocked && (
                      <button
                        aria-label={translate(locale, 'deleteSelected')}
                        className="sb-icon-btn sb-icon-btn--sm is-danger"
                        data-tip={translate(locale, 'deleteSelected')}
                        onClick={() => {
                          const remaining = items.filter((it) => !selectedIds.has(it.id) || it.locked);
                          if (remaining.length !== items.length) {
                            commitItems(remaining, true);
                          }
                          setSelectedIds(new Set());
                        }}
                        title={translate(locale, 'deleteSelected')}
                        type="button"
                      >
                        <SbIcon name="trash" size={14} />
                      </button>
                    )}
                  </div>
                );
              })()}

              {!hideUi && (
                <Toolbar activeTool={activeTool} locale={locale} onSelectTool={selectTool} />
              )}

              {!hideUi && (
                <PropertyBar
                  activeTool={activeTool}
                  croppingId={croppingId}
                  eraserSize={eraserSize}
                  fillColor={fillColor}
                  fontSize={fontSize}
                  lineDashStyle={lineDashStyle}
                  lineEndHead={lineEndHead}
                  lineStartHead={lineStartHead}
                  locale={locale}
                  onAlign={(mode: AlignMode) => commitItems(alignItems(items, selectedIds, mode), true)}
                  onChangeEraserSize={setEraserSize}
                  onChangeFillColor={(c) => {
                    setFillColor(c);
                    if (selectedIds.size > 0) {
                      const next = items.map((it) => (selectedIds.has(it.id) && !it.locked && it.kind === 'shape' ? { ...it, fillColor: c } : it));
                      if (next.some((it, idx) => it !== items[idx])) commitItems(next, true);
                    }
                  }}
                  onChangeFontSize={(size) => {
                    const nextSize = Math.max(8, Math.min(512, Math.round(size)));
                    setFontSize(nextSize);
                    if (selectedIds.size > 0) {
                      const next = items.map((it) => {
                        if (!selectedIds.has(it.id) || it.locked) return it;
                        if (it.kind === 'text') {
                          return {
                            ...it,
                            fontSize: nextSize,
                          };
                        }
                        if (it.kind === 'sticky') {
                          return { ...it, fontSize: nextSize };
                        }
                        return it;
                      });
                      if (next.some((it, idx) => it !== items[idx])) commitItems(next, true);
                    }
                  }}
                  onChangeLineDashStyle={(dash) => {
                    setLineDashStyle(dash);
                    if (selectedIds.size > 0) {
                      const next = items.map((it) =>
                        selectedIds.has(it.id) && !it.locked && (it.kind === 'shape' || it.kind === 'connector')
                          ? { ...it, lineStyle: dash, ...(it.kind === 'shape' ? { dashed: dash !== 'solid' } : {}) }
                          : it,
                      );
                      if (next.some((it, idx) => it !== items[idx])) commitItems(next, true);
                    }
                  }}
                  onChangeLineEndHead={(head) => {
                    setLineEndHead(head);
                    if (selectedIds.size > 0) {
                      const next = items.map((it) =>
                        selectedIds.has(it.id) && !it.locked && (it.kind === 'shape' || it.kind === 'connector')
                          ? { ...it, endHead: head, ...(it.kind === 'connector' ? { arrowEnd: head !== 'none' } : {}) }
                          : it,
                      );
                      if (next.some((it, idx) => it !== items[idx])) commitItems(next, true);
                    }
                  }}
                  onChangeLineStartHead={(head) => {
                    setLineStartHead(head);
                    if (selectedIds.size > 0) {
                      const next = items.map((it) =>
                        selectedIds.has(it.id) && !it.locked && (it.kind === 'shape' || it.kind === 'connector')
                          ? { ...it, startHead: head, ...(it.kind === 'connector' ? { arrowStart: head !== 'none' } : {}) }
                          : it,
                      );
                      if (next.some((it, idx) => it !== items[idx])) commitItems(next, true);
                    }
                  }}
                  onChangeStrokeColor={(c) => {
                    setStrokeColor(c);
                    if (selectedIds.size > 0) {
                      const next = items.map((it) => {
                        if (!selectedIds.has(it.id) || it.locked) return it;
                        if (it.kind === 'stroke' || it.kind === 'text' || it.kind === 'pin') {
                          return { ...it, color: c };
                        }
                        if (it.kind === 'connector' || it.kind === 'shape') {
                          return { ...it, strokeColor: c };
                        }
                        if (it.kind === 'frame') {
                          return { ...it, borderColor: c, backgroundColor: hexToRgba(c, 0.1) };
                        }
                        return it;
                      });
                      if (next.some((it, idx) => it !== items[idx])) commitItems(next, true);
                    }
                  }}
                  onChangeStrokeWidth={(w) => {
                    setStrokeWidth(w);
                    if (selectedIds.size > 0) {
                      const next = items.map((it) =>
                        selectedIds.has(it.id) && !it.locked && (it.kind === 'stroke' || it.kind === 'shape' || it.kind === 'connector')
                          ? { ...it, strokeWidth: w }
                          : it,
                      );
                      if (next.some((it, idx) => it !== items[idx])) commitItems(next, true);
                    }
                  }}
                  onChangeTextStyle={(patch) => {
                    setTextStyle((prev) => ({ ...prev, ...patch }));
                    if (selectedIds.size > 0) {
                      const next = items.map((it) =>
                        selectedIds.has(it.id) && !it.locked && it.kind === 'text'
                          ? { ...it, ...patch }
                          : it,
                      );
                      if (next.some((it, idx) => it !== items[idx])) commitItems(next, true);
                    }
                  }}
                  onAutoArrange={(style) => commitItems(arrangeItemsAuto(items, selectedIds, style), true)}
                  onExtractPalette={handleExtractPalette}
                  onToggleCrop={(id) => setCroppingId((cur) => (cur === id ? null : id))}
                  onUpdateSelected={(patch, commit = true) => {
                    const lockPatch = 'locked' in patch;
                    const next = items.map((it) => (
                      selectedIds.has(it.id) && (lockPatch || !it.locked)
                        ? ({ ...it, ...patch } as BoardItem)
                        : it
                    ));
                    if (next.some((it, idx) => it !== items[idx])) commitItems(next, commit);
                  }}
                  selectedItems={selectedItems}
                  stageSize={stageSize}
                  strokeColor={strokeColor}
                  strokeWidth={strokeWidth}
                  textStyle={textStyle}
                />
              )}

              {!hideUi && (singleLinkedAsset || singleEmbeddedItem) && (
                <AssetMetaBar
                  asset={singleLinkedAsset}
                  defaultFolderId={activeBoardAsset?.managedFolderId ?? null}
                  embeddedItem={singleEmbeddedItem}
                  folders={folders}
                  imageEl={
                    singleMediaItem && singleMediaItem.kind === 'image'
                      ? (imageElsRef.current.get(singleMediaItem.id) ?? null)
                      : null
                  }
                  importingEmbedded={singleEmbeddedItem ? importingEmbeddedId === singleEmbeddedItem.id : false}
                  locale={locale}
                  mediaItem={singleMediaItem}
                  onCopyColor={(hex) => {
                    void navigator.clipboard?.writeText(hex).catch(() => undefined);
                    setStrokeColor(hex);
                    showToast(translate(locale, 'pickedColorToast', { color: hex }));
                  }}
                  onSaveEmbeddedToLibrary={(node, targetFolderId) =>
                    void handleSaveEmbeddedToLibrary(node, targetFolderId)
                  }
                  onToggleAutoPlay={(itemId, nextAutoPlay) => {
                    updateItem(itemId, { autoPlay: nextAutoPlay }, true);
                  }}
                />
              )}

              {!hideUi && items.length > 0 && (
                <div className="sb-bottom-right" onMouseDown={(e) => e.stopPropagation()}>
                  {showMinimap ? (
                    <Minimap
                      canvasHeight={stageSize.height}
                      canvasWidth={stageSize.width}
                      collapseTitle={translate(locale, 'collapseLabel')}
                      items={items}
                      onCollapse={() => setShowMinimap(false)}
                      onJumpToWorld={(wx, wy) => {
                        setViewport((vp) => ({
                          ...vp,
                          x: stageSize.width / 2 - wx * vp.zoom,
                          y: stageSize.height / 2 - wy * vp.zoom,
                        }));
                      }}
                      viewport={viewport}
                    />
                  ) : (
                    <button
                      aria-label={translate(locale, 'minimap')}
                      className="sb-icon-btn sb-minimap-toggle"
                      onClick={() => setShowMinimap(true)}
                      title={translate(locale, 'minimap')}
                      type="button"
                    >
                      <SbIcon name="minimap" size={14} />
                    </button>
                  )}
                </div>
              )}

              {contextMenu && (
                <ContextMenu
                  entries={contextMenuEntries}
                  onClose={() => setContextMenu(null)}
                  x={contextMenu.x}
                  y={contextMenu.y}
                />
              )}

              <CommandPalette
                actions={commandPaletteActions}
                locale={locale}
                onClose={() => setCommandPaletteOpen(false)}
                onInsertAsset={(asset) => {
                  insertLinkedAssets([asset]);
                  showToast(translate(locale, 'pasteAssetsToast', { count: 1 }));
                }}
                open={commandPaletteOpen}
              />
            </>
          )}

          {toastMessage && (
            <div className="sb-toast" role="status">{toastMessage}</div>
          )}
        </main>

        {!hideUi && (
          <LibraryDrawer
            locale={locale}
            onClose={() => setLibraryDrawerOpen(false)}
            onInsertAsset={(asset) => {
              insertLinkedAssets([asset]);
              showToast(translate(locale, 'pasteAssetsToast', { count: 1 }));
            }}
            onPointerDragAsset={handleStartLibraryAssetDrag}
            open={libraryDrawerOpen}
          />
        )}
      </div>

      <ExportModal
        defaultFolderId={activeBoardAsset?.managedFolderId ?? null}
        folders={folders}
        frames={frames}
        hasSelection={selectedIds.size > 0}
        locale={locale}
        onClose={() => setExportModalOpen(false)}
        onExport={handleExport}
        open={exportModalOpen}
      />

      {pendingBoardSwitch && (
        <div className="sb-modal-backdrop" onMouseDown={() => setPendingBoardSwitch(null)}>
          <div className="sb-modal" onMouseDown={(e) => e.stopPropagation()} role="dialog">
            <h3>{translate(locale, 'unsavedTitle')}</h3>
            <p className="sb-modal-msg">
              {translate(locale, 'unsavedMessage', {
                name: activeBoardAsset?.displayName ?? boardDoc?.title ?? translate(locale, 'appName'),
              })}
            </p>
            <div className="sb-modal-actions">
              <button
                className="sb-mini-btn"
                onClick={() => setPendingBoardSwitch(null)}
                type="button"
              >
                {translate(locale, 'cancel')}
              </button>
              <button
                className="sb-mini-btn"
                onClick={() => {
                  const targetId = pendingBoardSwitch;
                  setPendingBoardSwitch(null);
                  void openBoard(targetId);
                }}
                type="button"
              >
                {translate(locale, 'discardAction')}
              </button>
              <button
                className="sb-primary-btn"
                onClick={() => {
                  const targetId = pendingBoardSwitch;
                  void saveBoard().then((ok) => {
                    if (ok) {
                      setPendingBoardSwitch(null);
                      void openBoard(targetId);
                    }
                  });
                }}
                type="button"
              >
                {translate(locale, 'saveAction')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
