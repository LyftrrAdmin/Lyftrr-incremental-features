'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
// eslint-disable-next-line no-restricted-imports
import { useAuth, useUser } from '@clerk/nextjs';
import { config } from '@/config';
import { RISE_HOME_URL } from '@/lib/auth-redirect';
import {
  createOrder,
  openOrderCheckout,
  validatePromoCode,
  verifyPayment,
} from '@/lib/razorpay-checkout';

interface LivePlan {
  slug: string;
  display_name: string;
  price_inr: number;
  price_paise: number;
  session_limit: number;
  features: string[];
  razorpay_plan_id: string;
  is_active: boolean;
}

// Rate used only for the "includes GST" breakdown line; the charged amount is the GST-inclusive plan price.
const GST_RATE = 0.18;

type PaymentTab = 'upi' | 'cards' | 'netbanking' | 'wallets';

function CheckoutInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const planSlug = searchParams.get('plan') ?? 'rise-monthly';
  const rawReturnTo = searchParams.get('returnTo') ?? '';
  const returnTo = rawReturnTo.startsWith('/') ? rawReturnTo : RISE_HOME_URL;

  const { getToken, isLoaded, isSignedIn, userId } = useAuth();
  const { user } = useUser();

  const [plan, setPlan] = useState<LivePlan | null>(null);
  const [plansLoading, setPlansLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<PaymentTab>('upi');

  const [promoInput, setPromoInput] = useState('');
  const [promoChecking, setPromoChecking] = useState(false);
  const [promoState, setPromoState] = useState<{ valid: boolean; discountInr: number; label: string } | null>(null);

  const [paying, setPaying] = useState(false);
  const [success, setSuccess] = useState(false);
  const [activating, setActivating] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`${config.NEXT_PUBLIC_API_URL}/api/payments/plans`);
        if (!res.ok) return;
        const data = (await res.json()) as { plans: LivePlan[] };
        const found = data.plans.find(p => p.slug === planSlug);
        setPlan(found ?? null);
      } catch {
        // stays null
      } finally {
        setPlansLoading(false);
      }
    })();
  }, [planSlug]);

  async function handlePromoApply() {
    if (!promoInput.trim()) return;
    setPromoChecking(true);
    const result = await validatePromoCode(promoInput.trim(), planSlug);
    setPromoChecking(false);
    if (result.valid && result.discountInr !== undefined) {
      setPromoState({ valid: true, discountInr: result.discountInr, label: `–₹${result.discountInr} off applied` });
    } else {
      setPromoState({ valid: false, discountInr: 0, label: 'Invalid or expired code' });
    }
  }

  async function handlePay() {
    if (!isSignedIn || !userId || !user || !plan) return;
    setPaying(true);
    setPayError(null);

    try {
      const token = await getToken();
      const promoCode = promoState?.valid ? promoInput.trim().toUpperCase() : undefined;
      if (!token) throw new Error('Session expired — please sign in again.');
      const { orderId, planDisplayName, priceInr } = await createOrder(planSlug, token, promoCode);

      await openOrderCheckout({
        orderId,
        amountPaise: priceInr * 100,
        planDisplayName,
        userName: user.fullName ?? '',
        userEmail: user.primaryEmailAddress?.emailAddress ?? '',
        onSuccess: async (response) => {
          setActivating(true);
          try {
            // The backend confirms the payment; only then is it shown as done.
            await verifyPayment(
              response.razorpay_order_id ?? orderId,
              response.razorpay_payment_id,
              response.razorpay_signature,
            );
            setSuccess(true);
            router.push(returnTo);
          } catch {
            setPayError('Payment received but we could not confirm your plan yet. Please do not pay again — refresh in a moment.');
          } finally {
            setActivating(false);
            setPaying(false);
          }
        },
        onDismiss: () => {
          setPaying(false);
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Payment failed.';
      setPayError(msg);
      setPaying(false);
    }
  }

  const isAnnual = planSlug.endsWith('-yearly');
  const priceInr = plan?.price_inr ?? 0;
  const monthlyEquiv = isAnnual ? Math.round(priceInr / 12) : priceInr;
  const discount = promoState?.valid ? promoState.discountInr : 0;
  // Plan prices are GST-inclusive (create-order charges price_inr as-is), so the
  // total is price minus discount and GST is only a breakdown of what is inside it.
  const total = Math.max(0, priceInr - discount);
  const gstIncluded = Math.round(total - total / (1 + GST_RATE));

  const tierName = planSlug.replace(/-monthly$|-yearly$/, '');
  const planLabel = `${tierName.charAt(0).toUpperCase()}${tierName.slice(1)} Plan — ${isAnnual ? 'Annual' : 'Monthly'}`;

  const tabs: { id: PaymentTab; label: string }[] = [
    { id: 'upi', label: 'UPI' },
    { id: 'cards', label: 'Cards' },
    { id: 'netbanking', label: 'Net Banking' },
    { id: 'wallets', label: 'Wallets' },
  ];

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-base flex items-center justify-center">
        <p className="text-sm text-zinc-400">Loading…</p>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="min-h-screen bg-base flex flex-col items-center justify-center px-6">
        <p className="text-sm text-zinc-400 mb-4">Sign in to continue to checkout.</p>
        <button
          onClick={() => router.push('/sign-in')}
          className="px-6 py-3 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-base px-6 py-12">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-2xl font-bold text-white mb-8">Checkout</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <h2 className="text-base font-bold text-white mb-4">Order Summary</h2>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 mb-4">
              {plansLoading ? (
                <div className="space-y-2 animate-pulse">
                  <div className="h-5 bg-zinc-700 rounded w-3/4" />
                  <div className="h-4 bg-zinc-700 rounded w-1/2" />
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <p className="text-sm font-bold text-white">{planLabel}</p>
                      <p className="text-xs text-zinc-500 mt-0.5">
                        {plan?.features?.slice(0, 2).join(' · ') ?? 'Full trajectory access'}
                      </p>
                    </div>
                    <p className="text-accent-cyan font-bold text-sm">₹{monthlyEquiv}/mo</p>
                  </div>

                  <div className="border-t border-zinc-800 pt-3 space-y-2 text-sm">
                    {isAnnual && (
                      <div className="flex justify-between text-zinc-400">
                        <span>12 months × ₹{monthlyEquiv}</span>
                        <span>₹{priceInr}</span>
                      </div>
                    )}
                    {!isAnnual && (
                      <div className="flex justify-between text-zinc-400">
                        <span>Subtotal</span>
                        <span>₹{priceInr}</span>
                      </div>
                    )}
                    {discount > 0 && (
                      <div className="flex justify-between text-green-400">
                        <span>Promo discount</span>
                        <span>−₹{discount}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-white font-bold text-base border-t border-zinc-800 pt-2 mt-2">
                      <span>Total</span>
                      <span className="text-accent-cyan">₹{total.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between text-xs text-zinc-500">
                      <span>Includes GST ({GST_RATE * 100}%)</span>
                      <span>₹{gstIncluded}</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 mb-4">
              <p className="text-xs font-semibold text-zinc-400 mb-2 uppercase tracking-wider">Promo Code</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={promoInput}
                  onChange={e => { setPromoInput(e.target.value.toUpperCase()); setPromoState(null); }}
                  placeholder="e.g. LAUNCH20"
                  className="flex-1 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-accent-cyan"
                />
                <button
                  onClick={() => void handlePromoApply()}
                  disabled={promoChecking || !promoInput.trim()}
                  className="px-4 py-2 border border-zinc-700 text-zinc-300 rounded-lg text-xs font-semibold hover:border-zinc-500 disabled:opacity-40"
                >
                  {promoChecking ? '…' : 'Apply'}
                </button>
              </div>
              {promoState && (
                <p className={`mt-1.5 text-xs font-medium ${promoState.valid ? 'text-accent-cyan' : 'text-red-400'}`}>
                  {promoState.label}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-zinc-500">
              <span>🔒 SSL Encrypted</span>
              <span>💳 PCI Compliant</span>
              <span>↩ 30-Day Money-Back</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white">Payment Method</h2>
              <span className="text-[10px] text-zinc-500 border border-zinc-700 rounded px-2 py-0.5">Powered by Razorpay</span>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <div className="flex gap-1 mb-5 bg-zinc-800 rounded-lg p-1">
                {tabs.map(t => (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id)}
                    className={[
                      'flex-1 py-1.5 text-xs font-semibold rounded-md transition-all',
                      activeTab === t.id
                        ? 'bg-zinc-700 text-white'
                        : 'text-zinc-500 hover:text-zinc-300',
                    ].join(' ')}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <p className="text-xs text-zinc-600 text-center mb-5">
                Payment handled securely by Razorpay. Click below to open the payment modal.
              </p>

              {payError && (
                <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2">
                  <p className="text-xs text-red-400">{payError}</p>
                </div>
              )}

              {success ? (
                <div className="text-center py-4">
                  <div className="w-12 h-12 bg-green-500/10 border border-green-500/30 rounded-full flex items-center justify-center mx-auto mb-3">
                    <svg className="w-6 h-6 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <h3 className="text-base font-bold text-white mb-1">Payment Successful!</h3>
                  <p className="text-xs text-zinc-400 mb-4">
                    {activating ? 'Activating your plan…' : 'Your plan is now active.'}
                  </p>
                  {!activating && (
                    <button
                      onClick={() => router.push(RISE_HOME_URL)}
                      className="px-6 py-3 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90 text-sm"
                    >
                      Go to Roadmap
                    </button>
                  )}
                  {activating && (
                    <div className="flex justify-center">
                      <div className="w-5 h-5 border-2 border-accent-cyan border-t-transparent rounded-full animate-spin" />
                    </div>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => void handlePay()}
                  disabled={paying || activating || plansLoading || !plan}
                  className="w-full py-3.5 bg-accent-cyan text-black font-semibold rounded-xl hover:opacity-90 text-sm disabled:opacity-40"
                >
                  {activating ? 'Confirming payment…' : paying ? 'Opening payment…' : `Pay ₹${total.toLocaleString('en-IN')}`}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-base flex items-center justify-center">
        <p className="text-sm text-zinc-400">Loading checkout…</p>
      </div>
    }>
      <CheckoutInner />
    </Suspense>
  );
}
