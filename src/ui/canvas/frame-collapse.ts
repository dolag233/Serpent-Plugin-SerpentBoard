import type { BoardItem, FrameBoardItem } from '../types';

function frameIndex(items: readonly BoardItem[]): ReadonlyMap<string, FrameBoardItem> {
  return new Map(
    items
      .filter((item): item is FrameBoardItem => item.kind === 'frame')
      .map((frame) => [frame.id, frame]),
  );
}

function hasAncestorFrame(item: BoardItem, targetFrameId: string, frames: ReadonlyMap<string, FrameBoardItem>): boolean {
  let frameId = item.frameId ?? null;
  const visited = new Set<string>();
  while (frameId && !visited.has(frameId)) {
    if (frameId === targetFrameId) return true;
    visited.add(frameId);
    frameId = frames.get(frameId)?.frameId ?? null;
  }
  return false;
}

function hasCollapsedAncestor(
  item: BoardItem,
  collapsedFrameIds: ReadonlySet<string>,
  frames: ReadonlyMap<string, FrameBoardItem>,
): boolean {
  let frameId = item.frameId ?? null;
  const visited = new Set<string>();
  while (frameId && !visited.has(frameId)) {
    if (collapsedFrameIds.has(frameId)) return true;
    visited.add(frameId);
    frameId = frames.get(frameId)?.frameId ?? null;
  }
  return false;
}

/** Frame IDs whose collapse state is held by the view, never the saved board document. */
export function toggleCollapsedFrame(
  collapsedFrameIds: ReadonlySet<string>,
  frameId: string,
): Set<string> {
  const next = new Set(collapsedFrameIds);
  if (next.has(frameId)) next.delete(frameId);
  else next.add(frameId);
  return next;
}

/** True for an item that should remain visible and interactive in the canvas projection. */
export function isBoardItemVisible(
  item: BoardItem,
  collapsedFrameIds: ReadonlySet<string>,
  items: readonly BoardItem[],
): boolean {
  if (item.hidden) return false;
  return !hasCollapsedAncestor(item, collapsedFrameIds, frameIndex(items));
}

/** Filter the canvas projection for paint, hit-testing, selection, and layout inputs. */
export function getVisibleBoardItems(
  items: readonly BoardItem[],
  collapsedFrameIds: ReadonlySet<string>,
): BoardItem[] {
  const frames = frameIndex(items);
  return items.filter((item) => !item.hidden && !hasCollapsedAncestor(item, collapsedFrameIds, frames));
}

/** Return all descendant member IDs while leaving every item's stored geometry untouched. */
export function getFrameMemberIds(items: readonly BoardItem[], frameId: string): string[] {
  const frames = frameIndex(items);
  return items
    .filter((item) => item.id !== frameId && hasAncestorFrame(item, frameId, frames))
    .map((item) => item.id);
}

export function getFrameMemberCount(items: readonly BoardItem[], frameId: string): number {
  return getFrameMemberIds(items, frameId).length;
}

/**
 * Height used only while painting a collapsed frame. Callers must keep the
 * original FrameBoardItem in the document so expanding restores its geometry.
 */
export function getFrameDisplayHeight(
  frame: FrameBoardItem,
  collapsed: boolean,
  titleBarHeight = 40,
): number {
  if (!collapsed) return frame.h;
  return Math.min(frame.h, Math.max(1, titleBarHeight));
}
