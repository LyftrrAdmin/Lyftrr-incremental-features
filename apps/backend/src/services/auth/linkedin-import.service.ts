// LinkedIn profile import with 3s hard timeout per research.md Decision 6.
// Failures are silent — sign-up is never blocked by LinkedIn API issues.
// Missing fields are omitted; caller proceeds with partial or empty data.

const LINKEDIN_TIMEOUT_MS = 3_000;

export interface LinkedInProfile {
  firstName?: string;
  lastName?: string;
  headline?: string;
  avatarUrl?: string;
}

export async function importLinkedInProfile(accessToken: string): Promise<LinkedInProfile> {
  try {
    const fetchPromise = fetch('https://api.linkedin.com/v2/me?projection=(localizedFirstName,localizedLastName,headline,profilePicture(displayImage~:playableStreams))', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('linkedin_import_timeout')), LINKEDIN_TIMEOUT_MS),
    );

    const response = await Promise.race([fetchPromise, timeoutPromise]);

    if (!response.ok) return {};

    const data = await response.json() as Record<string, unknown>;

    const profile: LinkedInProfile = {};
    if (typeof data['localizedFirstName'] === 'string') profile.firstName = data['localizedFirstName'];
    if (typeof data['localizedLastName'] === 'string') profile.lastName = data['localizedLastName'];
    if (typeof data['headline'] === 'string') profile.headline = data['headline'];
    const pic = data['profilePicture'] as Record<string, unknown> | undefined;
    if (typeof pic?.['displayImage'] === 'string') profile.avatarUrl = pic['displayImage'];

    return profile;
  } catch {
    return {};
  }
}
