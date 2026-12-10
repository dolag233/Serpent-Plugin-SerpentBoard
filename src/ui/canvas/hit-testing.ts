/**
 * Keep the center of a very small selected item available for dragging when
 * enlarged resize targets overlap it. For ordinary-sized items the 24px
 * targets remain fully active.
 */
export function isPointerInSmallItemCenter(
  rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  clientX: number,
  clientY: number,
): boolean {
  if (rect.width >= 48 && rect.height >= 48) return false;

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const guardX = Math.min(12, Math.max(6, rect.width * 0.3));
  const guardY = Math.min(12, Math.max(6, rect.height * 0.3));
  return Math.abs(clientX - centerX) <= guardX && Math.abs(clientY - centerY) <= guardY;
}

/**
 * Return true when a resize handle should let the pointer event bubble to its
 * item instead. That preserves a reliable move target in the middle of tiny
 * items without reducing the handle hit area around the edges.
 */
export function shouldPrioritizeItemDragFromHandle(
  handle: Element,
  clientX: number,
  clientY: number,
): boolean {
  const item = handle.closest('[data-node-id]');
  if (!item) return false;
  return isPointerInSmallItemCenter(item.getBoundingClientRect(), clientX, clientY);
}
