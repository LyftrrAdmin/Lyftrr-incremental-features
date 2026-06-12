'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/clerk-react';
import {
  fetchUserProfile,
  formToPatch,
  patchUserProfile,
  profileToForm,
  type ProfileForm,
} from '@/lib/user-profile';

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

// Skills are stored as snake_case keys (e.g. "problem_solving"); render them human-readable.
function humanizeSkill(key: string): string {
  return key
    .split('_')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function SectionLabel({ children }: { children: string }) {
  return <p className="mb-2 text-xs text-text-muted">{children}</p>;
}

// Avatar shows the photo when it loads, otherwise an initials badge.
// Falls back on a missing URL or a broken/404 image (which otherwise renders as a black box).
function Avatar({ url, name }: { url: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  const showImage = url && !broken;

  return showImage ? (
    <img
      src={url}
      alt={name}
      onError={() => setBroken(true)}
      className="h-20 w-20 shrink-0 rounded-full object-cover"
    />
  ) : (
    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-accent-cyan/20">
      <span className="font-display text-2xl font-bold text-accent-cyan">{getInitials(name)}</span>
    </div>
  );
}

function SkillPill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-2xl border border-accent-cyan px-3 py-1 text-xs text-accent-cyan">
      {humanizeSkill(label)}
    </span>
  );
}

function EditableSkillPill({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-2xl border border-accent-cyan px-3 py-1 text-xs text-accent-cyan">
      {label}
      <button
        type="button"
        onClick={onRemove}
        className="leading-none text-accent-cyan/80 transition-colors hover:text-accent-cyan"
        aria-label={`Remove ${label}`}
      >
        ×
      </button>
    </span>
  );
}

function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs text-text-muted">{label}</label>
      {children}
    </div>
  );
}

const inputClass =
  'w-full rounded-lg border-0 bg-elevated px-3 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent-cyan';

function ProfileView({
  profile,
  onEdit,
}: {
  profile: ProfileForm;
  onEdit: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-4">
        <Avatar url={profile.avatarUrl} name={profile.fullName} />

        <div className="min-w-0 space-y-1">
          <h2 className="font-display text-2xl font-bold leading-tight text-text-primary">
            {profile.fullName}
          </h2>
          <p className="text-sm leading-snug text-text-muted">{profile.headline}</p>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="inline-flex items-center rounded-[10px] bg-accent-purple/20 px-3.5 py-1 text-xs font-medium text-accent-purple">
              {profile.levelLabel}
            </span>
            <span className="text-xs leading-snug text-text-muted">
              {profile.industry} · {profile.functionShort}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-6 space-y-5">
        <div>
          <SectionLabel>Bio</SectionLabel>
          <p className="text-sm leading-relaxed text-text-primary">{profile.bio}</p>
        </div>

        <div>
          <SectionLabel>Skills</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {profile.skills.map((skill) => (
              <SkillPill key={skill} label={skill} />
            ))}
          </div>
        </div>

        <div>
          <SectionLabel>Career Stage</SectionLabel>
          <p className="text-sm font-semibold text-text-primary">{profile.careerStage}</p>
        </div>

        <div className="-mt-1 flex gap-12">
          <div>
            <p className="mb-1 text-xs text-text-muted">ROI (Public)</p>
            <p className="text-xl font-bold leading-tight text-accent-gold">{profile.roiPublic}</p>
          </div>
          <div>
            <p className="mb-1 text-xs text-text-muted">Sessions</p>
            <p className="text-xl font-bold leading-tight text-accent-cyan">{profile.sessions}</p>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onEdit}
        className="mt-10 w-fit rounded-lg bg-accent-cyan px-6 py-1.5 text-sm font-semibold text-black transition-opacity hover:opacity-90"
      >
        Edit Profile
      </button>
    </div>
  );
}

function ProfileEdit({
  draft,
  onChange,
  onSave,
  onCancel,
  saving,
}: {
  draft: ProfileForm;
  onChange: (next: ProfileForm) => void;
  onSave: () => void;
  onCancel: () => void;
  saving?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const skillInputRef = useRef<HTMLInputElement>(null);
  const [addingSkill, setAddingSkill] = useState(false);
  const [newSkill, setNewSkill] = useState('');

  function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    onChange({ ...draft, avatarUrl: url });
  }

  function addSkill() {
    const trimmed = newSkill.trim();
    if (!trimmed || draft.skills.includes(trimmed)) {
      setAddingSkill(false);
      setNewSkill('');
      return;
    }
    onChange({ ...draft, skills: [...draft.skills, trimmed] });
    setNewSkill('');
    setAddingSkill(false);
  }

  function removeSkill(skill: string) {
    onChange({ ...draft, skills: draft.skills.filter((s) => s !== skill) });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mb-5 flex flex-col items-start">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex h-20 w-20 items-center justify-center rounded-full border border-dashed border-divider/50 bg-transparent transition-colors hover:border-text-muted"
          aria-label="Upload profile photo"
        >
          {draft.avatarUrl ? (
            <img src={draft.avatarUrl} alt="" className="h-full w-full rounded-full object-cover" />
          ) : (
            <span className="text-2xl text-text-muted">+</span>
          )}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handlePhotoChange}
        />
        <p className="mt-2 text-xs text-text-muted">Click to upload photo</p>
      </div>

      <div className="space-y-4">
        <FormField label="Full Name">
          <input
            type="text"
            value={draft.fullName}
            disabled={saving}
            onChange={(e) => onChange({ ...draft, fullName: e.target.value })}
            className={inputClass}
          />
        </FormField>

        <FormField label="Headline">
          <input
            type="text"
            value={draft.headline}
            disabled={saving}
            onChange={(e) => onChange({ ...draft, headline: e.target.value })}
            className={inputClass}
            placeholder="Role at Company"
          />
        </FormField>

        <FormField label="Bio">
          <textarea
            value={draft.bio}
            disabled={saving}
            onChange={(e) => onChange({ ...draft, bio: e.target.value })}
            rows={4}
            className={`${inputClass} resize-none`}
          />
        </FormField>

        <div>
          <SectionLabel>Skills (add/remove)</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {draft.skills.map((skill) => (
              <EditableSkillPill key={skill} label={skill} onRemove={() => removeSkill(skill)} />
            ))}
            {addingSkill ? (
              <span className="inline-flex items-center gap-1 rounded-2xl border border-dashed border-divider px-3 py-1">
                <input
                  ref={skillInputRef}
                  type="text"
                  value={newSkill}
                  onChange={(e) => setNewSkill(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSkill();
                    }
                    if (e.key === 'Escape') {
                      setAddingSkill(false);
                      setNewSkill('');
                    }
                  }}
                  onBlur={addSkill}
                  className="w-24 bg-transparent text-xs text-text-primary focus:outline-none"
                  autoFocus
                />
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setAddingSkill(true)}
                className="inline-flex items-center rounded-2xl border border-dashed border-divider px-3 py-1 text-xs text-text-muted transition-colors hover:border-text-muted hover:text-text-secondary"
              >
                + Add Skill
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <FormField label="Industry">
            <input
              type="text"
              value={draft.industry}
              disabled={saving}
              onChange={(e) => onChange({ ...draft, industry: e.target.value })}
              className={inputClass}
            />
          </FormField>
          <FormField label="Function">
            <input
              type="text"
              value={draft.function}
              disabled={saving}
              onChange={(e) =>
                onChange({
                  ...draft,
                  function: e.target.value,
                  functionShort: e.target.value.split(/\s+/)[0] ?? '',
                })
              }
              className={inputClass}
            />
          </FormField>
        </div>

        <FormField label="Target Role">
          <input
            type="text"
            value={draft.targetRole}
            disabled={saving}
            onChange={(e) => onChange({ ...draft, targetRole: e.target.value })}
            className={inputClass}
          />
        </FormField>

        <FormField label="Career Goal">
          <textarea
            value={draft.careerGoal}
            disabled={saving}
            onChange={(e) => onChange({ ...draft, careerGoal: e.target.value })}
            rows={3}
            className={`${inputClass} resize-none`}
          />
        </FormField>
      </div>

      <div className="mt-8 flex gap-3">
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="rounded-lg bg-accent-cyan px-6 py-1.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg bg-elevated px-6 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:bg-card disabled:opacity-50"
        >
          Cancel
        </button>
      </div>

      <div className="mt-6 rounded-lg border border-accent-gold/60 bg-accent-gold/10 px-4 py-3">
        <p className="text-xs leading-relaxed text-accent-gold">
          Note: Changing target role, industry, or skills may prompt trajectory recalculation (7-day
          cooldown applies).
        </p>
      </div>
    </div>
  );
}

export default function DashboardProfilePage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [profile, setProfile] = useState<ProfileForm | null>(null);
  const [draft, setDraft] = useState<ProfileForm | null>(null);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    fetchUserProfile(ac.signal)
      .then((data) => {
        const form = profileToForm(data);
        setProfile(form);
        setDraft(form);
      })
      .catch(() => {
        if (!ac.signal.aborted) setError('Could not load profile.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [isLoaded, isSignedIn]);

  const saveChanges = useCallback(async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await patchUserProfile(formToPatch(draft));
      const form = profileToForm(updated);
      setProfile(form);
      setDraft(form);
      setEditing(false);
    } catch {
      setError('Could not save changes.');
    } finally {
      setSaving(false);
    }
  }, [draft]);

  if (!isLoaded || (isSignedIn && loading && !profile)) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-muted">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-text-secondary">Sign in to view your profile.</p>
      </div>
    );
  }

  if (!profile || !draft) {
    return (
      <div className="flex h-full items-center justify-center px-8">
        <p className="text-sm text-accent-red" role="alert">
          {error ?? 'Could not load profile.'}
        </p>
      </div>
    );
  }

  function startEdit() {
    setDraft(profile);
    setError(null);
    setEditing(true);
  }

  function cancelEdit() {
    setDraft(profile);
    setError(null);
    setEditing(false);
  }

  return (
    <div className="px-3 pb-8 pt-4 sm:px-4 lg:px-6">
      {error && (
        <p className="mx-auto mb-4 max-w-2xl px-4 text-sm text-accent-red sm:px-6" role="alert">
          {error}
        </p>
      )}
      <div className="mx-auto w-full max-w-2xl px-4 pb-8 pt-2 sm:px-6">
        {editing ? (
          <ProfileEdit
            draft={draft}
            onChange={setDraft}
            onSave={() => void saveChanges()}
            onCancel={cancelEdit}
            saving={saving}
          />
        ) : (
          <ProfileView profile={profile} onEdit={startEdit} />
        )}
      </div>
    </div>
  );
}
