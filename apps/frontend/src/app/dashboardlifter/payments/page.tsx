'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { LifterTopBar } from '@/components/ui/LifterTopBar';
import {
  fetchFundAccounts,
  registerFundAccount,
  FundAccountError,
  type FundAccount,
  type FundAccountType,
} from '@/lib/lifter-fund-accounts';
import {
  fetchLifterEarnings,
  fetchLifterPayouts,
  type LifterEarnings,
  type LifterPayouts,
} from '@/lib/lifter-earnings';

const INPUT_CLASS =
  'w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-[16px] text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder disabled:opacity-60 disabled:cursor-not-allowed';
const LABEL_CLASS = 'mb-1.5 block font-outfit text-sm text-dash-text-quiet';

const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const VPA_PATTERN = /^[\w.+-]+@[\w.-]+$/;

const TABS = ['Overview', 'Payout Account'] as const;
type Tab = (typeof TABS)[number];

function maskedTypeLabel(type: FundAccountType): string {
  return type === 'vpa' ? 'UPI ID' : 'Bank Account';
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[20px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-5">
      <p className="font-outfit text-xs text-dash-text-quiet">{label}</p>
      <p className="mt-1.5 font-outfit text-2xl font-semibold text-auth-text">{value}</p>
    </div>
  );
}

// Covers both lifter_payouts.status (queued/processing/processed/failed/reversed)
// and session_payments.status (in_escrow/released/refunded/payout_reversed) —
// StatusPill is shared across the Payout History and Per-Session Breakdown lists.
const PAYOUT_STATUS_STYLE: Record<string, string> = {
  processed: 'border-dash-success-green/30 bg-dash-success-green/15 text-dash-success-green',
  released: 'border-dash-success-green/30 bg-dash-success-green/15 text-dash-success-green',
  queued: 'border-dash-tag-blue-text/30 bg-dash-tag-blue-bg text-dash-tag-blue-text',
  processing: 'border-dash-tag-blue-text/30 bg-dash-tag-blue-bg text-dash-tag-blue-text',
  in_escrow: 'border-dash-tag-blue-text/30 bg-dash-tag-blue-bg text-dash-tag-blue-text',
  failed: 'border-dash-badge-red/30 bg-dash-badge-red/15 text-dash-badge-red',
  reversed: 'border-dash-badge-red/30 bg-dash-badge-red/15 text-dash-badge-red',
  refunded: 'border-dash-badge-red/30 bg-dash-badge-red/15 text-dash-badge-red',
  payout_reversed: 'border-dash-badge-red/30 bg-dash-badge-red/15 text-dash-badge-red',
};

function StatusPill({ status }: { status: string }) {
  const style = PAYOUT_STATUS_STYLE[status] ?? 'border-dash-card-border bg-dash-panel-bg text-dash-text-quiet';
  return (
    <span className={`shrink-0 rounded border px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${style}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

function EarningsOverview({ earnings, payouts }: { earnings: LifterEarnings; payouts: LifterPayouts }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total Earned" value={formatInr(earnings.summary.total_earned_paise)} />
        <StatCard label="This Month" value={formatInr(earnings.summary.current_month_earned_paise)} />
        <StatCard label="In Escrow" value={formatInr(earnings.summary.in_escrow_paise)} />
        <StatCard label="Released" value={formatInr(earnings.summary.released_paise)} />
      </div>

      <section className="mt-6 rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
        <h2 className="font-outfit text-lg font-semibold text-auth-text">Upcoming Payouts</h2>
        {payouts.upcoming.length === 0 ? (
          <p className="mt-2 font-urbanist text-sm text-dash-text-faint">
            No sessions currently held in escrow.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {payouts.upcoming.map((row) => (
              <div
                key={row.session_payment_id}
                className="flex items-center justify-between gap-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3.5"
              >
                <div>
                  <p className="font-outfit text-[15px] font-semibold text-auth-text">{row.session_topic}</p>
                  <p className="mt-0.5 font-outfit text-xs text-dash-text-quiet">
                    {row.riser_name}
                    {row.escrow_release_at && ` · releases ${formatDate(row.escrow_release_at)}`}
                  </p>
                </div>
                <p className="shrink-0 font-outfit text-[15px] font-semibold text-auth-text">
                  {formatInr(row.amount_paise)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mt-6 rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
        <h2 className="font-outfit text-lg font-semibold text-auth-text">Payout History</h2>
        {payouts.history.length === 0 ? (
          <p className="mt-2 font-urbanist text-sm text-dash-text-faint">No payouts yet.</p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {payouts.history.map((row) => (
              <div
                key={row.id}
                className="flex items-center justify-between gap-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate font-outfit text-[15px] font-semibold text-auth-text">{row.session_topic}</p>
                  <p className="mt-0.5 font-outfit text-xs text-dash-text-quiet">
                    {row.riser_name} · {formatDate(row.created_at)}
                    {row.utr && ` · UTR ${row.utr}`}
                  </p>
                  {row.failure_reason && (
                    <p className="mt-1 font-outfit text-xs text-dash-badge-red">{row.failure_reason}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <p className="font-outfit text-[15px] font-semibold text-auth-text">{formatInr(row.amount_paise)}</p>
                  <StatusPill status={row.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mt-6 rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
        <h2 className="font-outfit text-lg font-semibold text-auth-text">Per-Session Breakdown</h2>
        {earnings.sessions.length === 0 ? (
          <p className="mt-2 font-urbanist text-sm text-dash-text-faint">No sessions yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="font-outfit text-xs text-dash-text-quiet">
                  <th className="pb-2 pr-4 font-medium">Session</th>
                  <th className="pb-2 pr-4 font-medium">Riser</th>
                  <th className="pb-2 pr-4 font-medium">Gross</th>
                  <th className="pb-2 pr-4 font-medium">Commission</th>
                  <th className="pb-2 pr-4 font-medium">Net</th>
                  <th className="pb-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {earnings.sessions.map((s) => (
                  <tr key={s.id} className="border-t border-dash-panel-border font-outfit text-sm text-auth-text">
                    <td className="py-2.5 pr-4">{s.session_topic}</td>
                    <td className="py-2.5 pr-4 text-dash-text-quiet">{s.riser_name}</td>
                    <td className="py-2.5 pr-4">{formatInr(s.amount_paise)}</td>
                    <td className="py-2.5 pr-4 text-dash-text-quiet">-{formatInr(s.platform_fee_paise)}</td>
                    <td className="py-2.5 pr-4 font-semibold">{formatInr(s.lifter_payout_paise)}</td>
                    <td className="py-2.5">
                      <StatusPill status={s.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export default function LifterPaymentsPage() {
  const [activeTab, setActiveTab] = useState<Tab>('Overview');

  const [earnings, setEarnings] = useState<LifterEarnings | null>(null);
  const [payouts, setPayouts] = useState<LifterPayouts | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<FundAccount[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  const [accountType, setAccountType] = useState<FundAccountType>('vpa');
  const [vpaAddress, setVpaAddress] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitReason, setSubmitReason] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadAccounts = useCallback(async (signal?: AbortSignal) => {
    setAccountsLoading(true);
    setAccountsError(null);
    try {
      const items = await fetchFundAccounts(signal);
      if (signal?.aborted) return;
      setAccounts(items);
    } catch {
      if (signal?.aborted) return;
      setAccountsError('Could not load your payout account. Try refreshing.');
    } finally {
      if (!signal?.aborted) setAccountsLoading(false);
    }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    void loadAccounts(ac.signal);
    return () => ac.abort();
  }, [loadAccounts]);

  useEffect(() => {
    const ac = new AbortController();
    void (async () => {
      setOverviewLoading(true);
      setOverviewError(null);
      try {
        const [earningsRes, payoutsRes] = await Promise.all([
          fetchLifterEarnings(ac.signal),
          fetchLifterPayouts(ac.signal),
        ]);
        if (ac.signal.aborted) return;
        setEarnings(earningsRes);
        setPayouts(payoutsRes);
      } catch {
        if (ac.signal.aborted) return;
        setOverviewError('Could not load your earnings. Try refreshing.');
      } finally {
        if (!ac.signal.aborted) setOverviewLoading(false);
      }
    })();
    return () => ac.abort();
  }, []);

  const activeAccount = accounts.find((a) => a.active) ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFieldError(null);
    setSubmitError(null);
    setSubmitReason(null);
    setSuccessMessage(null);

    if (accountType === 'vpa') {
      if (!VPA_PATTERN.test(vpaAddress.trim())) {
        setFieldError('Enter a valid UPI ID, e.g. yourname@bank');
        return;
      }
    } else {
      if (!bankName.trim()) {
        setFieldError('Enter the name on the account.');
        return;
      }
      if (!IFSC_PATTERN.test(bankIfsc.trim().toUpperCase())) {
        setFieldError('Enter a valid 11-character IFSC code, e.g. HDFC0001234');
        return;
      }
      if (!/^\d{9,18}$/.test(bankAccountNumber.trim())) {
        setFieldError('Enter a valid account number (9–18 digits).');
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = await registerFundAccount(
        accountType === 'vpa'
          ? { account_type: 'vpa', vpa: { address: vpaAddress.trim() } }
          : {
              account_type: 'bank_account',
              bank_account: {
                name: bankName.trim(),
                ifsc: bankIfsc.trim().toUpperCase(),
                account_number: bankAccountNumber.trim(),
              },
            },
      );
      setSuccessMessage(
        result.registered_name
          ? `Verified and saved — payouts will go to "${result.registered_name}".`
          : 'Verified and saved as your payout account.',
      );
      setVpaAddress('');
      setBankName('');
      setBankIfsc('');
      setBankAccountNumber('');
      await loadAccounts();
    } catch (err) {
      if (err instanceof FundAccountError) {
        setSubmitReason(err.reason ?? null);
        setSubmitError(
          err.message === 'fund_account_verification_pending'
            ? 'Verification is taking longer than expected.'
            : err.message === 'fund_account_validation_failed'
              ? 'This account could not be verified.'
              : err.message === 'razorpayx_not_configured'
                ? 'Payouts are not configured yet — contact support.'
                : 'Could not save this account. Try again.',
        );
      } else {
        setSubmitError('Could not save this account. Try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <LifterTopBar />
      <main className="mx-auto max-w-[900px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <Link href="/dashboardlifter" className="font-outfit text-sm text-dash-text-quiet hover:text-auth-text">
            ← Back to Dashboard
          </Link>
          <h1 className="mt-2 font-outfit text-2xl font-semibold text-white lg:text-[30px]">Earnings &amp; Payouts</h1>
          <p className="mt-1 font-urbanist text-sm text-dash-text-faint">
            Track what you&apos;ve earned and manage where it gets sent.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Earnings and payouts"
          className="relative mb-6 inline-flex h-[42px] w-[300px] items-center rounded-[15px] bg-black p-1.5 shadow-[inset_0_0_0_1px_rgba(153,153,153,0.3)]"
        >
          <div
            className="brand-gradient-bg pointer-events-none absolute bottom-1.5 left-1.5 top-1.5 w-[calc((100%-0.75rem)/2)] rounded-[10px] transition-transform duration-300 ease-in-out"
            style={{ transform: `translateX(${TABS.indexOf(activeTab) * 100}%)` }}
            aria-hidden
          />
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`relative z-10 flex-1 px-2 font-outfit text-sm font-medium transition-colors ${
                activeTab === tab ? 'text-dash-tab-active-text' : 'text-dash-tab-inactive-text'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {activeTab === 'Overview' ? (
          overviewLoading ? (
            <p className="font-urbanist text-sm text-dash-text-quiet">Loading…</p>
          ) : overviewError || !earnings || !payouts ? (
            <p className="font-urbanist text-sm text-dash-badge-red">{overviewError ?? 'Something went wrong.'}</p>
          ) : (
            <EarningsOverview earnings={earnings} payouts={payouts} />
          )
        ) : (
          <>
            {/* Current payout account */}
            <section className="mb-6 rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
              <h2 className="font-outfit text-lg font-semibold text-auth-text">Current Payout Account</h2>
              {accountsLoading ? (
                <p className="mt-2 font-urbanist text-sm text-dash-text-quiet">Loading…</p>
              ) : accountsError ? (
                <p className="mt-2 font-urbanist text-sm text-dash-badge-red">{accountsError}</p>
              ) : activeAccount ? (
                <div className="mt-3 flex items-center justify-between gap-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3.5">
                  <div>
                    <p className="font-outfit text-[16px] font-semibold text-auth-text">{activeAccount.display}</p>
                    <p className="mt-0.5 font-outfit text-xs text-dash-text-quiet">{maskedTypeLabel(activeAccount.account_type)}</p>
                  </div>
                  <span className="shrink-0 rounded border border-dash-success-green/30 bg-dash-success-green/15 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-dash-success-green">
                    Active
                  </span>
                </div>
              ) : (
                <p className="mt-2 font-urbanist text-sm text-dash-text-faint">
                  No payout account on file yet — you won&apos;t be able to accept session requests until you add one.
                </p>
              )}
            </section>

            {/* Add / replace */}
            <section className="rounded-[30px] border-[0.5px] border-dash-card-border bg-dash-card-bg p-6 shadow-[0_0_15px_0_rgba(0,0,0,0.08)] sm:p-8">
              <h2 className="font-outfit text-lg font-semibold text-auth-text">
                {activeAccount ? 'Replace Payout Account' : 'Add Payout Account'}
              </h2>
              {activeAccount && (
                <p className="mt-1 font-urbanist text-xs text-dash-text-faint">
                  Saving a new account below will replace the one currently active.
                </p>
              )}

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setAccountType('vpa')}
                  className={`rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold transition-colors ${
                    accountType === 'vpa' ? 'brand-gradient-bg text-white' : 'border-[0.5px] border-dash-card-border text-dash-text-quiet hover:text-auth-text'
                  }`}
                >
                  UPI ID
                </button>
                <button
                  type="button"
                  onClick={() => setAccountType('bank_account')}
                  className={`rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold transition-colors ${
                    accountType === 'bank_account' ? 'brand-gradient-bg text-white' : 'border-[0.5px] border-dash-card-border text-dash-text-quiet hover:text-auth-text'
                  }`}
                >
                  Bank Account
                </button>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-5 space-y-4">
                {accountType === 'vpa' ? (
                  <div>
                    <label htmlFor="vpa" className={LABEL_CLASS}>
                      UPI ID
                    </label>
                    <input
                      id="vpa"
                      type="text"
                      value={vpaAddress}
                      onChange={(e) => setVpaAddress(e.target.value)}
                      placeholder="yourname@bank"
                      disabled={submitting}
                      className={INPUT_CLASS}
                    />
                  </div>
                ) : (
                  <>
                    <div>
                      <label htmlFor="bank-name" className={LABEL_CLASS}>
                        Name on Account
                      </label>
                      <input
                        id="bank-name"
                        type="text"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="As it appears on your bank account"
                        disabled={submitting}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="bank-ifsc" className={LABEL_CLASS}>
                        IFSC Code
                      </label>
                      <input
                        id="bank-ifsc"
                        type="text"
                        value={bankIfsc}
                        onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                        placeholder="HDFC0001234"
                        disabled={submitting}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="bank-account-number" className={LABEL_CLASS}>
                        Account Number
                      </label>
                      <input
                        id="bank-account-number"
                        type="text"
                        inputMode="numeric"
                        value={bankAccountNumber}
                        onChange={(e) => setBankAccountNumber(e.target.value.replace(/\D/g, ''))}
                        placeholder="Account number"
                        disabled={submitting}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </>
                )}

                {fieldError && <p className="font-urbanist text-sm text-dash-badge-red">{fieldError}</p>}

                {submitError && (
                  <div className="rounded-[10px] border border-dash-badge-red/30 bg-dash-badge-red/10 px-3.5 py-2.5">
                    <p className="font-outfit text-sm text-dash-badge-red">{submitError}</p>
                    {submitReason && <p className="mt-1 font-urbanist text-xs text-dash-badge-red">{submitReason}</p>}
                  </div>
                )}

                {successMessage && (
                  <div className="rounded-[10px] border border-dash-success-green/30 bg-dash-success-green/10 px-3.5 py-2.5">
                    <p className="font-outfit text-sm text-dash-success-green">{successMessage}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="brand-gradient-bg w-full rounded-[10px] px-5 py-2.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? 'Verifying…' : 'Verify & Save'}
                </button>
                {submitting && (
                  <p className="text-center font-urbanist text-xs text-dash-text-quiet">
                    This can take a few seconds while we confirm the account.
                  </p>
                )}
              </form>
            </section>
          </>
        )}
      </main>
    </>
  );
}
