export type BadgeType =
  | 'first_session'
  | 'five_sessions'
  | 'ten_sessions'
  | 'first_milestone'
  | 'profile_complete'
  | 'first_review_given'
  | 'referred_a_friend';

export interface BadgeDefinition {
  badgeType: BadgeType;
  displayName: string;
  iconKey: string;
  description: string;
}

export const BADGE_DEFINITIONS: BadgeDefinition[] = [
  { badgeType: 'first_session', displayName: 'First Session', iconKey: 'first_session', description: 'Completed your first mentoring session' },
  { badgeType: 'five_sessions', displayName: 'Five Sessions', iconKey: 'five_sessions', description: 'Completed five mentoring sessions' },
  { badgeType: 'ten_sessions', displayName: 'Ten Sessions', iconKey: 'ten_sessions', description: 'Completed ten mentoring sessions' },
  { badgeType: 'first_milestone', displayName: 'First Milestone', iconKey: 'first_milestone', description: 'Unlocked your first trajectory milestone' },
  { badgeType: 'profile_complete', displayName: 'Complete Profile', iconKey: 'profile_complete', description: 'Filled out all required profile fields' },
  { badgeType: 'first_review_given', displayName: 'First Review', iconKey: 'first_review_given', description: 'Left your first session review' },
  { badgeType: 'referred_a_friend', displayName: 'Referral', iconKey: 'referred_a_friend', description: 'Referred a friend who joined Lyftrr' },
];

export interface BadgeStats {
  sessionCount: number;
  milestoneCount: number;
  profileComplete: boolean;
  reviewCount: number;
  referralCount: number;
  alreadyAwarded: Set<BadgeType>;
}

export const BADGE_TRIGGERS: Record<BadgeType, (stats: BadgeStats) => boolean> = {
  first_session: (s) => s.sessionCount >= 1,
  five_sessions: (s) => s.sessionCount >= 5,
  ten_sessions: (s) => s.sessionCount >= 10,
  first_milestone: (s) => s.milestoneCount >= 1,
  profile_complete: (s) => s.profileComplete,
  first_review_given: (s) => s.reviewCount >= 1,
  referred_a_friend: (s) => s.referralCount >= 1,
};

export function checkBadgeEligibility(badgeType: BadgeType, stats: BadgeStats): boolean {
  if (stats.alreadyAwarded.has(badgeType)) return false;
  return BADGE_TRIGGERS[badgeType](stats);
}
