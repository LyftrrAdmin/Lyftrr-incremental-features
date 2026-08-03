'use client';

import { useEffect, useState } from 'react';
import { updateSessionAgenda, type SessionAgendaItem, type SessionDetail } from '@/lib/sessions';

const MAX_ITEMS = 10;
const EMPTY_ITEM: SessionAgendaItem = { label: '', duration_minutes: 10 };

/** Lifter sets/edits the session-specific agenda shown on the Live Session screen. */
export function AgendaEditorModal({
  session,
  open,
  onClose,
  onSaved,
}: {
  session: SessionDetail | null;
  open: boolean;
  onClose: () => void;
  onSaved: (agenda: SessionAgendaItem[]) => void;
}) {
  const [items, setItems] = useState<SessionAgendaItem[]>([EMPTY_ITEM]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setItems(session.agenda && session.agenda.length > 0 ? session.agenda : [EMPTY_ITEM]);
    setError(null);
  }, [session]);

  if (!open || !session) return null;

  const updateItem = (index: number, patch: Partial<SessionAgendaItem>) => {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const addItem = () => {
    if (items.length >= MAX_ITEMS) return;
    setItems((prev) => [...prev, EMPTY_ITEM]);
  };

  const validItems = items
    .map((item) => ({ label: item.label.trim(), duration_minutes: item.duration_minutes }))
    .filter((item) => item.label.length > 0 && item.duration_minutes > 0);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateSessionAgenda(session.id, validItems);
      onSaved(updated.agenda ?? []);
      onClose();
    } catch {
      setError('Could not save the agenda — please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[4px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="agenda-editor-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[560px] rounded-[28px] border border-dash-panel-border bg-dash-panel-bg p-6 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.08)] sm:p-8"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="agenda-editor-modal-title" className="font-outfit text-xl font-semibold text-auth-text">
          Session Agenda
        </h2>
        <p className="mt-1 font-outfit text-sm text-dash-text-quiet">
          Shown to both of you on the Live Session screen — {session.topic}.
        </p>

        <div className="mt-6 flex flex-col gap-3">
          {items.map((item, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                type="text"
                value={item.label}
                onChange={(event) => updateItem(index, { label: event.target.value })}
                placeholder="e.g. Trajectory review"
                maxLength={200}
                className="h-11 flex-1 rounded-[10px] bg-auth-input px-3 font-outfit text-sm text-white outline-none placeholder:text-auth-placeholder"
              />
              <input
                type="number"
                min={1}
                max={180}
                value={item.duration_minutes}
                onChange={(event) => updateItem(index, { duration_minutes: Number(event.target.value) })}
                aria-label="Minutes"
                className="h-11 w-20 rounded-[10px] bg-auth-input px-3 font-outfit text-sm text-white outline-none"
              />
              <span className="font-outfit text-xs text-dash-text-quiet">min</span>
              <button
                type="button"
                aria-label="Remove item"
                onClick={() => removeItem(index)}
                disabled={items.length === 1}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-dash-text-quiet transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-30"
              >
                ×
              </button>
            </div>
          ))}
          {items.length < MAX_ITEMS && (
            <button
              type="button"
              onClick={addItem}
              className="self-start font-outfit text-sm text-accent-cyan transition-opacity hover:opacity-80"
            >
              + Add item
            </button>
          )}
        </div>

        {error && <p className="mt-3 font-outfit text-sm text-dash-badge-red">{error}</p>}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="dash-cancel-btn-gradient-border flex h-11 flex-1 items-center justify-center rounded-[10px] font-outfit text-sm text-dash-view-profile-text transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="flex h-11 flex-1 items-center justify-center rounded-[10px] bg-auth-btn font-outfit text-sm text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save Agenda'}
          </button>
        </div>
      </div>
    </div>
  );
}
