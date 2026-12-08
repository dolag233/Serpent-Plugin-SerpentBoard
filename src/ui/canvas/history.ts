import type { BoardItem } from '../types';

export interface HistoryStack {
  past: BoardItem[][];
  present: BoardItem[];
  future: BoardItem[][];
}

const MAX_HISTORY_ENTRIES = 80;

export function createHistory(initial: BoardItem[] = []): HistoryStack {
  return {
    past: [],
    present: initial,
    future: [],
  };
}

export function pushHistory(stack: HistoryStack, nextItems: BoardItem[]): HistoryStack {
  const nextPast = [...stack.past, stack.present];
  if (nextPast.length > MAX_HISTORY_ENTRIES) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    present: nextItems,
    future: [],
  };
}

export function undoHistory(stack: HistoryStack): HistoryStack {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1]!;
  return {
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future],
  };
}

export function redoHistory(stack: HistoryStack): HistoryStack {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0]!;
  return {
    past: [...stack.past, stack.present],
    present: next,
    future: stack.future.slice(1),
  };
}
