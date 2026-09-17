import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// MSG91_DEV_STATIC_OTP is read from config at call time (not module load
// time), so it's safe to flip process.env between tests here without
// re-importing the module — unlike MSG91_AUTH_KEY/TEMPLATE_ID elsewhere in
// this repo's tests, which get baked in via config.ts's module-load-time parse.
describe('lib/msg91 — dev static OTP bypass', () => {
  const ORIGINAL_ENV = { ...process.env };

  beforeEach(() => {
    process.env['NODE_ENV'] = 'test';
    process.env['MSG91_AUTH_KEY'] = 'unused-in-these-tests';
    process.env['MSG91_OTP_TEMPLATE_ID'] = 'unused-in-these-tests';
    vi.restoreAllMocks();
    // config.ts parses process.env once at module load and caches the
    // result — force a fresh parse per test so mutating process.env above
    // actually takes effect, instead of reusing the first test's config.
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllGlobals();
  });

  it('is OFF by default — sendOtp still calls the real MSG91 API when MSG91_DEV_STATIC_OTP is unset', async () => {
    delete process.env['MSG91_DEV_STATIC_OTP'];
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ type: 'success', request_id: 'real-req' }),
    });
    vi.stubGlobal('fetch', fetchSpy);

    const { sendOtp } = await import('../msg91');
    const result = await sendOtp('+919876543210');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ requestId: 'real-req' });
  });

  it('when MSG91_DEV_STATIC_OTP is set, sendOtp does NOT call MSG91 at all', async () => {
    process.env['MSG91_DEV_STATIC_OTP'] = '123456';
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const { sendOtp } = await import('../msg91');
    const result = await sendOtp('+919876543210');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result).toEqual({ requestId: 'dev-static-otp-bypass' });
    expect(warnSpy).toHaveBeenCalled(); // loud, not silent
  });

  it('when MSG91_DEV_STATIC_OTP is set, verifyOtp accepts ONLY that exact code, for any phone, without calling MSG91', async () => {
    process.env['MSG91_DEV_STATIC_OTP'] = '123456';
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const { verifyOtp } = await import('../msg91');
    const good = await verifyOtp('+919876543210', '123456');
    const bad = await verifyOtp('+911111111111', '000000');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(good).toEqual({ ok: true });
    expect(bad).toEqual({ ok: false, reason: 'invalid_otp' });
  });

  it('verifyOtp still calls the real MSG91 API when MSG91_DEV_STATIC_OTP is unset', async () => {
    delete process.env['MSG91_DEV_STATIC_OTP'];
    const fetchSpy = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ type: 'success', message: 'OTP verified success' }),
    });
    vi.stubGlobal('fetch', fetchSpy);

    const { verifyOtp } = await import('../msg91');
    const result = await verifyOtp('+919876543210', '999999');

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true });
  });
});
