/**
 * Moves selected visible items by one visible layer while keeping their
 * relative order. Hidden items keep their rank slots and do not count as the
 * adjacent visible item.
 */
export function moveSelectedOneLayer<T extends {
  id: string;
  zIndex: number;
  hidden?: boolean;
  locked?: boolean;
}>(
  items: readonly T[],
  selectedIds: ReadonlySet<string>,
  direction: 'up' | 'down',
): T[] {
  const ranked = items
    .map((item, originalIndex) => ({ item, originalIndex }))
    .sort((left, right) => {
      const leftZ = Number.isFinite(left.item.zIndex) ? left.item.zIndex : 0;
      const rightZ = Number.isFinite(right.item.zIndex) ? right.item.zIndex : 0;
      return leftZ - rightZ || left.originalIndex - right.originalIndex;
    });

  const visibleOrder = ranked
    .filter(({ item }) => item.hidden !== true)
    .map(({ item }) => item);
  const movableIds = new Set(
    visibleOrder
      .filter((item) => selectedIds.has(item.id) && item.locked !== true)
      .map((item) => item.id),
  );

  if (movableIds.size === 0) return [...items];

  const nextVisibleOrder = [...visibleOrder];
  if (direction === 'up') {
    for (let index = nextVisibleOrder.length - 2; index >= 0; index -= 1) {
      const current = nextVisibleOrder[index]!;
      const next = nextVisibleOrder[index + 1]!;
      if (movableIds.has(current.id) && !movableIds.has(next.id)) {
        nextVisibleOrder[index] = next;
        nextVisibleOrder[index + 1] = current;
      }
    }
  } else {
    for (let index = 1; index < nextVisibleOrder.length; index += 1) {
      const current = nextVisibleOrder[index]!;
      const previous = nextVisibleOrder[index - 1]!;
      if (movableIds.has(current.id) && !movableIds.has(previous.id)) {
        nextVisibleOrder[index] = previous;
        nextVisibleOrder[index - 1] = current;
      }
    }
  }

  const hasOrderChanged = nextVisibleOrder.some((item, index) => item.id !== visibleOrder[index]?.id);
  if (!hasOrderChanged) return [...items];

  let visibleIndex = 0;
  const nextFullOrder = ranked.map(({ item }) => {
    if (item.hidden === true) return item;
    const next = nextVisibleOrder[visibleIndex]!;
    visibleIndex += 1;
    return next;
  });
  const nextZById = new Map(nextFullOrder.map((item, index) => [item.id, index + 1]));

  return items.map((item) => {
    const nextZ = nextZById.get(item.id);
    return nextZ === undefined || nextZ === item.zIndex ? item : { ...item, zIndex: nextZ } as T;
  });
}
