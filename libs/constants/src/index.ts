// ─── Auth ─────────────────────────────────────────────────────────────────────

export * from './auth';

// ─── Verification ──────────────────────────────────────────────────────────────

export * from './verification';

// ─── Privacy ─────────────────────────────────────────────────────────────────

export const PRIVACY_NOTICE_VERSION = '1.0.0';

// ─── Session refresh signal ───────────────────────────────────────────────────
// Set by the backend (see signalSessionRefresh) on any response where it just changed
// the calling user's Clerk metadata (onboarding completion, future payment/plan changes,
// etc). The frontend's authedFetch wrapper — the one place every authenticated call goes
// through — watches for this header and reloads the Clerk session automatically, so no
// individual UI call site has to remember to do it.

export const SESSION_REFRESH_HEADER = 'X-Lyftrr-Refresh-Session';

// ─── XP Levels ───────────────────────────────────────────────────────────────

export interface XPLevel {
  name: string;
  minXp: number;
  maxXp: number;
  rank: number;
}

export const XP_LEVELS: XPLevel[] = [
  { name: 'Spark',     minXp: 0,     maxXp: 99,    rank: 1 },
  { name: 'Explorer',  minXp: 100,   maxXp: 499,   rank: 2 },
  { name: 'Builder',   minXp: 500,   maxXp: 999,   rank: 3 },
  { name: 'Achiever',  minXp: 1000,  maxXp: 2499,  rank: 4 },
  { name: 'Leader',    minXp: 2500,  maxXp: 4999,  rank: 5 },
  { name: 'Mentor',    minXp: 5000,  maxXp: 9999,  rank: 6 },
  { name: 'Visionary', minXp: 10000, maxXp: 19999, rank: 7 },
  { name: 'Legend',    minXp: 20000, maxXp: Infinity, rank: 8 },
];

export function getLevelForXp(xp: number): XPLevel {
  for (let i = XP_LEVELS.length - 1; i >= 0; i--) {
    if (xp >= XP_LEVELS[i].minXp) return XP_LEVELS[i];
  }
  return XP_LEVELS[0];
}

// ─── Badges ───────────────────────────────────────────────────────────────────

export interface Badge {
  id: string;
  label: string;
  description: string;
  icon: string;
}

export const BADGES: Badge[] = [
  { id: 'first_session',    label: 'First Session',    description: 'Completed your first session',   icon: '🎯' },
  { id: 'streak_7',         label: '7-Day Streak',     description: 'Active 7 days in a row',         icon: '🔥' },
  { id: 'streak_30',        label: '30-Day Streak',    description: 'Active 30 days in a row',        icon: '⚡' },
  { id: 'mentor_10',        label: 'Top Mentor',       description: 'Mentored 10 Risers',             icon: '🌟' },
  { id: 'milestone_first',  label: 'First Milestone',  description: 'Unlocked your first milestone',  icon: '🏆' },
  { id: 'profile_complete', label: 'Complete Profile', description: 'Filled out all profile fields',  icon: '✅' },
];

// ─── Session Status ───────────────────────────────────────────────────────────

export const SESSION_STATUSES = [
  'PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS',
  'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW',
] as const;
export type SessionStatusValue = typeof SESSION_STATUSES[number];

// ─── Skills Taxonomy (MVP — 50 skills) ───────────────────────────────────────

export interface SkillMeta {
  label: string;
  category: 'technical' | 'leadership' | 'domain' | 'soft' | 'mentoring';
}

export const SKILLS: Record<string, SkillMeta> = {
  // Technical
  sql:            { label: 'SQL',                 category: 'technical' },
  python:         { label: 'Python',              category: 'technical' },
  javascript:     { label: 'JavaScript',          category: 'technical' },
  typescript:     { label: 'TypeScript',          category: 'technical' },
  react:          { label: 'React',               category: 'technical' },
  nodejs:         { label: 'Node.js',             category: 'technical' },
  java:           { label: 'Java',                category: 'technical' },
  golang:         { label: 'Go',                  category: 'technical' },
  data_analysis:  { label: 'Data Analysis',       category: 'technical' },
  machine_learning: { label: 'Machine Learning',  category: 'technical' },
  cloud_aws:      { label: 'AWS',                 category: 'technical' },
  cloud_gcp:      { label: 'GCP',                 category: 'technical' },
  devops:         { label: 'DevOps',              category: 'technical' },
  system_design:  { label: 'System Design',       category: 'technical' },
  api_design:     { label: 'API Design',          category: 'technical' },
  // Leadership
  product_management: { label: 'Product Management', category: 'leadership' },
  project_management: { label: 'Project Management', category: 'leadership' },
  team_leadership:    { label: 'Team Leadership',    category: 'leadership' },
  strategic_thinking: { label: 'Strategic Thinking', category: 'leadership' },
  decision_making:    { label: 'Decision Making',    category: 'leadership' },
  stakeholder_mgmt:   { label: 'Stakeholder Management', category: 'leadership' },
  change_management:  { label: 'Change Management',  category: 'leadership' },
  // Domain
  fintech:         { label: 'Fintech',             category: 'domain' },
  healthtech:      { label: 'Healthtech',          category: 'domain' },
  edtech:          { label: 'EdTech',              category: 'domain' },
  ecommerce:       { label: 'E-Commerce',          category: 'domain' },
  saas:            { label: 'SaaS',                category: 'domain' },
  b2b_sales:       { label: 'B2B Sales',           category: 'domain' },
  marketing:       { label: 'Digital Marketing',   category: 'domain' },
  growth_hacking:  { label: 'Growth Hacking',      category: 'domain' },
  ux_design:       { label: 'UX Design',           category: 'domain' },
  business_dev:    { label: 'Business Development', category: 'domain' },
  fundraising:     { label: 'Fundraising',         category: 'domain' },
  // Soft Skills
  communication:   { label: 'Communication',       category: 'soft' },
  public_speaking: { label: 'Public Speaking',     category: 'soft' },
  negotiation:     { label: 'Negotiation',         category: 'soft' },
  critical_thinking: { label: 'Critical Thinking', category: 'soft' },
  problem_solving: { label: 'Problem Solving',     category: 'soft' },
  time_management: { label: 'Time Management',     category: 'soft' },
  adaptability:    { label: 'Adaptability',        category: 'soft' },
  emotional_intelligence: { label: 'Emotional Intelligence', category: 'soft' },
  networking:      { label: 'Networking',          category: 'soft' },
  mentoring:       { label: 'Mentoring',           category: 'soft' },
  writing:         { label: 'Business Writing',    category: 'soft' },
  analytics_thinking: { label: 'Analytical Thinking', category: 'soft' },
  creativity:      { label: 'Creativity',          category: 'soft' },
  collaboration:   { label: 'Collaboration',       category: 'soft' },
  resilience:      { label: 'Resilience',          category: 'soft' },
  // Mentoring / career-coaching expertise (Lifter-facing)
  interview_prep:     { label: 'Interview Prep',      category: 'mentoring' },
  resume_review:      { label: 'Resume Review',       category: 'mentoring' },
  career_transitions: { label: 'Career Transitions',  category: 'mentoring' },
  startup_advice:     { label: 'Startup Advice',      category: 'mentoring' },
};

export type SkillKey = keyof typeof SKILLS;

// ─── Gamification Rules ───────────────────────────────────────────────────────

export const XP_RULES = {
  session_completed:  100,
  milestone_unlocked: 50,
  profile_complete:   75,
  streak_7_days:      200,
  streak_30_days:     500,
  first_session:      150,
  review_given:       25,
} as const;

export type XpAction = keyof typeof XP_RULES;
