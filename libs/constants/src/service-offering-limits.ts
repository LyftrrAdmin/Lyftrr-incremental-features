// The valid session durations (minutes) a Lifter's service offering can use.
// Shared across onboarding, post-onboarding editing, and the backend's
// ServiceOfferingInputSchema so every surface offers/accepts the identical set.
export const SERVICE_OFFERING_DURATION_OPTIONS_MINUTES = [15, 30, 45, 60, 90] as const;

// Max number of free-form "what you'll help with" tags on one service offering.
export const SERVICE_OFFERING_HELPING_TAGS_MAX = 10;

// Length bounds on a service offering's title/description text.
export const SERVICE_OFFERING_TITLE_MAX_LENGTH = 120;
export const SERVICE_OFFERING_DESCRIPTION_MAX_LENGTH = 500;
