import { useEffect, useRef } from 'react';

import './undo-toast.css';

export interface ActionUndoToastProps {
  /** Change for each action so the five-second dismissal window restarts. */
  actionKey: string;
  affectedCount: number;
  outsideViewportCount: number;
  formatMessage: (counts: { affectedCount: number; outsideViewportCount: number }) => string;
  undoLabel: string;
  onUndo: () => void;
  onDismiss: () => void;
}

/** Top-of-canvas feedback for an undoable delete or automatic layout action. */
export function ActionUndoToast({
  actionKey,
  affectedCount,
  outsideViewportCount,
  formatMessage,
  undoLabel,
  onUndo,
  onDismiss,
}: ActionUndoToastProps) {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    const timeoutId = window.setTimeout(() => dismissRef.current(), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [actionKey]);

  if (affectedCount <= 0) return null;

  return (
    <div
      aria-live="polite"
      className="sb-action-undo-toast"
      data-affected-count={affectedCount}
      data-outside-viewport-count={outsideViewportCount}
      role="status"
    >
      <span className="sb-action-undo-toast__message">
        {formatMessage({ affectedCount, outsideViewportCount })}
      </span>
      <button
        className="sb-action-undo-toast__undo"
        onClick={() => {
          onDismiss();
          onUndo();
        }}
        type="button"
      >
        {undoLabel}
      </button>
    </div>
  );
}
