import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.hoisted(() => {
  process.env['NODE_ENV'] = 'test'; // forces memory rate limiters, no Redis needed
  process.env['MSG91_AUTH_KEY'] = 'test-authkey';
  process.env['MSG91_OTP_TEMPLATE_ID'] = 'test-template';
});

const { mockSendOtp, mockVerifyOtp } = vi.hoisted(() => ({
  mockSendOtp: vi.fn(),
  mockVerifyOtp: vi.fn(),
}));
vi.mock('../../lib/msg91', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/msg91')>();
  return { ...actual, sendOtp: mockSendOtp, verifyOtp: mockVerifyOtp };
});

const { mockGetUserList, mockCreateSignInToken, mockGetUser, mockCreatePhoneNumber, mockUpdatePhoneNumber, mockUpdateUser } = vi.hoisted(() => ({
  mockGetUserList: vi.fn(),
  mockCreateSignInToken: vi.fn(),
  mockGetUser: vi.fn(),
  mockCreatePhoneNumber: vi.fn(),
  mockUpdatePhoneNumber: vi.fn(),
  mockUpdateUser: vi.fn(),
}));
vi.mock('@clerk/backend', () => ({
  createClerkClient: () => ({
    users: { getUserList: mockGetUserList, getUser: mockGetUser, updateUser: mockUpdateUser },
    signInTokens: { createSignInToken: mockCreateSignInToken },
    phoneNumbers: { createPhoneNumber: mockCreatePhoneNumber, updatePhoneNumber: mockUpdatePhoneNumber },
  }),
}));

const { mockVerifiedClerkUserId } = vi.hoisted(() => ({ mockVerifiedClerkUserId: vi.fn() }));
vi.mock('../../lib/clerk-auth', () => ({ verifiedClerkUserId: mockVerifiedClerkUserId }));

const { mockEnsureUserFromClerk } = vi.hoisted(() => ({ mockEnsureUserFromClerk: vi.fn() }));
vi.mock('../../services/user-provisioning.service', () => ({ ensureUserFromClerk: mockEnsureUserFromClerk }));

const { mockDbSet, mockGetDb } = vi.hoisted(() => {
  const mockDbWhere = vi.fn().mockResolvedValue(undefined);
  const mockDbSet = vi.fn(() => ({ where: mockDbWhere }));
  const mockDbUpdate = vi.fn(() => ({ set: mockDbSet }));
  return { mockDbSet, mockGetDb: vi.fn(() => ({ update: mockDbUpdate })) };
});
vi.mock('../../db', () => ({ getDb: mockGetDb, schema: { profiles: { user_id: 'user_id' } } }));

import express from 'express';
import request from 'supertest';
import { otpRouter } from '../../routes/auth/otp';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', otpRouter);
  return app;
}

const PHONE = '+919876543210';

describe('POST /api/auth/check-phone', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a non-E.164 phone', async () => {
    const res = await request(buildApp()).post('/api/auth/check-phone').send({ phone: '9876543210' });
    expect(res.status).toBe(400);
  });

  it('reports available when no Clerk user has this phone', async () => {
    mockGetUserList.mockResolvedValue({ data: [] });
    const res = await request(buildApp()).post('/api/auth/check-phone').send({ phone: PHONE });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ available: true });
    expect(mockGetUserList).toHaveBeenCalledWith({ phoneNumber: [PHONE] });
  });

  it('reports unavailable when a Clerk user already has this phone', async () => {
    mockGetUserList.mockResolvedValue({ data: [{ id: 'user_1' }] });
    const res = await request(buildApp()).post('/api/auth/check-phone').send({ phone: PHONE });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ available: false });
  });
});

describe('POST /api/auth/send-otp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a non-E.164 phone', async () => {
    const res = await request(buildApp()).post('/api/auth/send-otp').send({ phone: '9876543210' });
    expect(res.status).toBe(400);
  });

  it('sends the OTP for a valid phone', async () => {
    mockSendOtp.mockResolvedValue({ requestId: 'req-1' });
    const res = await request(buildApp()).post('/api/auth/send-otp').send({ phone: PHONE });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sent: true });
    expect(mockSendOtp).toHaveBeenCalledWith(PHONE);
  });

  it('enforces the 30s cooldown between sends for the same phone', async () => {
    mockSendOtp.mockResolvedValue({ requestId: 'req-1' });
    const app = buildApp();
    const first = await request(app).post('/api/auth/send-otp').send({ phone: '+919876500001' });
    expect(first.status).toBe(200);
    const second = await request(app).post('/api/auth/send-otp').send({ phone: '+919876500001' });
    expect(second.status).toBe(429);
    expect(second.body.reason).toBe('cooldown');
  });

  it('returns 502 when MSG91 itself errors', async () => {
    const { Msg91ApiError } = await import('../../lib/msg91');
    mockSendOtp.mockRejectedValue(new Msg91ApiError(500, 'boom'));
    const res = await request(buildApp()).post('/api/auth/send-otp').send({ phone: '+919876500002' });
    expect(res.status).toBe(502);
  });
});

describe('POST /api/auth/verify-otp (sign-in)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a missing otp', async () => {
    const res = await request(buildApp()).post('/api/auth/verify-otp').send({ phone: PHONE });
    expect(res.status).toBe(400);
  });

  it('returns invalid_otp when MSG91 says the code is wrong', async () => {
    mockVerifyOtp.mockResolvedValue({ ok: false, reason: 'invalid_otp' });
    const res = await request(buildApp()).post('/api/auth/verify-otp').send({ phone: PHONE, otp: '000000' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid_otp' });
    expect(mockGetUserList).not.toHaveBeenCalled();
  });

  it('rejects (404) a verified phone with no linked Clerk account — sign-in only, never creates one', async () => {
    mockVerifyOtp.mockResolvedValue({ ok: true });
    mockGetUserList.mockResolvedValue({ data: [] });
    const res = await request(buildApp()).post('/api/auth/verify-otp').send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'no_account_for_phone' });
    expect(mockCreateSignInToken).not.toHaveBeenCalled();
  });

  it('rejects ambiguous phone ownership rather than guessing an account', async () => {
    mockVerifyOtp.mockResolvedValue({ ok: true });
    mockGetUserList.mockResolvedValue({ data: [{ id: 'u1' }, { id: 'u2' }] });
    const res = await request(buildApp()).post('/api/auth/verify-otp').send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(409);
  });

  it('issues a Clerk sign-in ticket for a verified phone with exactly one linked account', async () => {
    mockVerifyOtp.mockResolvedValue({ ok: true });
    mockGetUserList.mockResolvedValue({ data: [{ id: 'user_123' }] });
    mockCreateSignInToken.mockResolvedValue({ token: 'ticket-abc' });
    const res = await request(buildApp()).post('/api/auth/verify-otp').send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ticket: 'ticket-abc' });
    expect(mockCreateSignInToken).toHaveBeenCalledWith({ userId: 'user_123', expiresInSeconds: 60 });
  });
});

describe('POST /api/auth/verify-phone (registration, authenticated post-email-verification)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects when there is no verified session', async () => {
    mockVerifiedClerkUserId.mockResolvedValue(null);
    const res = await request(buildApp())
      .post('/api/auth/verify-phone')
      .send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(401);
    expect(mockVerifyOtp).not.toHaveBeenCalled();
  });

  it('rejects an invalid OTP without touching Clerk', async () => {
    mockVerifiedClerkUserId.mockResolvedValue('user_1');
    mockVerifyOtp.mockResolvedValue({ ok: false, reason: 'invalid_otp' });
    const res = await request(buildApp())
      .post('/api/auth/verify-phone')
      .send({ phone: PHONE, otp: '000000' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid_otp' });
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it('flips the existing unverified phone (attached at signUp.create time) to verified, and syncs profiles.phone', async () => {
    mockVerifiedClerkUserId.mockResolvedValue('user_1');
    mockVerifyOtp.mockResolvedValue({ ok: true });
    mockGetUser.mockResolvedValue({
      phoneNumbers: [{ id: 'pn_1', phoneNumber: PHONE, verification: { status: 'unverified' } }],
    });
    mockUpdatePhoneNumber.mockResolvedValue({});
    mockEnsureUserFromClerk.mockResolvedValue({ id: 'db_user_1' });
    const res = await request(buildApp())
      .post('/api/auth/verify-phone')
      .send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ verified: true });
    expect(mockUpdatePhoneNumber).toHaveBeenCalledWith('pn_1', { verified: true });
    expect(mockCreatePhoneNumber).not.toHaveBeenCalled();
    expect(mockEnsureUserFromClerk).toHaveBeenCalledWith('user_1');
    expect(mockDbSet).toHaveBeenCalledWith({ phone: PHONE });
    expect(mockUpdateUser).not.toHaveBeenCalled(); // no pending_phone on this user, nothing to clear
  });

  it('clears unsafeMetadata.pending_phone on success, preserving other metadata keys', async () => {
    mockVerifiedClerkUserId.mockResolvedValue('user_1');
    mockVerifyOtp.mockResolvedValue({ ok: true });
    mockGetUser.mockResolvedValue({
      phoneNumbers: [],
      unsafeMetadata: { pending_phone: PHONE, gender: 'Male', date_of_birth: '1995-09-15' },
    });
    mockCreatePhoneNumber.mockResolvedValue({});
    mockEnsureUserFromClerk.mockResolvedValue({ id: 'db_user_1' });
    const res = await request(buildApp())
      .post('/api/auth/verify-phone')
      .send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(200);
    expect(mockUpdateUser).toHaveBeenCalledWith('user_1', {
      unsafeMetadata: { gender: 'Male', date_of_birth: '1995-09-15' },
    });
  });

  it('is idempotent when the phone is already verified', async () => {
    mockVerifiedClerkUserId.mockResolvedValue('user_1');
    mockVerifyOtp.mockResolvedValue({ ok: true });
    mockGetUser.mockResolvedValue({
      phoneNumbers: [{ id: 'pn_1', phoneNumber: PHONE, verification: { status: 'verified' } }],
    });
    mockEnsureUserFromClerk.mockResolvedValue({ id: 'db_user_1' });
    const res = await request(buildApp())
      .post('/api/auth/verify-phone')
      .send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(200);
    expect(mockUpdatePhoneNumber).not.toHaveBeenCalled();
  });

  it('attaches a fresh verified phone when the user has no matching number yet (the common case — RegisterPanel never attaches phone to signUp.create())', async () => {
    mockVerifiedClerkUserId.mockResolvedValue('user_1');
    mockVerifyOtp.mockResolvedValue({ ok: true });
    mockGetUser.mockResolvedValue({ phoneNumbers: [] });
    mockCreatePhoneNumber.mockResolvedValue({});
    mockEnsureUserFromClerk.mockResolvedValue({ id: 'db_user_1' });
    const res = await request(buildApp())
      .post('/api/auth/verify-phone')
      .send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(200);
    expect(mockCreatePhoneNumber).toHaveBeenCalledWith({ userId: 'user_1', phoneNumber: PHONE, verified: true });
    expect(mockDbSet).toHaveBeenCalledWith({ phone: PHONE });
  });

  it('returns 409 when Clerk refuses to attach the phone (e.g. already used elsewhere), without touching the DB', async () => {
    mockVerifiedClerkUserId.mockResolvedValue('user_1');
    mockVerifyOtp.mockResolvedValue({ ok: true });
    mockGetUser.mockResolvedValue({ phoneNumbers: [] });
    mockCreatePhoneNumber.mockRejectedValue(new Error('conflict'));
    const res = await request(buildApp())
      .post('/api/auth/verify-phone')
      .send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'phone_already_in_use' });
    expect(mockEnsureUserFromClerk).not.toHaveBeenCalled();
  });

  it('still returns success if the profiles.phone sync fails — Clerk is already the source of truth', async () => {
    mockVerifiedClerkUserId.mockResolvedValue('user_1');
    mockVerifyOtp.mockResolvedValue({ ok: true });
    mockGetUser.mockResolvedValue({ phoneNumbers: [] });
    mockCreatePhoneNumber.mockResolvedValue({});
    mockEnsureUserFromClerk.mockRejectedValue(new Error('db down'));
    const res = await request(buildApp())
      .post('/api/auth/verify-phone')
      .send({ phone: PHONE, otp: '123456' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ verified: true });
  });
});
