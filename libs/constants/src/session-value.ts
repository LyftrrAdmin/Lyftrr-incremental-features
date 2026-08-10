// The platform-wide bounds on a Lifter's per-session price (service_offerings.price_inr).
// Shared so onboarding (ServiceOfferingInputSchema) and post-onboarding profile
// editing (PATCH /api/lifter/offerings/:id) enforce the identical range.
export const SESSION_VALUE_MIN_INR = 500;
export const SESSION_VALUE_MAX_INR = 10_000;
