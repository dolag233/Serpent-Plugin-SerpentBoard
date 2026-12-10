import { describe, expect, it, vi } from 'vitest';

import { saveEmbeddedMediaSequentially, type EmbeddedMediaBoardItem } from '../src/ui/canvas/batch-embedded-save';
import type { BoardItem, ImageBoardItem } from '../src/ui/types';

function embeddedImage(id: string, locked = false): ImageBoardItem {
  return {
    id,
    kind: 'image',
    x: 10,
    y: 20,
    w: 100,
    h: 80,
    rotation: 0,
    opacity: 1,
    flipX: false,
    flipY: false,
    zIndex: 1,
    createdAt: '',
    locked,
    source: {
      kind: 'embedded',
      attachmentId: `attachment-${id}`,
      fileName: `${id}.png`,
      mimeType: 'image/png',
      byteSize: 100,
    },
  };
}

function linkedImage(id: string): ImageBoardItem {
  return { ...embeddedImage(id), source: { kind: 'asset', assetId: `asset-${id}` } };
}

describe('saveEmbeddedMediaSequentially', () => {
  it('saves only unlocked embedded media in order and reports completion progress', async () => {
    const items: BoardItem[] = [embeddedImage('one'), linkedImage('linked'), embeddedImage('locked', true), embeddedImage('two')];
    const calls: string[] = [];
    const progress: Array<{ processed: number; total: number; itemId: string; status: string }> = [];

    const result = await saveEmbeddedMediaSequentially(
      items,
      'folder-1',
      async (item, folderId) => {
        calls.push(`${item.id}:${folderId}`);
      },
      (update) => progress.push(update),
    );

    expect(calls).toEqual(['one:folder-1', 'two:folder-1']);
    expect(result).toEqual({ total: 2, savedIds: ['one', 'two'], failures: [], skippedLockedCount: 1 });
    expect(progress).toEqual([
      { processed: 1, total: 2, itemId: 'one', status: 'saved' },
      { processed: 2, total: 2, itemId: 'two', status: 'saved' },
    ]);
  });

  it('continues after an item fails and includes the filename and reason', async () => {
    const progress: Array<{ processed: number; total: number; itemId: string; status: string }> = [];
    const saveOne = vi.fn(async (item: EmbeddedMediaBoardItem, _targetFolderId: string | null) => {
      if (item.id === 'bad') throw new Error('Unsupported file');
    });

    const result = await saveEmbeddedMediaSequentially(
      [embeddedImage('bad'), embeddedImage('good')],
      null,
      saveOne,
      (update) => progress.push(update),
    );

    expect(saveOne).toHaveBeenCalledTimes(2);
    expect(result.savedIds).toEqual(['good']);
    expect(result.failures).toEqual([
      { itemId: 'bad', fileName: 'bad.png', reason: 'Unsupported file' },
    ]);
    expect(progress.map((update) => update.status)).toEqual(['failed', 'saved']);
  });
});
