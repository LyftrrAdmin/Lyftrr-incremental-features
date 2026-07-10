'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DashboardTopBar } from '@/components/ui/DashboardTopBar';
import { AccountSettingsSidebar } from '@/components/settings/AccountSettingsSidebar';

const PAGE_CLASS = 'relative min-h-[max(100vh,995px)] w-full overflow-x-clip bg-dash-header-bg';
const PAGE_CLASS_EXPANDED = 'relative min-h-[max(100vh,1280px)] w-full overflow-x-clip bg-dash-header-bg';

const PAGE_HEADER_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[60px] w-[1362px] items-center justify-end opacity-100';

const PAGE_HEADER_TITLE_CLASS =
  'absolute left-[40px] top-[126px] z-10 box-border flex h-[28px] w-[291px] items-center text-[30px] font-semibold leading-[60px] tracking-[0] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_SUBTITLE_CLASS =
  'absolute left-[43px] top-[166px] z-10 box-border flex h-[20px] w-[538px] items-center text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAGE_HEADER_BREADCRUMB_CLASS =
  'box-border flex h-[20px] shrink-0 items-center justify-end whitespace-nowrap text-right text-[18px] font-normal leading-[20px] tracking-[0] text-[#7F7F7F] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_PANEL_CLASS =
  'absolute left-[374px] top-[245px] z-10 box-border h-[409px] w-[1026px] overflow-hidden rounded-[40px] opacity-100 [background:linear-gradient(90deg,#011E28_0%,#00333D_100%)]';

const PAYMENT_PANEL_TITLE_CLASS =
  'absolute left-[418px] top-[288px] z-[11] box-border flex h-[13px] w-[161px] items-center text-[20px] font-medium leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const ADD_PAYMENT_METHOD_BUTTON_CLASS =
  'absolute left-[1157px] top-[281px] z-[11] box-border flex h-[37px] w-[200px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const ADD_PAYMENT_METHOD_BUTTON_LABEL_CLASS =
  'box-border flex h-[24px] w-[166px] items-center justify-center whitespace-nowrap text-center text-[16px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_ROW_CLASS =
  'absolute z-[11] box-border flex h-[38px] w-[939px] items-center justify-between opacity-100';

const PAYMENT_METHOD_ROW_POSITIONS = [
  'left-[418px] top-[354px]',
  'left-[418px] top-[428px]',
  'left-[418px] top-[502px]',
  'left-[418px] top-[576px]',
] as const;

const PAYMENT_METHOD_INFO_CLASS = 'box-border flex min-w-0 flex-1 items-start gap-[17px] opacity-100';

const PAYMENT_METHOD_ICON_SHELL_CLASS =
  'relative box-border h-[38px] w-[71px] shrink-0 overflow-hidden rounded-[10px] bg-[#172D3B] opacity-100';

const PAYMENT_VISA_LOGO_CLASS =
  'absolute left-[16px] top-[12.2px] box-border h-[12.610000610351562px] w-[39px] object-contain opacity-100';

const PAYMENT_MASTERCARD_LOGO_CLASS =
  'absolute left-[19px] top-[12.2px] box-border h-[20.394969940185547px] w-[33.000152587890625px] object-contain opacity-100';

const PAYMENT_GPAY_LOGO_CLASS =
  'absolute left-[14px] top-[10.5px] box-border h-[17px] w-[43px] object-contain opacity-100';

const PAYMENT_PAYTM_LOGO_CLASS =
  'absolute left-[18px] top-[13px] box-border h-3 w-[35px] object-contain opacity-100';

const PAYMENT_METHOD_TITLE_CLASS =
  'box-border flex h-[19px] items-center whitespace-nowrap text-[16px] font-normal leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_SUBTITLE_CLASS =
  'box-border flex h-[19px] items-center whitespace-nowrap text-[14px] font-light leading-[13px] tracking-[0] text-[#989696] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_ACTIONS_CLASS = 'box-border flex shrink-0 items-center gap-[17px] opacity-100';

const PAYMENT_METHOD_EDIT_BUTTON_CLASS =
  'box-border inline-flex h-[37px] w-[86px] items-center justify-center gap-2 rounded-[10px] border border-solid border-transparent py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90 [background:linear-gradient(#232C3A,#232C3A)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const PAYMENT_METHOD_EDIT_BUTTON_LABEL_CLASS =
  'box-border flex h-[24px] w-[29px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0px] text-[#BCBCBC] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_METHOD_DELETE_BUTTON_CLASS =
  'box-border inline-flex h-[37px] w-[86px] items-center justify-center gap-2 rounded-[10px] bg-[#062329] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const PAYMENT_METHOD_DELETE_BUTTON_LABEL_CLASS =
  'box-border flex h-[24px] w-[47px] items-center justify-center text-center text-[16px] font-normal leading-[24px] tracking-[0px] text-[#969393] opacity-100 [font-family:var(--font-outfit)]';

const ADD_FORM_PANEL_CLASS =
  'absolute left-[374px] top-[690px] z-10 box-border h-[558px] w-[1026px] overflow-hidden rounded-[30px] border-[0.5px] border-solid border-[#5B5B5B] bg-[#12171E] opacity-100';

const PAYMENT_TYPE_TAB_CLASS =
  'absolute z-[12] box-border h-[71.79660034179688px] w-[179.47952270507812px] rounded-[10px] border-[1.18px] border-solid border-[#2A3441] bg-[#1F2630] p-[14.13px] opacity-100 shadow-[0px_1.18px_1.18px_0px_#00000008,0px_3.53px_7.06px_0px_#00000005] transition-[border-color,box-shadow] duration-300 ease-out hover:opacity-90';

const PAYMENT_TYPE_TAB_ACTIVE_CLASS =
  'absolute z-[12] box-border h-[71.79660034179688px] w-[179.47952270507812px] rounded-[10px] border-[1.18px] border-solid border-transparent bg-[#1F2630] p-[14.13px] opacity-100 shadow-[0px_1.18px_1.18px_0px_#00000008,0px_3.53px_7.06px_0px_#00000005] transition-[border-color,box-shadow] duration-300 ease-out [background:linear-gradient(#1F2630,#1F2630)_padding-box,linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)_border-box]';

const PAYMENT_TYPE_TAB_LABEL_CLASS =
  'absolute left-[14.13px] top-[37.4px] box-border flex h-5 w-[150.46588134765625px] items-center text-[14px] font-normal leading-[145%] tracking-[0] text-[#B7B7B7] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TYPE_TAB_LABEL_PAYPAL_CLASS =
  'absolute left-[13.96px] top-[38.11px] box-border flex h-5 w-[134.97959899902344px] items-center text-[14px] font-normal leading-[145%] tracking-[0] text-[#B7B7B7] opacity-100 [font-family:var(--font-outfit)]';

const PAYMENT_TYPE_TAB_LABEL_ACTIVE_CLASS =
  'absolute left-[14.13px] top-[37.4px] box-border flex h-5 w-[151.22683715820312px] items-center text-[14px] font-medium leading-[145%] tracking-[0] opacity-100 bg-[linear-gradient(90deg,#0B9BC1_1.1%,#16F3A2_101.2%)] bg-clip-text text-transparent [font-family:var(--font-outfit)]';

const PAYMENT_TYPE_TAB_ICON_CLASS =
  'absolute left-[14.13px] top-[8px] box-border h-[26.2763671875px] w-[26.2763671875px] object-contain opacity-100';

const PAYMENT_TYPE_APPLEPAY_ICON_CLASS =
  'absolute left-[15.51px] top-[15.48px] box-border h-[16.48073959350586px] w-[27.197397232055664px] object-contain opacity-100';

const PAYMENT_TYPE_PAYPAL_ICON_CLASS =
  'absolute left-[15.44px] top-[16.67px] box-border h-[12.17732048034668px] w-[51.20632553100586px] object-contain opacity-100';

const PAYMENT_TYPE_TAB_POSITIONS = [
  'left-[415px] top-[723px]',
  'left-[605.63px] top-[723px]',
  'left-[796.26px] top-[723px]',
  'left-[986.89px] top-[723px]',
  'left-[1177.52px] top-[723px]',
] as const;

const FORM_FIELD_LABEL_CLASS =
  'relative top-[-0.5px] left-[4px] box-border mb-[8px] flex h-[13px] items-center text-[13px] font-semibold leading-[13px] tracking-[0] text-[#D6D6D6] opacity-100 [font-family:var(--font-outfit)]';

const FORM_INPUT_CLASS =
  'box-border h-[50px] w-[461px] rounded-[12px] border-0 bg-[#354749] px-[16px] text-[16px] font-normal leading-[20px] tracking-[0px] text-[#93A9A2] outline-none placeholder:text-[#93A9A2] opacity-100 [font-family:var(--font-outfit)]';

const FORM_INPUT_FULL_CLASS =
  'box-border h-[50px] w-[942px] rounded-[12px] border-0 bg-[#354749] px-[16px] text-[16px] font-normal leading-[20px] tracking-[0px] text-[#93A9A2] outline-none placeholder:text-[#93A9A2] opacity-100 [font-family:var(--font-outfit)]';

const FORM_INPUT_WITH_ICONS_CLASS =
  'box-border flex h-[50px] w-[942px] items-center gap-[3px] rounded-[12px] border-0 bg-[#354749] px-[16px] opacity-100';

const FORM_INPUT_INNER_CLASS =
  'box-border h-5 w-[910px] max-w-full min-w-0 flex-1 bg-transparent text-[16px] font-normal leading-none tracking-[0px] text-[#93A9A2] outline-none placeholder:text-[#93A9A2] [font-family:var(--font-outfit)]';

const FORM_CARD_BRANDS_CLASS =
  'box-border h-4 w-[105px] shrink-0 object-contain opacity-100';

const SAVE_CHANGES_BUTTON_CLASS =
  'absolute left-[1106px] top-[1148px] z-[12] box-border flex h-[44px] w-[248px] items-center justify-center gap-2 rounded-[10px] bg-[#064655] py-[12px] pl-[19.69px] pr-[19.68px] opacity-100 transition-opacity hover:opacity-90';

const SAVE_CHANGES_BUTTON_LABEL_CLASS =
  'box-border flex h-[24px] w-[101px] items-center justify-center whitespace-nowrap text-center text-[16px] font-normal leading-[24px] tracking-[0px] text-white opacity-100 [font-family:var(--font-outfit)]';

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

const PAYMENT_TYPES = [
  { label: 'Card', icon: '/images/payment-type-card-icon.png' },
  { label: 'UPI', icon: '/images/payment-type-upi-icon.png' },
  { label: 'Netbanking', icon: '/images/payment-type-netbanking-icon.png' },
  { label: 'Apple Pay', icon: '/images/payment-type-applepay-icon.png' },
  { label: 'Paypal', icon: '/images/payment-type-paypal-icon.png' },
] as const;

function PaymentMethodIcon({ type }: { type: (typeof PAYMENT_METHODS)[number]['icon'] }) {
  if (type === 'visa') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/images/payment-visa-logo.png"
        alt=""
        className={PAYMENT_VISA_LOGO_CLASS}
        aria-hidden
      />
    );
  }

  if (type === 'mastercard') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/images/payment-mastercard-logo.png"
        alt=""
        className={PAYMENT_MASTERCARD_LOGO_CLASS}
        aria-hidden
      />
    );
  }

  if (type === 'gpay') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/images/payment-gpay-logo.png"
        alt=""
        className={PAYMENT_GPAY_LOGO_CLASS}
        aria-hidden
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/payment-paytm-logo.png"
      alt=""
      className={PAYMENT_PAYTM_LOGO_CLASS}
      aria-hidden
    />
  );
}

function CardBrandIcons() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/payment-card-brands.png"
      alt=""
      className={FORM_CARD_BRANDS_CLASS}
      aria-hidden
    />
  );
}

export default function SettingsPaymentMethodsPage() {
  const [showAddForm, setShowAddForm] = useState(false);
  const [activePaymentType, setActivePaymentType] =
    useState<(typeof PAYMENT_TYPES)[number]['label']>('Card');

  return (
    <div className={showAddForm ? PAGE_CLASS_EXPANDED : PAGE_CLASS}>
      <DashboardTopBar />

      <h1 className={PAGE_HEADER_TITLE_CLASS}>My Account</h1>

      <header className={PAGE_HEADER_CLASS}>
        <p className={PAGE_HEADER_BREADCRUMB_CLASS}>
          <Link href="/dashboardsubscriptionuser" className="transition-colors hover:text-white">
            Home
          </Link>
          <span className="mx-1">&gt;&gt;</span>
          <span>Settings</span>
        </p>
      </header>

      <p className={PAGE_HEADER_SUBTITLE_CLASS}>
        Find the right people to learn, grow and accelerate your career.
      </p>

      <AccountSettingsSidebar />

      <section className={PAYMENT_PANEL_CLASS} aria-label="Payment methods" />

      {PAYMENT_METHODS.map((method, index) => (
        <div
          key={method.id}
          className={`${PAYMENT_METHOD_ROW_CLASS} ${PAYMENT_METHOD_ROW_POSITIONS[index]}`}
        >
          <div className={PAYMENT_METHOD_INFO_CLASS}>
            <div className={PAYMENT_METHOD_ICON_SHELL_CLASS}>
              <PaymentMethodIcon type={method.icon} />
            </div>
            <div className="box-border flex min-w-0 flex-col">
              <p className={PAYMENT_METHOD_TITLE_CLASS}>{method.title}</p>
              <p className={PAYMENT_METHOD_SUBTITLE_CLASS}>{method.subtitle}</p>
            </div>
          </div>

          <div className={PAYMENT_METHOD_ACTIONS_CLASS}>
            <button type="button" className={PAYMENT_METHOD_EDIT_BUTTON_CLASS}>
              <span className={PAYMENT_METHOD_EDIT_BUTTON_LABEL_CLASS}>Edit</span>
            </button>
            <button type="button" className={PAYMENT_METHOD_DELETE_BUTTON_CLASS}>
              <span className={PAYMENT_METHOD_DELETE_BUTTON_LABEL_CLASS}>Delete</span>
            </button>
          </div>
        </div>
      ))}

      <h2 className={PAYMENT_PANEL_TITLE_CLASS}>Payment Methods</h2>
      <button
        type="button"
        className={ADD_PAYMENT_METHOD_BUTTON_CLASS}
        onClick={() => setShowAddForm(true)}
      >
        <span className={ADD_PAYMENT_METHOD_BUTTON_LABEL_CLASS}>+ Add Payment Method</span>
      </button>

      {showAddForm && (
        <>
          <section className={ADD_FORM_PANEL_CLASS} aria-label="Add payment method" />

          <div role="tablist" aria-label="Payment type">
            {PAYMENT_TYPES.map((type, index) => (
              <button
                key={type.label}
                type="button"
                role="tab"
                aria-selected={activePaymentType === type.label}
                className={`${activePaymentType === type.label ? PAYMENT_TYPE_TAB_ACTIVE_CLASS : PAYMENT_TYPE_TAB_CLASS} ${PAYMENT_TYPE_TAB_POSITIONS[index]}`}
                onClick={() => setActivePaymentType(type.label)}
              >
                {type.icon && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={type.icon}
                    alt=""
                    className={
                      type.label === 'Paypal'
                        ? PAYMENT_TYPE_PAYPAL_ICON_CLASS
                        : type.label === 'Apple Pay'
                          ? PAYMENT_TYPE_APPLEPAY_ICON_CLASS
                          : PAYMENT_TYPE_TAB_ICON_CLASS
                    }
                    aria-hidden
                  />
                )}
                <span
                  className={
                    activePaymentType === type.label
                      ? PAYMENT_TYPE_TAB_LABEL_ACTIVE_CLASS
                      : type.label === 'Paypal'
                        ? PAYMENT_TYPE_TAB_LABEL_PAYPAL_CLASS
                        : PAYMENT_TYPE_TAB_LABEL_CLASS
                  }
                >
                  {type.label}
                </span>
              </button>
            ))}
          </div>

          {activePaymentType === 'Card' && (
            <form
              id="add-card-form"
              className="absolute left-[416px] top-[830px] z-[12] box-border flex w-[942px] flex-col gap-[20px]"
              onSubmit={(event) => {
                event.preventDefault();
                setShowAddForm(false);
              }}
            >
              <div className="box-border w-full">
                <label className={FORM_FIELD_LABEL_CLASS} htmlFor="name-on-card">
                  Name on Card
                </label>
                <input
                  id="name-on-card"
                  name="nameOnCard"
                  type="text"
                  placeholder="Enter"
                  className={FORM_INPUT_FULL_CLASS}
                />
              </div>

              <div className="box-border w-full">
                <label className={FORM_FIELD_LABEL_CLASS} htmlFor="card-number">
                  Card Number
                </label>
                <div className={FORM_INPUT_WITH_ICONS_CLASS}>
                  <input
                    id="card-number"
                    name="cardNumber"
                    type="text"
                    inputMode="numeric"
                    placeholder="Enter"
                    className={FORM_INPUT_INNER_CLASS}
                  />
                  <CardBrandIcons />
                </div>
              </div>

              <div className="box-border flex w-full gap-[16px]">
                <div className="box-border">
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
                <div className="box-border">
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
            </form>
          )}

          {activePaymentType !== 'Card' && (
            <p className="absolute left-[416px] top-[830px] z-[12] box-border text-[14px] font-normal text-[#989696] [font-family:var(--font-outfit)]">
              {activePaymentType} setup coming soon.
            </p>
          )}

          {activePaymentType === 'Card' && (
            <button type="submit" form="add-card-form" className={SAVE_CHANGES_BUTTON_CLASS}>
              <span className={SAVE_CHANGES_BUTTON_LABEL_CLASS}>Save Changes</span>
            </button>
          )}
        </>
      )}
    </div>
  );
}
