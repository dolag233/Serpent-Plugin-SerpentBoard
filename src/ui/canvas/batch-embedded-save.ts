import type {
  AudioBoardItem,
  BoardItem,
  ImageBoardItem,
  MediaSourceRef,
  VideoBoardItem,
} from '../types';

type EmbeddedSource = Extract<MediaSourceRef, { kind: 'embedded' }>;

export type EmbeddedMediaBoardItem =
  | (ImageBoardItem & { source: EmbeddedSource })
  | (VideoBoardItem & { source: EmbeddedSource })
  | (AudioBoardItem & { source: EmbeddedSource });

export interface BatchEmbeddedSaveProgress {
  processed: number;
  total: number;
  itemId: string;
  status: 'saved' | 'failed';
}

export interface BatchEmbeddedSaveFailure {
  itemId: string;
  fileName: string;
  reason: string;
}

export interface BatchEmbeddedSaveResult {
  total: number;
  savedIds: string[];
  failures: BatchEmbeddedSaveFailure[];
  skippedLockedCount: number;
}

export function isEmbeddedMediaBoardItem(item: BoardItem): item is EmbeddedMediaBoardItem {
  return (
    (item.kind === 'image' || item.kind === 'video' || item.kind === 'audio')
    && item.source.kind === 'embedded'
  );
}

/**
 * Imports selected embedded media in a predictable order. The caller owns the
 * actual one-item conversion so geometry and crop data stay on the original
 * board node. A failed item does not prevent later items from being imported.
 */
export async function saveEmbeddedMediaSequentially(
  selectedItems: readonly BoardItem[],
  targetFolderId: string | null,
  saveOne: (item: EmbeddedMediaBoardItem, targetFolderId: string | null) => Promise<void>,
  onProgress?: (progress: BatchEmbeddedSaveProgress) => void,
): Promise<BatchEmbeddedSaveResult> {
  const selectedEmbedded = selectedItems.filter(isEmbeddedMediaBoardItem);
  const eligible = selectedEmbedded.filter((item) => !item.locked);
  const result: BatchEmbeddedSaveResult = {
    total: eligible.length,
    savedIds: [],
    failures: [],
    skippedLockedCount: selectedEmbedded.length - eligible.length,
  };

  let processed = 0;
  for (const item of eligible) {
    try {
      await saveOne(item, targetFolderId);
      result.savedIds.push(item.id);
      processed += 1;
      onProgress?.({ processed, total: result.total, itemId: item.id, status: 'saved' });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      result.failures.push({
        itemId: item.id,
        fileName: item.source.fileName,
        reason,
      });
      processed += 1;
      onProgress?.({ processed, total: result.total, itemId: item.id, status: 'failed' });
    }
  }

  return result;
}
