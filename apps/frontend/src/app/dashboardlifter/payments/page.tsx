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

const INPUT_CLASS =
  'w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-[16px] text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder disabled:opacity-60 disabled:cursor-not-allowed';
const LABEL_CLASS = 'mb-1.5 block font-outfit text-sm text-dash-text-quiet';

const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const VPA_PATTERN = /^[\w.+-]+@[\w.-]+$/;

function maskedTypeLabel(type: FundAccountType): string {
  return type === 'vpa' ? 'UPI ID' : 'Bank Account';
}

export default function LifterPaymentsPage() {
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
      <main className="mx-auto max-w-[640px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <Link href="/dashboardlifter" className="font-outfit text-sm text-dash-text-quiet hover:text-auth-text">
            ← Back to Dashboard
          </Link>
          <h1 className="mt-2 font-outfit text-2xl font-semibold text-white lg:text-[30px]">Payment Setup</h1>
          <p className="mt-1 font-urbanist text-sm text-dash-text-faint">
            Add a bank account or UPI ID so we know where to send your session payouts.
          </p>
        </div>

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
      </main>
    </>
  );
}
