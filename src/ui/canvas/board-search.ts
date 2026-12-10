import type { BoardItem, FrameBoardItem } from '../types';

/** Metadata that the host may provide for a linked media node. */
export interface BoardSearchMediaMetadata {
  displayName: string;
  tags?: readonly string[];
}

export interface BoardSearchSection {
  id: string;
  title: string;
  frame: FrameBoardItem;
}

export type BoardSearchResultKind = 'section' | 'text' | 'sticky' | 'media';

export interface BoardSearchResult {
  /** Stable board item ID used by selection and camera navigation. */
  id: string;
  kind: BoardSearchResultKind;
  label: string;
  item: BoardItem;
  matchedFields: readonly ('title' | 'content' | 'name' | 'tag')[];
}

export type BoardSearchMetadataIndex =
  | ReadonlyMap<string, BoardSearchMediaMetadata>
  | Readonly<Record<string, BoardSearchMediaMetadata | undefined>>;

function normalize(value: string): string {
  return value.normalize('NFKC').trim().toLocaleLowerCase();
}

function metadataFor(
  index: BoardSearchMetadataIndex | undefined,
  assetId: string,
): BoardSearchMediaMetadata | undefined {
  if (!index) return undefined;
  return index instanceof Map
    ? index.get(assetId)
    : (index as Readonly<Record<string, BoardSearchMediaMetadata | undefined>>)[assetId];
}

function mediaLabel(
  item: Extract<BoardItem, { kind: 'image' | 'video' | 'audio' }>,
  metadata: BoardSearchMediaMetadata | undefined,
): string {
  if (metadata?.displayName.trim()) return metadata.displayName.trim();
  if (item.source.kind === 'embedded') return item.source.fileName;
  return item.source.assetId;
}

/** Return all named board regions in their original canvas order. */
export function getBoardSearchSections(items: readonly BoardItem[]): BoardSearchSection[] {
  return items
    .filter((item): item is FrameBoardItem => item.kind === 'frame' && !item.hidden)
    .map((frame) => ({ id: frame.id, title: frame.title.trim() || frame.id, frame }));
}

function hasHiddenFrameAncestor(item: BoardItem, frames: ReadonlyMap<string, FrameBoardItem>): boolean {
  let frameId = item.frameId ?? null;
  const visited = new Set<string>();
  while (frameId && !visited.has(frameId)) {
    const frame = frames.get(frameId);
    if (!frame) return false;
    if (frame.hidden) return true;
    visited.add(frameId);
    frameId = frame.frameId ?? null;
  }
  return false;
}

/**
 * Search the board-local content covered by SB-15. Empty queries intentionally
 * return no item hits; the section directory remains available separately.
 */
export function searchBoardItems(
  query: string,
  items: readonly BoardItem[],
  metadataIndex?: BoardSearchMetadataIndex,
): BoardSearchResult[] {
  const needle = normalize(query);
  if (!needle) return [];

  const frames = new Map(
    items
      .filter((item): item is FrameBoardItem => item.kind === 'frame')
      .map((frame) => [frame.id, frame]),
  );
  const results: BoardSearchResult[] = [];
  for (const item of items) {
    if (item.hidden || hasHiddenFrameAncestor(item, frames)) continue;

    if (item.kind === 'frame') {
      const title = item.title.trim() || item.id;
      if (normalize(title).includes(needle)) {
        results.push({ id: item.id, kind: 'section', label: title, item, matchedFields: ['title'] });
      }
      continue;
    }

    if (item.kind === 'text' || item.kind === 'sticky') {
      const content = item.text.trim();
      if (content && normalize(content).includes(needle)) {
        results.push({
          id: item.id,
          kind: item.kind,
          label: content.replace(/\s+/g, ' ').slice(0, 100),
          item,
          matchedFields: ['content'],
        });
      }
      continue;
    }

    if (item.kind === 'image' || item.kind === 'video' || item.kind === 'audio') {
      const metadata = item.source.kind === 'asset'
        ? metadataFor(metadataIndex, item.source.assetId)
        : undefined;
      const label = mediaLabel(item, metadata);
      const matchedFields: Array<'name' | 'tag'> = [];
      if (normalize(label).includes(needle)) matchedFields.push('name');
      if (metadata?.tags?.some((tag) => normalize(tag).includes(needle))) matchedFields.push('tag');
      if (matchedFields.length > 0) {
        results.push({ id: item.id, kind: 'media', label, item, matchedFields });
      }
    }
  }

  return results;
}
