import type {
  AnchorRef,
  AudioBoardItem,
  BoardBackground,
  BoardItem,
  BoardViewport,
  ConnectorBoardItem,
  CropRect,
  FrameBoardItem,
  FrameTitlePosition,
  ImageBoardItem,
  LineDashStyle,
  LineEndStyle,
  MediaSourceRef,
  PinBoardItem,
  SerpboardDocument,
  ShapeBoardItem,
  StickyBoardItem,
  StickyColorTheme,
  StrokeBoardItem,
  SwatchBoardItem,
  TextBoardItem,
  VideoBoardItem,
} from '../shared/serpboard-format';

export type {
  AnchorRef,
  AudioBoardItem,
  BoardBackground,
  BoardItem,
  BoardViewport,
  ConnectorBoardItem,
  CropRect,
  FrameBoardItem,
  FrameTitlePosition,
  ImageBoardItem,
  LineDashStyle,
  LineEndStyle,
  MediaSourceRef,
  PinBoardItem,
  SerpboardDocument,
  ShapeBoardItem,
  StickyBoardItem,
  StickyColorTheme,
  StrokeBoardItem,
  SwatchBoardItem,
  TextBoardItem,
  VideoBoardItem,
};

export type ToolId =
  | 'select'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'connector'
  | 'text'
  | 'sticky'
  | 'frame';

export interface AssetSummary {
  assetId: string;
  displayName: string;
  relativeFilePath: string;
  currentRevisionId: string;
  mediaType: string;
  byteSize: number;
  modifiedAt: string;
  availability: 'available' | 'missing';
  rating: number;
  favorite: boolean;
  deletedAt: string | null;
  managedFolderId: string | null;
  width: number | null;
  height: number | null;
  durationMs?: number | null;
}

export interface FolderSummary {
  folderId: string;
  parentFolderId: string | null;
  name: string;
  relativePath: string;
  directAssetCount: number;
  childFolderCount: number;
}

export interface TagSummary {
  tagId: string;
  name: string;
  assetCount: number;
}

export interface CollectionSummary {
  collectionId: string;
  parentId: string | null;
  name: string;
  assetCount: number;
}

export interface EmbeddedBlobEntry {
  attachmentId: string;
  blobUrl: string;
  base64?: string;
  pendingBase64?: Promise<string>;
  fileName: string;
  mimeType: string;
  byteSize: number;
  isNew: boolean;
}

export interface PluginSettings {
  showGrid: boolean;
  snapToGuides: boolean;
  autoSaveOnEdit: boolean;
  pasteExternalAsLibraryAsset: boolean;
}

export interface ViewMountInfo {
  viewType: 'sidebar' | 'format-viewer' | 'workspace' | 'inspector' | 'viewer-overlay' | 'settings-page' | 'settings-detail' | 'dialog';
  libraryId?: string;
  state?: {
    assetId?: string;
    displayName?: string;
    extension?: string;
    relativeFilePath?: string;
    currentRevisionId?: string;
    mediaType?: string;
    locale?: string;
    activeFolderId?: string | null;
  };
}
