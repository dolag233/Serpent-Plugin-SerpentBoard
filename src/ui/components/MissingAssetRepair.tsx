import { useId, useState, type CSSProperties, type KeyboardEvent } from 'react';

import './board-ux-controls.css';

export type MissingAssetReason = 'trash' | 'missing';
export type MissingAssetRepairAction = 'restore-from-trash' | 'relink-library-asset' | 'replace-local-file';

export interface MissingAssetRepairLabels {
  badge: string;
  trashStatus: string;
  missingStatus: string;
  restoreFromTrash: string;
  relinkLibraryAsset: string;
  replaceLocalFile: string;
  repairActions: string;
}

export interface MissingAssetRepairProps {
  assetId: string;
  reason: MissingAssetReason;
  labels: MissingAssetRepairLabels;
  onJumpTo: (assetId: string) => void;
  onAction: (action: MissingAssetRepairAction, assetId: string) => Promise<void> | void;
  onError?: (action: MissingAssetRepairAction, error: unknown) => void;
}

export interface MissingAssetCountChipProps {
  count: number;
  label: (count: number) => string;
  onJumpToFirst: () => void;
}

const badgeHitArea: CSSProperties = { minWidth: 28, minHeight: 28 };

const ACTIONS: ReadonlyArray<{
  id: MissingAssetRepairAction;
  labelKey: keyof Pick<MissingAssetRepairLabels, 'restoreFromTrash' | 'relinkLibraryAsset' | 'replaceLocalFile'>;
}> = [
  { id: 'restore-from-trash', labelKey: 'restoreFromTrash' },
  { id: 'relink-library-asset', labelKey: 'relinkLibraryAsset' },
  { id: 'replace-local-file', labelKey: 'replaceLocalFile' },
];

/**
 * Clickable missing/trash badge. Jump and repair are separate callbacks so
 * the board owner can keep geometry, crop, rotation, and frame membership.
 */
export function MissingAssetRepair({ assetId, reason, labels, onJumpTo, onAction, onError }: MissingAssetRepairProps) {
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<MissingAssetRepairAction | null>(null);
  const popoverId = useId();

  const runAction = async (action: MissingAssetRepairAction) => {
    if (busyAction) return;
    setBusyAction(action);
    try {
      await onAction(action, assetId);
      setOpen(false);
    } catch (error) {
      onError?.(action, error);
    } finally {
      setBusyAction(null);
    }
  };

  const status = reason === 'trash' ? labels.trashStatus : labels.missingStatus;
  const availableActions = reason === 'trash'
    ? ACTIONS
    : ACTIONS.filter((action) => action.id !== 'restore-from-trash');
  const handleKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <span className="sb-missing-repair" onKeyDown={handleKeyDown} onMouseDown={(event) => event.stopPropagation()}>
      <button
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`${labels.badge}: ${status}`}
        className="sb-missing-repair__badge"
        data-hover-tip={status}
        onClick={(event) => {
          event.stopPropagation();
          onJumpTo(assetId);
          setOpen((wasOpen) => !wasOpen);
        }}
        style={badgeHitArea}
        type="button"
      >
        {labels.badge}
      </button>
      {open && (
        <div aria-label={labels.repairActions} className="sb-missing-repair__panel" id={popoverId} role="group">
          <div className="sb-missing-repair__status">{status}</div>
          {availableActions.map((action) => (
            <button
              className="sb-missing-repair__action"
              disabled={busyAction !== null}
              key={action.id}
              onClick={() => void runAction(action.id)}
              onMouseDown={(event) => event.stopPropagation()}
              type="button"
            >
              {busyAction === action.id ? '…' : labels[action.labelKey]}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

/** Top-bar missing-count chip that can route to the first affected node. */
export function MissingAssetCountChip({ count, label, onJumpToFirst }: MissingAssetCountChipProps) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
  if (safeCount === 0) return null;

  return (
    <button
      aria-label={label(safeCount)}
      className="sb-missing-count-chip"
      data-hover-tip={label(safeCount)}
      onClick={onJumpToFirst}
      style={badgeHitArea}
      type="button"
    >
      {label(safeCount)}
    </button>
  );
}
