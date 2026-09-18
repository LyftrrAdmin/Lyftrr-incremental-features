import { config } from '@/config';
import { authedFetch } from '@/lib/authed-fetch';
import { formatInr } from '@/lib/roi';
import type { MentoringExperienceBand, WhoDoYouHelp } from '@lyftrr/types';

export type ExperienceBand = '0-2' | '3-5' | '6-10' | '10-15' | '15+';
export type UserType = 'riser' | 'lifter' | 'both';

// Shared with RegisterPanel's Language dropdown — kept in one place so the
// registration and profile-edit language pickers never drift apart.
// English + all 22 languages in the Indian Constitution's Eighth Schedule.
export const LANGUAGE_OPTIONS = [
  'English', 'Assamese', 'Bengali', 'Bodo', 'Dogri', 'Gujarati', 'Hindi',
  'Kannada', 'Kashmiri', 'Konkani', 'Maithili', 'Malayalam', 'Manipuri',
  'Marathi', 'Nepali', 'Odia', 'Punjabi', 'Sanskrit', 'Santali', 'Sindhi',
  'Tamil', 'Telugu', 'Urdu',
];

// Shared with the onboarding Lifter dropdown and the Connect-with-Lifter filter
// checkboxes — kept in one place so free-typed industries (the old behaviour)
// can never drift out of sync with the fixed filter list again.
export const INDUSTRY_OPTIONS = [
  'Technology', 'Finance', 'Healthcare', 'Retail', 'Manufacturing',
  'Education', 'Consulting', 'Media & Entertainment', 'Real Estate',
  'Government & Public Sector', 'Non-Profit', 'Telecommunications',
  'Energy', 'Legal', 'Hospitality & Travel', 'Other',
];

export interface CertificationEntry {
  name: string;
  issuer?: string;
  year?: number;
}

export interface UserProfile {
  userId: string;
  userType: UserType;
  name: string;
  photoUrl: string | null;
  bio: string | null;
  currentRole: string | null;
  currentCompany: string | null;
  yearsExperience: ExperienceBand | null;
  skills: string[];
  expertiseAreas: string[];
  keyAchievements: string | null;
  whoDoYouHelp: WhoDoYouHelp[];
  mentoringYearsExperience: MentoringExperienceBand | null;
  industry: string | null;
  function: string | null;
  targetRole: string | null;
  careerAmbition: string | null;
  certifications: CertificationEntry[];
  dateOfBirth: string | null;
  gender: string | null;
  languages: string[];
  totalSessions: number;
  roiPublicInr: number | null;
  // Platform-wide kill switch — hide the Delete Account control entirely when false.
  isDeleteEnabled: boolean;
  // Platform-wide kill switch — hide the Reset Account control entirely when false.
  isResetEnabled: boolean;
}

export type PatchUserProfile = {
  name?: string;
  photoUrl?: string | null;
  bio?: string | null;
  currentRole?: string | null;
  currentCompany?: string | null;
  yearsExperience?: ExperienceBand | null;
  skills?: string[];
  expertiseAreas?: string[];
  keyAchievements?: string | null;
  whoDoYouHelp?: WhoDoYouHelp[];
  mentoringYearsExperience?: MentoringExperienceBand | null;
  industry?: string | null;
  function?: string | null;
  targetRole?: string | null;
  careerAmbition?: string | null;
  certifications?: CertificationEntry[];
  dateOfBirth?: string | null;
  gender?: string | null;
  languages?: string[];
};

const EXPERIENCE_LABELS: Record<ExperienceBand, string> = {
  '0-2': 'Early career (0-2 years)',
  '3-5': 'Mid-Level (3-5 years)',
  '6-10': 'Senior (6-10 years)',
  '10-15': 'Expert (10-15 years)',
  '15+': 'Executive (15+ years)',
};

const USER_TYPE_LABELS: Record<UserType, string> = {
  riser: 'Riser',
  lifter: 'Lifter',
  both: 'Riser & Lifter',
};

export function buildHeadline(
  currentRole: string | null,
  currentCompany: string | null,
): string {
  if (currentRole && currentCompany) return `${currentRole} at ${currentCompany}`;
  return currentRole ?? currentCompany ?? '';
}

export function parseHeadline(headline: string): {
  currentRole: string | null;
  currentCompany: string | null;
} {
  const trimmed = headline.trim();
  if (!trimmed) return { currentRole: null, currentCompany: null };
  const at = trimmed.lastIndexOf(' at ');
  if (at === -1) return { currentRole: trimmed, currentCompany: null };
  return {
    currentRole: trimmed.slice(0, at).trim() || null,
    currentCompany: trimmed.slice(at + 4).trim() || null,
  };
}

export function experienceLabel(years: ExperienceBand | null): string {
  if (!years) return 'Not set';
  return EXPERIENCE_LABELS[years];
}

export function userTypeLabel(userType: UserType): string {
  return USER_TYPE_LABELS[userType];
}

// Skills are stored as canonical catalog keys ("product_management"), not
// display labels — this is a read-only presentation helper, not a data change.
export function prettifySkillKey(key: string): string {
  return key
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => (word.toUpperCase() === 'SQL' ? 'SQL' : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

export interface ProfileForm {
  fullName: string;
  headline: string;
  bio: string;
  skills: string[];
  industry: string;
  function: string;
  functionShort: string;
  targetRole: string;
  careerGoal: string;
  careerStage: string;
  levelLabel: string;
  roiPublic: string;
  sessions: number;
  avatarUrl: string | null;
}

export function profileToForm(api: UserProfile): ProfileForm {
  const fn = api.function ?? '';
  return {
    fullName: api.name,
    headline: buildHeadline(api.currentRole, api.currentCompany),
    bio: api.bio ?? '',
    skills: api.skills,
    industry: api.industry ?? '',
    function: fn,
    functionShort: fn.split(/\s+/)[0] ?? '',
    targetRole: api.targetRole ?? '',
    careerGoal: api.careerAmbition ?? '',
    careerStage: experienceLabel(api.yearsExperience),
    levelLabel: userTypeLabel(api.userType),
    roiPublic: api.roiPublicInr != null ? formatInr(api.roiPublicInr) : '—',
    sessions: api.totalSessions,
    avatarUrl: api.photoUrl,
  };
}

export function formToPatch(form: ProfileForm): PatchUserProfile {
  const { currentRole, currentCompany } = parseHeadline(form.headline);
  const patch: PatchUserProfile = {
    name: form.fullName.trim(),
    bio: form.bio.trim() || null,
    currentRole,
    currentCompany,
    skills: form.skills,
    industry: form.industry.trim() || null,
    function: form.function.trim() || null,
    targetRole: form.targetRole.trim() || null,
    careerAmbition: form.careerGoal.trim() || null,
  };
  if (form.avatarUrl && !form.avatarUrl.startsWith('blob:')) {
    patch.photoUrl = form.avatarUrl;
  }
  return patch;
}

export async function fetchUserProfile(signal?: AbortSignal): Promise<UserProfile> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me/profile`, {
    signal,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 404) throw new Error('user_not_found');
  if (!res.ok) throw new Error(`profile_${res.status}`);
  return res.json() as Promise<UserProfile>;
}

export async function resetMyAccount(): Promise<void> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me/reset`, {
    method: 'DELETE',
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('forbidden');
  if (!res.ok) throw new Error(`reset_${res.status}`);
}

/** Ends the account (soft delete: account_status='deleted') — distinct from
 *  resetMyAccount above, which wipes data but keeps the account itself. */
export async function deleteMyAccount(reason?: string): Promise<void> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me/delete-account`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reason ? { reason } : {}),
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 403) throw new Error('delete_account_disabled');
  if (res.status === 409) throw new Error('already_deleted');
  if (!res.ok) throw new Error(`delete_account_${res.status}`);
}

export async function patchUserProfile(body: PatchUserProfile): Promise<UserProfile> {
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 404) throw new Error('user_not_found');
  if (res.status === 422) {
    // Distinguishes invalid_skill_keys / too_few_skills / too_many_skills so
    // callers can show an accurate message instead of a generic one.
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? 'validation_error');
  }
  if (!res.ok) throw new Error(`profile_${res.status}`);
  return res.json() as Promise<UserProfile>;
}

/** Uploads a new avatar (multipart, field "avatar") and returns the resulting public URL. */
export async function uploadAvatar(file: File): Promise<{ avatarUrl: string }> {
  const formData = new FormData();
  formData.append('avatar', file);
  const res = await authedFetch(`${config.NEXT_PUBLIC_API_URL}/api/users/me/avatar`, {
    method: 'POST',
    body: formData,
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (res.status === 400) throw new Error('unsupported_type');
  if (res.status === 503) throw new Error('storage_not_configured');
  if (!res.ok) throw new Error(`avatar_${res.status}`);
  return res.json() as Promise<{ avatarUrl: string }>;
}
