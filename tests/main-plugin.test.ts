import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { setup } from '../src/main/index';
import { createEmptyBoardDocument, packSerpboardArchive, unpackSerpboardArchive } from '../src/shared/serpboard-format';

describe('SerpentBoard plugin entry', () => {
  it('handles dotless thumbnail provider extensions and normalizes guest-projected asset/folder payloads', async () => {
    const archiveBytes = packSerpboardArchive({
      document: createEmptyBoardDocument('DesignMood'),
    });

    const commands = new Map<string, (ctx: { targetLibraryId: string; input?: unknown }) => unknown>();
    let registeredProvider:
      | {
          id: string;
          compute: (
            batch: ReadonlyArray<{ assetId: string; extension: string }>,
          ) => Promise<Array<{ assetId: string; media: { mimeType: string; bytesBase64: string } }>>;
        }
      | null = null;

    await setup({
      serpent: {
        assets: {
          search: async () => ({
            items: [
              {
                id: 'asset-board-1',
                name: 'DesignMood.serpboard',
                relativeFilePath: 'Refs/DesignMood.serpboard',
                currentRevisionId: 'rev-1',
                mediaType: 'other',
                byteSize: archiveBytes.length,
                rating: 0,
                favorite: false,
                folderId: 'folder-child',
              } as never,
              {
                id: 'asset-img-1',
                name: 'hero.png',
                relativeFilePath: 'Refs/hero.png',
                currentRevisionId: 'rev-2',
                mediaType: 'image',
                byteSize: 1024,
                rating: 4,
                favorite: true,
                folderId: 'folder-child',
              } as never,
            ],
            total: 2,
            hasMore: false,
          }),
          list: async () => ({ items: [], total: 0, hasMore: false }),
          getMetadata: async () => ({ assetId: 'asset-img-1', rating: 4, favorite: true, tags: [] }),
          setRating: async () => undefined,
          readContent: async () => ({
            assetId: 'asset-board-1',
            revisionId: 'rev-1',
            byteSize: archiveBytes.length,
            dataBase64: archiveBytes.toString('base64'),
            truncated: false,
            mimeType: 'application/x-serpboard',
          }),
          replaceContent: async () => ({ assetId: 'asset-board-1', revisionId: 'rev-2', byteSize: 1 }),
        },
        folders: {
          list: async () => ({
            items: [
              { id: 'folder-root', parentId: null, name: 'Projects' } as never,
              { id: 'folder-child', parentId: 'folder-root', name: 'Refs' } as never,
            ],
            total: 2,
            hasMore: false,
          }),
        },
        tags: {
          list: async () => ({ items: [], total: 0, hasMore: false }),
          create: async (name) => ({ tagId: `tag-${name}`, name, assetCount: 0 }),
          assign: async () => undefined,
          remove: async () => undefined,
        },
        collections: {
          list: async () => ({
            items: [{ id: 'col-1', parentId: null, name: 'Key Art', assetCount: 1 }],
            total: 1,
            hasMore: false,
          }),
        },
        files: {
          import: async () => ({ status: 'completed', completion: { assets: [] } }),
        },
        clipboard: {
          readAssets: async () => ({ libraryId: 'lib-1', assets: [] }),
        },
        ui: {
          notify: async () => undefined,
          revealAsset: async () => ({ revealed: true }),
        },
        storage: {
          get: async () => null,
          set: async () => undefined,
        },
        providers: {
          register: (_kind, provider) => {
            registeredProvider = provider;
          },
        },
        commands: {
          register: (id, handler) => {
            commands.set(id, handler);
          },
        },
        events: {
          on: () => undefined,
        },
      },
    });

    expect(registeredProvider).not.toBeNull();
    const thumbResults = await registeredProvider!.compute([
      { assetId: 'asset-board-1', extension: 'serpboard' },
      { assetId: 'asset-img-1', extension: 'png' },
    ]);
    expect(thumbResults).toHaveLength(1);
    expect(thumbResults[0]!.assetId).toBe('asset-board-1');
    expect(thumbResults[0]!.media.mimeType).toBe('image/png');
    expect(Buffer.from(thumbResults[0]!.media.bytesBase64, 'base64').subarray(0, 4).toString('hex')).toBe('89504e47');

    const boardList = (await commands.get('board.list')!({ targetLibraryId: 'lib-1' })) as {
      boards: Array<{ assetId: string; displayName: string; managedFolderId: string | null }>;
      folders: Array<{ folderId: string; relativePath: string }>;
    };
    expect(boardList.boards).toHaveLength(1);
    expect(boardList.boards[0]).toMatchObject({
      assetId: 'asset-board-1',
      displayName: 'DesignMood.serpboard',
      managedFolderId: 'folder-child',
    });
    expect(boardList.folders.find((f) => f.folderId === 'folder-child')?.relativePath).toBe('Projects/Refs');

    const searched = (await commands.get('board.search-assets')!({
      targetLibraryId: 'lib-1',
      input: { query: null },
    })) as { items: Array<{ assetId: string; displayName: string }> };
    expect(searched.items.map((item) => [item.assetId, item.displayName])).toEqual([
      ['asset-board-1', 'DesignMood.serpboard'],
      ['asset-img-1', 'hero.png'],
    ]);

    const colRes = (await commands.get('board.list-collections')!({ targetLibraryId: 'lib-1' })) as {
      collections: Array<{ collectionId: string; name: string }>;
    };
    expect(colRes.collections).toEqual([
      { collectionId: 'col-1', parentId: null, name: 'Key Art', assetCount: 1 },
    ]);

    const filtered = (await commands.get('board.search-assets')!({
      targetLibraryId: 'lib-1',
      input: { query: null, collectionId: 'col-1', folderId: 'folder-root', tagName: 'Hero' },
    })) as { items: Array<{ assetId: string }> };
    expect(filtered.items.map((item) => item.assetId)).toEqual(['asset-board-1', 'asset-img-1']);
  });

  it('reuses cached attachments during board.save and decodes externalFilePaths in board.paste-clipboard', async () => {
    const doc = createEmptyBoardDocument('CacheBoard', 'board-cache');
    doc.items.push({
      id: 'img-cached',
      kind: 'image',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      rotation: 0,
      opacity: 1,
      flipX: false,
      flipY: false,
      zIndex: 1,
      createdAt: '2026-12-07T00:00:00.000Z',
      source: {
        kind: 'embedded',
        attachmentId: 'att-1',
        fileName: 'sample.png',
        mimeType: 'image/png',
        byteSize: 4,
      },
    });
    const attBytes = Buffer.from([137, 80, 78, 71]);
    let storedArchive = packSerpboardArchive({
      document: doc,
      attachments: { 'att-1': { data: attBytes, extension: 'png' } },
    });
    let currentRev = 'rev-1';
    let readCount = 0;

    const tempDir = await mkdtemp(path.join(tmpdir(), 'sb-paste-test-'));
    const pastedPng = path.join(tempDir, 'clipboard.png');
    await writeFile(pastedPng, attBytes);

    try {
      const commands = new Map<string, (ctx: { targetLibraryId: string; input?: unknown }) => unknown>();
      await setup({
        serpent: {
          assets: {
            search: async () => ({ items: [], total: 0, hasMore: false }),
            list: async () => ({ items: [], total: 0, hasMore: false }),
            getMetadata: async () => ({ assetId: 'a', rating: 0, favorite: false, tags: [] }),
            setRating: async () => undefined,
            readContent: async () => {
              readCount += 1;
              return {
                assetId: 'board-cache',
                revisionId: currentRev,
                byteSize: storedArchive.length,
                dataBase64: storedArchive.toString('base64'),
                truncated: false,
                mimeType: 'application/x-serpboard',
              };
            },
            replaceContent: async (_assetId, dataBase64) => {
              storedArchive = Buffer.from(dataBase64, 'base64');
              currentRev = 'rev-2';
              return { assetId: 'board-cache', revisionId: currentRev, byteSize: storedArchive.length };
            },
          },
          folders: { list: async () => ({ items: [], total: 0, hasMore: false }) },
          tags: {
            list: async () => ({ items: [], total: 0, hasMore: false }),
            create: async (name) => ({ tagId: name, name, assetCount: 0 }),
            assign: async () => undefined,
            remove: async () => undefined,
          },
          files: { import: async () => ({ status: 'completed' }) },
          clipboard: {
            readAssets: async () => ({
              libraryId: 'lib-1',
              assets: [],
              externalFilePaths: [pastedPng],
            }),
          },
          ui: {
            notify: async () => undefined,
            revealAsset: async () => ({ revealed: true }),
          },
          storage: { get: async () => null, set: async () => undefined },
          providers: { register: () => undefined },
          commands: {
            register: (id, handler) => {
              commands.set(id, handler);
            },
          },
          events: { on: () => undefined },
        },
      });

      await commands.get('board.load')!({ targetLibraryId: 'lib-1', input: { assetId: 'board-cache' } });
      expect(readCount).toBe(1);

      await commands.get('board.save')!({
        targetLibraryId: 'lib-1',
        input: {
          assetId: 'board-cache',
          expectedRevisionId: 'rev-1',
          document: doc,
          keepAttachmentIds: ['att-1'],
        },
      });
      // Cached attachment avoids re-reading and re-unpacking the archive on save.
      expect(readCount).toBe(1);
      const unpacked = unpackSerpboardArchive(storedArchive);
      expect(unpacked.attachments['att-1']?.equals(attBytes)).toBe(true);

      const pasteRes = (await commands.get('board.paste-clipboard')!({
        targetLibraryId: 'lib-1',
      })) as { externalFiles: Array<{ fileName: string; mimeType: string; base64: string; byteSize: number }> };
      expect(pasteRes.externalFiles).toHaveLength(1);
      expect(pasteRes.externalFiles[0]).toMatchObject({
        fileName: 'clipboard.png',
        mimeType: 'image/png',
        base64: attBytes.toString('base64'),
        byteSize: 4,
      });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('refreshes revision and retries board.save once when expectedRevisionId conflicts and preserves frameId/autoPlay/controlPoint', async () => {
    const doc = createEmptyBoardDocument('RetryBoard');
    doc.items.push({
      id: 'img-1',
      kind: 'image',
      x: 10,
      y: 20,
      w: 200,
      h: 150,
      rotation: 0,
      opacity: 1,
      flipX: false,
      flipY: false,
      autoPlay: false,
      frameId: 'frame-1',
      zIndex: 2,
      createdAt: '2026-12-08T00:00:00.000Z',
      source: { kind: 'asset', assetId: 'asset-gif-1' },
    });
    const archiveBytes = packSerpboardArchive({ document: doc });
    const commands = new Map<string, (ctx: { targetLibraryId: string; input?: unknown }) => Promise<unknown> | unknown>();
    let replaceAttempt = 0;

    await setup({
      serpent: {
        assets: {
          search: async () => ({ items: [], total: 0, hasMore: false }),
          list: async () => ({
            items: [
              {
                id: 'board-retry',
                name: 'RetryBoard.serpboard',
                relativeFilePath: 'RetryBoard.serpboard',
                currentRevisionId: 'rev-latest',
                mediaType: 'other',
                byteSize: archiveBytes.length,
              } as never,
            ],
            total: 1,
            hasMore: false,
          }),
          getMetadata: async () => ({ assetId: 'board-retry', rating: 0, favorite: false, tags: [] }),
          setRating: async () => undefined,
          readContent: async () => ({
            assetId: 'board-retry',
            revisionId: 'rev-stale',
            byteSize: archiveBytes.length,
            dataBase64: archiveBytes.toString('base64'),
            truncated: false,
            mimeType: 'application/x-serpboard',
          }),
          replaceContent: async (_assetId, base64, opts) => {
            replaceAttempt += 1;
            if (replaceAttempt === 1) {
              expect(opts?.expectedRevisionId).toBe('rev-stale');
              throw new Error('VERSION_CONFLICT');
            }
            expect(opts?.expectedRevisionId).toBe('rev-latest');
            const unpacked = unpackSerpboardArchive(Buffer.from(base64, 'base64'));
            expect(unpacked.document.items[0]).toMatchObject({ frameId: 'frame-1', autoPlay: false });
            return { assetId: 'board-retry', revisionId: 'rev-saved', byteSize: base64.length };
          },
        },
        folders: { list: async () => ({ items: [], total: 0, hasMore: false }) },
        tags: {
          list: async () => ({ items: [], total: 0, hasMore: false }),
          create: async (name) => ({ tagId: name, name, assetCount: 0 }),
          assign: async () => undefined,
          remove: async () => undefined,
        },
        collections: { list: async () => ({ items: [], total: 0, hasMore: false }) },
        files: { import: async () => ({ status: 'completed' }) },
        clipboard: { readAssets: async () => ({ libraryId: 'lib-1', assets: [] }) },
        ui: { notify: async () => undefined, revealAsset: async () => ({ revealed: true }) },
        storage: { get: async () => null, set: async () => undefined },
        providers: { register: () => undefined },
        commands: {
          register: (id, handler) => {
            commands.set(id, handler);
          },
        },
        events: { on: () => undefined },
      },
    });

    const saveRes = (await commands.get('board.save')!({
      targetLibraryId: 'lib-1',
      input: {
        assetId: 'board-retry',
        expectedRevisionId: 'rev-stale',
        document: doc,
      },
    })) as { revisionId: string };
    expect(saveRes.revisionId).toBe('rev-saved');
    expect(replaceAttempt).toBe(2);
    const settingsRes = (await commands.get('board.get-settings')!({
      targetLibraryId: 'lib-1',
    })) as { autoSaveOnEdit: boolean };
    expect(settingsRes.autoSaveOnEdit).toBe(false);
    const clipOnlyRes = (await commands.get('board.paste-clipboard')!({
      targetLibraryId: 'lib-1',
      input: { checkAssetsOnly: true },
    })) as { externalFiles: unknown[] };
    expect(clipOnlyRes.externalFiles).toEqual([]);
  });
});
