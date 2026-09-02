/** Minimal env so `src/config.ts` validates when tests import production modules. */

process.env.DATABASE_URL ??= 'postgres://test:test@127.0.0.1:5432/lyftrr_test';
process.env.REDIS_URL ??= 'redis://127.0.0.1:6379/0';
process.env.CLERK_SECRET_KEY ??= 'sk_test_00000000000000000000000000000000';
process.env.CLERK_PUBLISHABLE_KEY ??= 'pk_test_00000000000000000000000000000000';
process.env.AI_SERVICE_URL ??= 'http://ai-test.local';
process.env.AI_INTERNAL_API_KEY ??= 'test-key';
// fund-accounts.integration.test.ts mocks lib/razorpayx entirely, but the
// route itself checks config.RAZORPAYX_ACCOUNT_NUMBER before ever calling
// into that module — needs any truthy value, not a real account number.
// Was masked locally by a real value leaking in from a dev apps/backend/.env
// (loaded via dotenv/config in config.ts) that doesn't exist in CI's clean
// checkout, where it correctly surfaced as every fund-account route 500ing.
process.env.RAZORPAYX_ACCOUNT_NUMBER ??= 'test-razorpayx-account';
