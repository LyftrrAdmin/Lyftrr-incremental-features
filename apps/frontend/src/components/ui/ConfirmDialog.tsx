'use client';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  confirmingLabel?: string;
  cancelLabel?: string;
  submitting?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Centered confirm/cancel modal — the "Make Primary" / "Delete Session"
 * style pattern (dark card over a dimmed backdrop, teal confirm button). */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  confirmingLabel,
  cancelLabel = 'Cancel',
  submitting = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="w-full max-w-sm rounded-[20px] bg-dash-card-bg p-6 text-center">
        <h3 className="font-outfit text-lg font-semibold text-white">{title}</h3>
        <p className="mt-2 font-urbanist text-sm text-dash-text-faint">{message}</p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="rounded-[10px] border border-dash-panel-border px-6 py-2.5 font-outfit text-sm font-semibold text-auth-text transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className="rounded-[10px] bg-dash-primary-btn-bg px-6 py-2.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? confirmingLabel ?? confirmLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
