'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  fetchReferralRewardTiers,
  createReferralRewardTier,
  updateReferralRewardTier,
  formatRewardLabel,
  type ReferralRewardTier,
  type ReferralRewardTierInput,
  type ReferralRewardType,
  type ReferralNoSubscriptionBehavior,
} from '@/lib/referrals';

const REWARD_TYPE_LABEL: Record<ReferralRewardType, string> = {
  free_month: 'Free month',
  discount_pct: 'Discount %',
  discount_flat_inr: 'Discount ₹',
};

const NO_SUB_BEHAVIOR_LABEL: Record<ReferralNoSubscriptionBehavior, string> = {
  grant_free_month_of_plan: 'Grant a plan immediately',
  bank_credit: 'Bank credit for later',
  exclude: 'Exclude (no reward)',
};

interface Draft {
  conversionsRequired: string;
  rewardType: ReferralRewardType;
  rewardValue: string;
  rewardPlanSlug: string;
  noSubscriptionBehavior: ReferralNoSubscriptionBehavior;
  isActive: boolean;
}

const EMPTY_DRAFT: Draft = {
  conversionsRequired: '',
  rewardType: 'free_month',
  rewardValue: '',
  rewardPlanSlug: '',
  noSubscriptionBehavior: 'grant_free_month_of_plan',
  isActive: true,
};

function tierToDraft(tier: ReferralRewardTier): Draft {
  return {
    conversionsRequired: String(tier.conversionsRequired),
    rewardType: tier.rewardType,
    rewardValue: tier.rewardValue !== null ? String(tier.rewardValue) : '',
    rewardPlanSlug: tier.rewardPlanSlug ?? '',
    noSubscriptionBehavior: tier.noSubscriptionBehavior,
    isActive: tier.isActive,
  };
}

function draftToInput(draft: Draft): ReferralRewardTierInput | null {
  const conversionsRequired = Number(draft.conversionsRequired);
  if (!Number.isInteger(conversionsRequired) || conversionsRequired <= 0) return null;

  const rewardValue = draft.rewardValue.trim() === '' ? null : Number(draft.rewardValue);
  if (rewardValue !== null && (!Number.isInteger(rewardValue) || rewardValue <= 0)) return null;
  if (draft.rewardType !== 'free_month' && rewardValue === null) return null;
  if (draft.rewardType === 'free_month' && draft.noSubscriptionBehavior === 'bank_credit') return null;

  return {
    conversionsRequired,
    rewardType: draft.rewardType,
    rewardValue,
    rewardPlanSlug: draft.rewardPlanSlug.trim() === '' ? null : draft.rewardPlanSlug.trim(),
    noSubscriptionBehavior: draft.noSubscriptionBehavior,
    isActive: draft.isActive,
  };
}

function DraftRow({
  draft,
  onChange,
  disabled,
}: {
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
  disabled: boolean;
}) {
  return (
    <>
      <td className="px-6 py-3">
        <input
          type="number"
          min={1}
          value={draft.conversionsRequired}
          onChange={(e) => onChange({ conversionsRequired: e.target.value })}
          disabled={disabled}
          className="w-20 rounded-[10px] border border-dash-input-border bg-dash-input-bg px-2.5 py-1.5 text-sm text-auth-text outline-none focus:border-brand-cyan disabled:opacity-50"
        />
      </td>
      <td className="px-6 py-3">
        <select
          value={draft.rewardType}
          onChange={(e) => onChange({ rewardType: e.target.value as ReferralRewardType })}
          disabled={disabled}
          className="rounded-[10px] border border-dash-input-border bg-dash-input-bg px-2 py-1.5 text-sm text-auth-text outline-none focus:border-brand-cyan disabled:opacity-50"
        >
          {Object.entries(REWARD_TYPE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </td>
      <td className="px-6 py-3">
        <input
          type="number"
          min={1}
          placeholder={draft.rewardType === 'free_month' ? 'n/a' : 'required'}
          value={draft.rewardValue}
          onChange={(e) => onChange({ rewardValue: e.target.value })}
          disabled={disabled}
          className="w-24 rounded-[10px] border border-dash-input-border bg-dash-input-bg px-2.5 py-1.5 text-sm text-auth-text outline-none focus:border-brand-cyan disabled:opacity-50"
        />
      </td>
      <td className="px-6 py-3">
        <input
          type="text"
          placeholder="plan slug"
          value={draft.rewardPlanSlug}
          onChange={(e) => onChange({ rewardPlanSlug: e.target.value })}
          disabled={disabled}
          className="w-32 rounded-[10px] border border-dash-input-border bg-dash-input-bg px-2.5 py-1.5 text-sm text-auth-text outline-none focus:border-brand-cyan disabled:opacity-50"
        />
      </td>
      <td className="px-6 py-3">
        <select
          value={draft.noSubscriptionBehavior}
          onChange={(e) => onChange({ noSubscriptionBehavior: e.target.value as ReferralNoSubscriptionBehavior })}
          disabled={disabled}
          className="rounded-[10px] border border-dash-input-border bg-dash-input-bg px-2 py-1.5 text-sm text-auth-text outline-none focus:border-brand-cyan disabled:opacity-50"
        >
          {Object.entries(NO_SUB_BEHAVIOR_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </td>
      <td className="px-6 py-3 text-center">
        <input
          type="checkbox"
          checked={draft.isActive}
          onChange={(e) => onChange({ isActive: e.target.checked })}
          disabled={disabled}
          className="h-4 w-4 accent-brand-cyan"
        />
      </td>
    </>
  );
}

export default function ReferralRewardTiersPage() {
  const [tiers, setTiers] = useState<ReferralRewardTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [newDraft, setNewDraft] = useState<Draft>(EMPTY_DRAFT);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<Draft>(EMPTY_DRAFT);

  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchReferralRewardTiers();
      setTiers(data.sort((a, b) => a.conversionsRequired - b.conversionsRequired));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reward tiers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit(tier: ReferralRewardTier) {
    setEditingId(tier.id);
    setEditDraft(tierToDraft(tier));
    setNotice(null);
    setError(null);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit(id: string) {
    const input = draftToInput(editDraft);
    if (!input) {
      setError('Check the tier fields — a discount tier needs a positive reward value, and a free-month tier cannot use "bank credit".');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateReferralRewardTier(id, input);
      setNotice(`Updated the ${input.conversionsRequired}-referral tier.`);
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tier.');
    } finally {
      setBusy(false);
    }
  }

  async function saveNew() {
    const input = draftToInput(newDraft);
    if (!input) {
      setError('Check the tier fields — a discount tier needs a positive reward value, and a free-month tier cannot use "bank credit".');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createReferralRewardTier(input);
      setNotice(`Created the ${input.conversionsRequired}-referral tier.`);
      setCreating(false);
      setNewDraft(EMPTY_DRAFT);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create tier.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">Referral Reward Tiers</h1>
          <p className="mt-1 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            Configure how many converted referrals unlock a reward, and what that reward is.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreating(true);
            setNewDraft(EMPTY_DRAFT);
            setEditingId(null);
          }}
          disabled={creating}
          className="brand-gradient-bg shrink-0 rounded-[10px] px-5 py-2.5 font-outfit text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          New Tier
        </button>
      </div>

      {notice && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-success-green/30 bg-dash-success-green/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-success-green">{notice}</p>
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-[20px] border-[0.5px] border-dash-badge-red/30 bg-dash-badge-red/10 px-5 py-4">
          <p className="font-outfit text-sm text-dash-badge-red">{error}</p>
        </div>
      )}

      {loading ? (
        <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
      ) : (
        <div className="overflow-x-auto rounded-[30px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg shadow-[0_0_15px_0_rgba(0,0,0,0.08)]">
          <table className="w-full font-outfit text-sm">
            <thead>
              <tr className="border-b border-dash-card-divider text-left text-xs font-medium uppercase tracking-wider text-dash-text-quiet">
                <th className="px-6 py-4">Referrals</th>
                <th className="px-6 py-4">Reward</th>
                <th className="px-6 py-4">Value</th>
                <th className="px-6 py-4">Plan slug</th>
                <th className="px-6 py-4">If no subscription</th>
                <th className="px-6 py-4 text-center">Active</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {creating && (
                <tr className="border-b border-dash-card-divider bg-white/[0.02]">
                  <DraftRow draft={newDraft} onChange={(patch) => setNewDraft((prev) => ({ ...prev, ...patch }))} disabled={busy} />
                  <td className="whitespace-nowrap px-6 py-3 text-right">
                    <button
                      onClick={() => void saveNew()}
                      disabled={busy}
                      className="rounded-[10px] bg-dash-success-green px-3.5 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busy ? '…' : 'Create'}
                    </button>
                    <button
                      onClick={() => setCreating(false)}
                      disabled={busy}
                      className="ml-2 rounded-[10px] border border-dash-input-border bg-transparent px-3.5 py-1.5 text-xs font-semibold text-dash-text-quiet transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </td>
                </tr>
              )}

              {tiers.length === 0 && !creating ? (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center">
                    <p className="font-outfit text-sm text-dash-text-quiet">
                      No reward tiers configured yet — referrers won&apos;t receive anything until at least one exists.
                    </p>
                  </td>
                </tr>
              ) : (
                tiers.map((tier) => {
                  const isEditing = editingId === tier.id;
                  return (
                    <tr key={tier.id} className="border-b border-dash-card-divider transition-colors last:border-b-0 hover:bg-white/[0.02]">
                      {isEditing ? (
                        <DraftRow draft={editDraft} onChange={(patch) => setEditDraft((prev) => ({ ...prev, ...patch }))} disabled={busy} />
                      ) : (
                        <>
                          <td className="px-6 py-3 text-dash-text-body">{tier.conversionsRequired}</td>
                          <td className="px-6 py-3 text-dash-text-body">{REWARD_TYPE_LABEL[tier.rewardType]}</td>
                          <td className="px-6 py-3 text-dash-text-body">
                            {formatRewardLabel(tier.rewardType, tier.rewardValue)}
                          </td>
                          <td className="px-6 py-3 font-mono text-xs text-dash-text-quiet">{tier.rewardPlanSlug ?? '—'}</td>
                          <td className="px-6 py-3 text-dash-text-body">{NO_SUB_BEHAVIOR_LABEL[tier.noSubscriptionBehavior]}</td>
                          <td className="px-6 py-3 text-center">
                            <span
                              className={`inline-flex h-[25px] items-center justify-center rounded-md px-3 font-outfit text-xs ${
                                tier.isActive
                                  ? 'bg-dash-success-green/15 text-dash-success-green'
                                  : 'bg-dash-badge-red/15 text-dash-badge-red'
                              }`}
                            >
                              {tier.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                        </>
                      )}
                      <td className="whitespace-nowrap px-6 py-3 text-right">
                        {isEditing ? (
                          <>
                            <button
                              onClick={() => void saveEdit(tier.id)}
                              disabled={busy}
                              className="rounded-[10px] bg-dash-success-green px-3.5 py-1.5 text-xs font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {busy ? '…' : 'Save'}
                            </button>
                            <button
                              onClick={cancelEdit}
                              disabled={busy}
                              className="ml-2 rounded-[10px] border border-dash-input-border bg-transparent px-3.5 py-1.5 text-xs font-semibold text-dash-text-quiet transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => startEdit(tier)}
                            disabled={creating}
                            className="rounded-[10px] border border-dash-input-border bg-transparent px-3.5 py-1.5 text-xs font-semibold text-auth-text transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
