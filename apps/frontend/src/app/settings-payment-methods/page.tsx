'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth, useUser } from '@/lib/clerk-react';
import { AccountTopBar } from '@/components/ui/AccountTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';
import {
  fetchFundAccounts,
  registerFundAccount,
  makePrimaryFundAccount,
  deleteFundAccount,
  lookupIfsc,
  FundAccountError,
  type FundAccount,
  type FundAccountType,
} from '@/lib/lifter-fund-accounts';

const INPUT_CLASS =
  'w-full rounded-[10px] border border-dash-input-border bg-dash-input-bg px-3.5 py-2.5 font-outfit text-[16px] text-auth-text outline-none focus:border-brand-cyan placeholder:text-dash-placeholder disabled:opacity-60 disabled:cursor-not-allowed';
const LABEL_CLASS = 'mb-1.5 block font-outfit text-sm font-medium text-dash-label-text';

const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const VPA_PATTERN = /^[\w.+-]+@[\w.-]+$/;

type Toast = { title: string; message: string };

function BankIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 10l9-6 9 6M4 10h16v2H4v-2zM5 12v7h3v-7M10.5 12v7h3v-7M16 12v7h3v-7M3 21h18" />
    </svg>
  );
}

function CardAddIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.5 5.5h-9A2 2 0 0 0 4.5 7.5v9A2 2 0 0 0 6.5 18.5H13" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M17.5 13.5v6M14.5 16.5h6" />
    </svg>
  );
}

function UsersIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden>
      <circle cx="9" cy="8" r="3" />
      <path strokeLinecap="round" d="M3 19c0-3 2.5-5 6-5s6 2 6 5" />
      <path strokeLinecap="round" d="M15 5.5a3 3 0 0 1 0 5.8M18.5 19c0-2.4-1.6-4.2-4-4.8" />
    </svg>
  );
}

function ShieldCheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" />
    </svg>
  );
}

function SessionDoneIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden>
      <rect x="3.5" y="5.5" width="17" height="12" rx="2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M10 9l4.5 2.5L10 14V9z" />
    </svg>
  );
}

function PayoutIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className={className} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v5m0 0l-2-2m2 2l2-2" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

const HOW_IT_WORKS = [
  { icon: UsersIcon, title: 'Riser Books Session', body: 'A riser books & pays for a session with you' },
  { icon: ShieldCheckIcon, title: 'Payment Secured', body: 'The payment is held safely in Escrow by Lyftrr' },
  { icon: SessionDoneIcon, title: 'Session Completed', body: 'Once session completes successfully, payment is released' },
  { icon: PayoutIcon, title: 'You Get Paid', body: 'The earnings are transferred to your bank account' },
];

interface FormState {
  accountType: FundAccountType;
  vpaAddress: string;
  holderName: string;
  ifsc: string;
  accountNumber: string;
  bankName: string | null;
}

const EMPTY_FORM: FormState = {
  accountType: 'bank_account',
  vpaAddress: '',
  holderName: '',
  ifsc: '',
  accountNumber: '',
  bankName: null,
};

export default function SettingsPaymentMethodsPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const router = useRouter();

  const userType = user?.publicMetadata?.userType as 'riser' | 'lifter' | 'both' | undefined;
  const isRiserOnly = userType === 'riser';

  useEffect(() => {
    if (isLoaded && isSignedIn && isRiserOnly) {
      router.replace('/settings-profile');
    }
  }, [isLoaded, isSignedIn, isRiserOnly, router]);

  const [accounts, setAccounts] = useState<FundAccount[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [ifscStatus, setIfscStatus] = useState<'idle' | 'loading' | 'found' | 'not_found'>('idle');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitReason, setSubmitReason] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [primaryTarget, setPrimaryTarget] = useState<FundAccount | null>(null);
  const [primarySubmitting, setPrimarySubmitting] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);

  const [toast, setToast] = useState<Toast | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const loadAccounts = useCallback(async (signal?: AbortSignal) => {
    setAccountsLoading(true);
    setAccountsError(null);
    try {
      const items = await fetchFundAccounts(signal);
      if (signal?.aborted) return;
      setAccounts(items);
    } catch {
      if (signal?.aborted) return;
      setAccountsError('Could not load your payout methods. Try refreshing.');
    } finally {
      if (!signal?.aborted) setAccountsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || isRiserOnly) return;
    const ac = new AbortController();
    void loadAccounts(ac.signal);
    return () => ac.abort();
  }, [isLoaded, isSignedIn, isRiserOnly, loadAccounts]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // Debounced bank-name autofill while typing a well-formed IFSC.
  useEffect(() => {
    if (form.accountType !== 'bank_account') return;
    const code = form.ifsc.trim().toUpperCase();
    if (!IFSC_PATTERN.test(code)) {
      setIfscStatus('idle');
      setForm((f) => (f.bankName === null ? f : { ...f, bankName: null }));
      return;
    }
    setIfscStatus('loading');
    const ac = new AbortController();
    const t = setTimeout(() => {
      lookupIfsc(code, ac.signal)
        .then((details) => {
          if (ac.signal.aborted) return;
          setIfscStatus(details ? 'found' : 'not_found');
          setForm((f) => ({ ...f, bankName: details?.bank ?? null }));
        })
        .catch(() => {
          if (!ac.signal.aborted) setIfscStatus('not_found');
        });
    }, 400);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [form.ifsc, form.accountType]);

  function openAddForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldError(null);
    setSubmitError(null);
    setSubmitReason(null);
    setIfscStatus('idle');
    setShowForm(true);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function openEditForm(account: FundAccount) {
    setEditingId(account.id);
    setForm({
      accountType: account.account_type,
      vpaAddress: account.account_type === 'vpa' ? account.display : '',
      holderName: account.account_holder_name ?? '',
      ifsc: account.ifsc ?? '',
      accountNumber: '',
      bankName: account.bank_name,
    });
    setFieldError(null);
    setSubmitError(null);
    setSubmitReason(null);
    setIfscStatus(account.ifsc ? 'found' : 'idle');
    setShowForm(true);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFieldError(null);
    setSubmitError(null);
    setSubmitReason(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFieldError(null);
    setSubmitError(null);
    setSubmitReason(null);

    if (form.accountType === 'vpa') {
      if (!VPA_PATTERN.test(form.vpaAddress.trim())) {
        setFieldError('Enter a valid UPI ID, e.g. yourname@bank');
        return;
      }
    } else {
      if (!form.holderName.trim()) {
        setFieldError('Enter the name on the account.');
        return;
      }
      if (!IFSC_PATTERN.test(form.ifsc.trim().toUpperCase())) {
        setFieldError('Enter a valid 11-character IFSC code, e.g. HDFC0001234');
        return;
      }
      if (!/^\d{9,18}$/.test(form.accountNumber.trim())) {
        setFieldError('Enter a valid account number (9–18 digits).');
        return;
      }
    }

    const input =
      form.accountType === 'vpa'
        ? ({ account_type: 'vpa', vpa: { address: form.vpaAddress.trim() } } as const)
        : ({
            account_type: 'bank_account',
            bank_account: {
              name: form.holderName.trim(),
              ifsc: form.ifsc.trim().toUpperCase(),
              account_number: form.accountNumber.trim(),
            },
          } as const);

    const editingAccount = editingId ? accounts.find((a) => a.id === editingId) ?? null : null;

    setSubmitting(true);
    try {
      const created = await registerFundAccount(input);

      if (editingAccount) {
        if (editingAccount.active) {
          await makePrimaryFundAccount(created.fund_account_id);
        }
        await deleteFundAccount(editingAccount.id);
      }

      await loadAccounts();
      closeForm();
      setToast(
        editingAccount
          ? { title: 'Payout Method Updated', message: 'Your payout method details have been updated.' }
          : { title: 'Payout Method Added', message: 'New payout method has been successfully added' },
      );
    } catch (err) {
      if (err instanceof FundAccountError) {
        setSubmitReason(err.reason ?? null);
        setSubmitError(
          err.message === 'fund_account_verification_pending'
            ? 'Verification is taking longer than expected. Please try again in a moment.'
            : err.message === 'fund_account_validation_failed'
              ? 'This account could not be verified. Check the details and try again.'
              : err.message === 'razorpayx_not_configured'
                ? 'Payouts are not configured yet — contact support.'
                : editingAccount
                  ? 'Could not update this payout method. Your original method is unchanged.'
                  : 'Could not save this payout method. Try again.',
        );
      } else {
        setSubmitError('Could not save this payout method. Try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmMakePrimary() {
    if (!primaryTarget) return;
    setPrimarySubmitting(true);
    try {
      await makePrimaryFundAccount(primaryTarget.id);
      await loadAccounts();
      setToast({
        title: 'Primary Method Changed!',
        message: `${primaryTarget.bank_name ?? primaryTarget.display} has been made your primary payout method`,
      });
      setPrimaryTarget(null);
    } catch {
      setPrimaryTarget(null);
      setToast({ title: 'Could Not Change Primary', message: 'Please try again in a moment.' });
    } finally {
      setPrimarySubmitting(false);
    }
  }

  async function handleDelete(account: FundAccount) {
    setDeleteError(null);
    setDeletingId(account.id);
    try {
      await deleteFundAccount(account.id);
      await loadAccounts();
    } catch (err) {
      setDeleteError({
        id: account.id,
        message:
          err instanceof FundAccountError && err.message === 'cannot_delete_primary'
            ? 'Make another payout method primary before deleting this one.'
            : 'Could not delete this payout method. Try again.',
      });
    } finally {
      setDeletingId(null);
    }
  }

  if (!isLoaded || (isSignedIn && isRiserOnly)) {
    return (
      <div className="min-h-screen w-full bg-dash-header-bg">
        <AccountTopBar />
        <div className="flex h-[60vh] items-center justify-center">
          <p className="font-outfit text-sm text-dash-text-quiet">Loading…</p>
        </div>
      </div>
    );
  }

  const hasAccounts = accounts.length > 0;

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <AccountTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Account</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career
            </p>
          </div>
          <p className="font-outfit text-sm text-dash-text-faint lg:text-[18px]">
            <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
              Home
            </Link>
            <span className="mx-1">&gt;&gt;</span>
            <span>Settings</span>
          </p>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <AccountSettingsSidebar className={ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS} />

          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {accountsLoading ? (
              <section className="dash-hero-gradient-bg rounded-[24px] p-8 lg:rounded-[40px]">
                <p className="font-urbanist text-sm text-dash-text-quiet">Loading…</p>
              </section>
            ) : accountsError ? (
              <section className="dash-hero-gradient-bg rounded-[24px] p-8 lg:rounded-[40px]">
                <p className="font-urbanist text-sm text-dash-badge-red">{accountsError}</p>
              </section>
            ) : !hasAccounts ? (
              <>
                <section
                  aria-label="No payout method added yet"
                  className="dash-hero-gradient-bg flex flex-col items-center rounded-[24px] px-6 py-14 text-center lg:rounded-[40px]"
                >
                  <CardAddIcon className="h-14 w-14 text-dash-text-faint" />
                  <h2 className="mt-5 font-outfit text-2xl font-semibold text-white">No Payout Method Added Yet</h2>
                  <p className="mt-2 max-w-md font-urbanist text-sm text-dash-text-faint">
                    Add your bank account details to receive your earnings from Lyftrr securely
                  </p>
                  <button
                    type="button"
                    onClick={openAddForm}
                    className="mt-6 rounded-[10px] bg-dash-primary-btn-bg px-8 py-3 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    Add Payout Method
                  </button>
                  <p className="mt-4 font-urbanist text-xs text-dash-text-quiet">
                    <span className="font-semibold text-dash-success-green">Note</span>: Your financial information is
                    secure and encrypted
                  </p>
                </section>

                <section
                  aria-label="Why a payout method is needed"
                  className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-6 sm:p-8 lg:rounded-[30px]"
                >
                  <h3 className="text-center font-outfit text-lg font-semibold text-white">Why Payout Method is needed?</h3>
                  <div className="mt-8 grid grid-cols-2 gap-y-8 sm:grid-cols-4 sm:gap-y-0">
                    {HOW_IT_WORKS.map(({ icon: Icon, title, body }) => (
                      <div key={title} className="flex flex-col items-center px-2 text-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-dash-icon-circle-bg">
                          <Icon className="h-6 w-6 text-brand-cyan" />
                        </div>
                        <p className="mt-3 font-outfit text-sm font-semibold text-white">{title}</p>
                        <p className="mt-1 font-urbanist text-xs text-dash-text-faint">{body}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            ) : (
              <section
                aria-label="Payout methods"
                className="dash-hero-gradient-bg rounded-[24px] p-5 sm:p-8 lg:rounded-[40px]"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-outfit text-[20px] font-medium text-dash-label-text">Payout Methods</h2>
                  <button
                    type="button"
                    onClick={showForm && !editingId ? closeForm : openAddForm}
                    className="shrink-0 rounded-[10px] bg-dash-primary-btn-bg px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    {showForm && !editingId ? 'Close' : '+ Add Payout Method'}
                  </button>
                </div>

                <ul className="mt-5 flex flex-col gap-3">
                  {accounts.map((account) => (
                    <li
                      key={account.id}
                      className="flex flex-col gap-3 rounded-[16px] border-[0.5px] border-dash-panel-border bg-dash-panel-bg px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-dash-payment-icon-bg">
                          <BankIcon className="h-5 w-5 text-brand-cyan" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-outfit text-[16px] font-semibold text-auth-text">
                              {account.account_type === 'vpa'
                                ? account.display
                                : `${account.bank_name ?? 'Bank Account'} ${account.display}`}
                            </p>
                            {account.active && (
                              <span className="shrink-0 rounded border border-dash-tag-teal-text/40 bg-dash-tag-teal-bg px-2 py-0.5 text-[11px] font-semibold text-dash-tag-teal-text">
                                Primary
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-outfit text-xs text-dash-payment-subtitle">
                            {maskedTypeLabel(account.account_type)}
                            {account.ifsc ? ` | IFSC: ${account.ifsc}` : ''}
                          </p>
                          {deleteError?.id === account.id && (
                            <p className="mt-1 font-urbanist text-xs text-dash-badge-red">{deleteError.message}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
                        {!account.active && (
                          <button
                            type="button"
                            onClick={() => setPrimaryTarget(account)}
                            className="rounded-[10px] bg-dash-primary-btn-bg px-4 py-2 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90"
                          >
                            Make Primary
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditForm(account)}
                          className="dash-edit-btn-gradient-border rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold text-auth-text"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(account)}
                          disabled={deletingId === account.id}
                          className="rounded-[10px] bg-dash-payment-delete-bg px-4 py-2 font-outfit text-sm font-semibold text-dash-payment-delete-text transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          {deletingId === account.id ? 'Deleting…' : 'Delete'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {showForm && (
              <section
                ref={formRef}
                aria-label={editingId ? 'Edit payout method' : 'Add payout method'}
                className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-5 sm:p-8 lg:rounded-[30px]"
              >
                <h3 className="font-outfit text-lg font-semibold text-auth-text">
                  {editingId ? 'Edit Payout Method' : 'Add Payout Method'}
                </h3>
                {editingId && (
                  <p className="mt-1 font-urbanist text-xs text-dash-text-faint">
                    We don&apos;t store account numbers — enter your details again to update this method.
                  </p>
                )}

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, accountType: 'bank_account' }))}
                    className={`rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold transition-colors ${
                      form.accountType === 'bank_account'
                        ? 'dash-payment-tab-active-border text-auth-text'
                        : 'border-[0.5px] border-dash-payment-tab-border bg-dash-payment-tab-bg text-dash-payment-tab-text'
                    }`}
                  >
                    Bank Account
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, accountType: 'vpa' }))}
                    className={`rounded-[10px] px-4 py-2 font-outfit text-sm font-semibold transition-colors ${
                      form.accountType === 'vpa'
                        ? 'dash-payment-tab-active-border text-auth-text'
                        : 'border-[0.5px] border-dash-payment-tab-border bg-dash-payment-tab-bg text-dash-payment-tab-text'
                    }`}
                  >
                    UPI ID
                  </button>
                </div>

                <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-5 space-y-4">
                  {form.accountType === 'vpa' ? (
                    <div>
                      <label htmlFor="vpa" className={LABEL_CLASS}>
                        UPI ID
                      </label>
                      <input
                        id="vpa"
                        type="text"
                        value={form.vpaAddress}
                        onChange={(e) => setForm((f) => ({ ...f, vpaAddress: e.target.value }))}
                        placeholder="yourname@bank"
                        disabled={submitting}
                        className={INPUT_CLASS}
                      />
                    </div>
                  ) : (
                    <>
                      <div>
                        <label htmlFor="account-number" className={LABEL_CLASS}>
                          Account Number
                        </label>
                        <input
                          id="account-number"
                          type="text"
                          inputMode="numeric"
                          value={form.accountNumber}
                          onChange={(e) => setForm((f) => ({ ...f, accountNumber: e.target.value.replace(/\D/g, '') }))}
                          placeholder="Enter"
                          disabled={submitting}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label htmlFor="holder-name" className={LABEL_CLASS}>
                          Account Holder Name
                        </label>
                        <input
                          id="holder-name"
                          type="text"
                          value={form.holderName}
                          onChange={(e) => setForm((f) => ({ ...f, holderName: e.target.value }))}
                          placeholder="Enter"
                          disabled={submitting}
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="ifsc" className={LABEL_CLASS}>
                            IFSC Code
                          </label>
                          <input
                            id="ifsc"
                            type="text"
                            value={form.ifsc}
                            onChange={(e) => setForm((f) => ({ ...f, ifsc: e.target.value.toUpperCase() }))}
                            placeholder="Enter IFSC Code"
                            disabled={submitting}
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label htmlFor="bank-name" className={LABEL_CLASS}>
                            Bank Name
                          </label>
                          <input
                            id="bank-name"
                            type="text"
                            readOnly
                            value={form.bankName ?? ''}
                            placeholder={ifscStatus === 'loading' ? 'Looking up…' : 'Autofilled'}
                            className={`${INPUT_CLASS} cursor-not-allowed`}
                          />
                        </div>
                      </div>
                      {ifscStatus === 'not_found' && (
                        <p className="font-urbanist text-xs text-dash-badge-red">
                          Could not find a bank for this IFSC code — double-check it.
                        </p>
                      )}
                    </>
                  )}

                  {fieldError && <p className="font-urbanist text-sm text-dash-badge-red">{fieldError}</p>}

                  {submitError && (
                    <div className="rounded-[10px] border border-dash-badge-red/30 bg-dash-badge-red/10 px-3.5 py-2.5">
                      <p className="font-outfit text-sm text-dash-badge-red">{submitError}</p>
                      {submitReason && <p className="mt-1 font-urbanist text-xs text-dash-badge-red">{submitReason}</p>}
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-[10px] bg-dash-primary-btn-bg px-8 py-3 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {submitting ? 'Verifying…' : 'Submit'}
                    </button>
                    <button
                      type="button"
                      onClick={closeForm}
                      disabled={submitting}
                      className="font-outfit text-sm font-semibold text-dash-text-quiet transition-colors hover:text-auth-text disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                  {submitting && (
                    <p className="font-urbanist text-xs text-dash-text-quiet">
                      This can take a few seconds while we confirm the account.
                    </p>
                  )}
                </form>
              </section>
            )}
          </div>
        </div>
      </main>

      {primaryTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-sm rounded-[20px] bg-dash-card-bg p-6 text-center">
            <h3 className="font-outfit text-lg font-semibold text-white">
              Make {primaryTarget.bank_name ?? primaryTarget.display} as Primary?
            </h3>
            <p className="mt-2 font-urbanist text-sm text-dash-text-faint">
              Are you sure you want to change your primary payout method?
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setPrimaryTarget(null)}
                disabled={primarySubmitting}
                className="rounded-[10px] border border-dash-panel-border px-6 py-2.5 font-outfit text-sm font-semibold text-auth-text transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmMakePrimary()}
                disabled={primarySubmitting}
                className="rounded-[10px] bg-dash-primary-btn-bg px-6 py-2.5 font-outfit text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {primarySubmitting ? 'Saving…' : 'Make Primary'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="relative w-full max-w-sm rounded-[20px] bg-dash-card-bg p-8 text-center">
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss"
              className="absolute right-4 top-4 text-dash-text-quiet transition-colors hover:text-auth-text"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
            <h3 className="font-outfit text-lg font-semibold text-white">{toast.title}</h3>
            <p className="mt-2 font-urbanist text-sm text-dash-text-faint">{toast.message}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function maskedTypeLabel(type: FundAccountType): string {
  return type === 'vpa' ? 'UPI ID' : 'Savings Account';
}
