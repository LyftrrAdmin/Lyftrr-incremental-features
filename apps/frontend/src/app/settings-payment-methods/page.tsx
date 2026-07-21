'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import {
  AccountSettingsSidebar,
  ACCOUNT_SETTINGS_SIDEBAR_FLOW_CLASS,
} from '@/components/settings/AccountSettingsSidebar';

const FORM_FIELD_LABEL_CLASS = 'mb-[6px] block font-outfit text-[13px] font-semibold text-dash-label-text';

const FORM_INPUT_CLASS =
  'h-[50px] w-full rounded-[12px] border-0 bg-auth-input px-4 font-outfit text-[16px] text-auth-placeholder outline-none placeholder:text-auth-placeholder';

const PAYMENT_METHODS = [
  {
    id: 'visa',
    title: 'Visa •••• 2189',
    subtitle: 'Expires 09/35',
    icon: 'visa' as const,
  },
  {
    id: 'mastercard',
    title: 'Master Card •••• 9302',
    subtitle: 'Expires 09/36',
    icon: 'mastercard' as const,
  },
  {
    id: 'gpay',
    title: 'priyakapoor@okhdfcbank',
    subtitle: 'Google Pay',
    icon: 'gpay' as const,
  },
  {
    id: 'paytm',
    title: 'priyakapoor@paytm',
    subtitle: 'PayTM',
    icon: 'paytm' as const,
  },
] as const;

const PAYMENT_METHOD_ICONS: Record<(typeof PAYMENT_METHODS)[number]['icon'], string> = {
  visa: '/images/payment-visa-logo.png',
  mastercard: '/images/payment-mastercard-logo.png',
  gpay: '/images/payment-gpay-logo.png',
  paytm: '/images/payment-paytm-logo.png',
};

const PAYMENT_TYPES = [
  { label: 'Card', icon: '/images/payment-type-card-icon.png' },
  { label: 'UPI', icon: '/images/payment-type-upi-icon.png' },
  { label: 'Netbanking', icon: '/images/payment-type-netbanking-icon.png' },
  { label: 'Apple Pay', icon: '/images/payment-type-applepay-icon.png' },
  { label: 'Paypal', icon: '/images/payment-type-paypal-icon.png' },
] as const;

function PaymentMethodRow({ method }: { method: (typeof PAYMENT_METHODS)[number] }) {
  return (
    <div className="flex flex-col gap-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex h-[38px] w-[71px] shrink-0 items-center justify-center rounded-[10px] bg-dash-payment-icon-bg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={PAYMENT_METHOD_ICONS[method.icon]} alt="" className="max-h-5 max-w-[39px] object-contain" aria-hidden />
        </div>
        <div className="flex min-w-0 flex-col">
          <p className="truncate font-outfit text-[16px] text-dash-label-text">{method.title}</p>
          <p className="truncate font-outfit text-sm font-light text-dash-payment-subtitle">{method.subtitle}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <button
          type="button"
          className="dash-edit-btn-gradient-border flex h-[37px] items-center justify-center rounded-[10px] px-5 font-outfit text-[16px] text-dash-view-profile-text transition-opacity hover:opacity-90"
        >
          Edit
        </button>
        <button
          type="button"
          className="flex h-[37px] items-center justify-center rounded-[10px] bg-dash-payment-delete-bg px-5 font-outfit text-[16px] text-dash-payment-delete-text transition-opacity hover:opacity-90"
        >
          Delete
        </button>
      </div>
    </div>
  );
}

export default function SettingsPaymentMethodsPage() {
  const [showAddForm, setShowAddForm] = useState(false);
  const [activePaymentType, setActivePaymentType] = useState<(typeof PAYMENT_TYPES)[number]['label']>('Card');

  return (
    <div className="min-h-screen w-full bg-dash-header-bg">
      <DashboardTopBar />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 2xl:px-10">
        <header className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-outfit text-2xl font-semibold text-white lg:text-[30px]">My Account</h1>
            <p className="mt-2 font-outfit text-sm text-dash-text-faint lg:text-[18px]">
              Find the right people to learn, grow and accelerate your career.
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
            {/* Payment methods */}
            <section
              aria-label="Payment methods"
              className="dash-hero-gradient-bg rounded-[24px] p-5 sm:p-8 lg:rounded-[40px]"
            >
              <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-outfit text-[20px] font-medium text-dash-label-text">Payment Methods</h2>
                <button
                  type="button"
                  onClick={() => setShowAddForm(true)}
                  className="flex h-[37px] items-center justify-center gap-2 rounded-[10px] bg-auth-btn px-5 font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
                >
                  + Add Payment Method
                </button>
              </div>

              <div className="flex flex-col divide-y divide-white/5">
                {PAYMENT_METHODS.map((method) => (
                  <PaymentMethodRow key={method.id} method={method} />
                ))}
              </div>
            </section>

            {/* Add payment method */}
            {showAddForm && (
              <section
                aria-label="Add payment method"
                className="rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-5 sm:p-8 lg:rounded-[30px]"
              >
                <div role="tablist" aria-label="Payment type" className="mb-8 flex flex-wrap gap-3">
                  {PAYMENT_TYPES.map((type) => {
                    const isActive = activePaymentType === type.label;
                    return (
                      <button
                        key={type.label}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActivePaymentType(type.label)}
                        className={`flex w-[140px] flex-col items-center gap-2 rounded-[10px] border bg-dash-payment-tab-bg p-3 text-center transition-[border-color,box-shadow] duration-300 ease-out hover:opacity-90 ${
                          isActive
                            ? 'dash-payment-tab-active-border border-transparent'
                            : 'border-dash-payment-tab-border'
                        }`}
                      >
                        <span className="flex h-7 items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={type.icon} alt="" className="max-h-full max-w-[44px] object-contain" aria-hidden />
                        </span>
                        <span
                          className={`font-outfit text-sm ${isActive ? 'brand-gradient-text font-medium' : 'text-dash-payment-tab-text'}`}
                        >
                          {type.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activePaymentType === 'Card' ? (
                  <form
                    id="add-card-form"
                    className="flex flex-col gap-5"
                    onSubmit={(event) => {
                      event.preventDefault();
                      setShowAddForm(false);
                    }}
                  >
                    <div>
                      <label className={FORM_FIELD_LABEL_CLASS} htmlFor="name-on-card">
                        Name on Card
                      </label>
                      <input id="name-on-card" name="nameOnCard" type="text" placeholder="Enter" className={FORM_INPUT_CLASS} />
                    </div>

                    <div>
                      <label className={FORM_FIELD_LABEL_CLASS} htmlFor="card-number">
                        Card Number
                      </label>
                      <div className="flex h-[50px] items-center gap-2 rounded-[12px] border-0 bg-auth-input px-4">
                        <input
                          id="card-number"
                          name="cardNumber"
                          type="text"
                          inputMode="numeric"
                          placeholder="Enter"
                          className="h-5 min-w-0 flex-1 bg-transparent font-outfit text-[16px] text-auth-placeholder outline-none placeholder:text-auth-placeholder"
                        />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src="/images/payment-card-brands.png"
                          alt=""
                          className="h-4 w-[105px] shrink-0 object-contain"
                          aria-hidden
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
                      <div>
                        <label className={FORM_FIELD_LABEL_CLASS} htmlFor="expiration-date">
                          Expiration Date
                        </label>
                        <input
                          id="expiration-date"
                          name="expirationDate"
                          type="text"
                          placeholder="M/YY"
                          className={FORM_INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={FORM_FIELD_LABEL_CLASS} htmlFor="cvv">
                          CVV
                        </label>
                        <input
                          id="cvv"
                          name="cvv"
                          type="password"
                          inputMode="numeric"
                          placeholder="Enter"
                          className={FORM_INPUT_CLASS}
                        />
                      </div>
                    </div>

                    <div className="mt-2 flex justify-end">
                      <button
                        type="submit"
                        className="flex h-[44px] items-center justify-center gap-2 rounded-[10px] bg-auth-btn px-6 font-outfit text-[16px] text-white transition-opacity hover:opacity-90"
                      >
                        Save Changes
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="font-outfit text-sm text-dash-payment-subtitle">{activePaymentType} setup coming soon.</p>
                )}
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
