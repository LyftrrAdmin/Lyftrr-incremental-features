import pino from 'pino';
import { config } from '../../config';

const log = pino({
  level: process.env['LOG_LEVEL'] ?? 'info',
  base: { component: 'linkedin-connect' },
});

// LinkedIn's OIDC scope (name/email/picture only) never includes a profile URL — confirmed
// against the POC at _other/linkedin-poc/server.js. Getting the real vanity profile URL
// requires the `r_profile_basicinfo` scope and a call to /rest/identityMe, which is the
// approach mirrored here (same LinkedIn-Version header the POC verified works).
const LINKEDIN_API_VERSION = '202510.03';

export interface LinkedInConnectProfile {
  profileUrl: string;
  firstName?: string;
  lastName?: string;
}

interface LinkedInLocalizedName {
  localized?: Record<string, string>;
}

interface LinkedInIdentityMeResponse {
  id?: string;
  basicInfo?: {
    profileUrl?: string;
    firstName?: LinkedInLocalizedName;
    lastName?: LinkedInLocalizedName;
  };
}

function firstLocalizedValue(name: LinkedInLocalizedName | undefined): string | undefined {
  const values = name?.localized ? Object.values(name.localized) : [];
  return values[0];
}

export function buildLinkedInConnectAuthorizeUrl(state: string): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.LINKEDIN_CLIENT_ID ?? '',
    redirect_uri: config.LINKEDIN_REDIRECT_URI ?? '',
    scope: 'openid profile email r_profile_basicinfo',
    state,
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
}

export async function exchangeLinkedInConnectCode(code: string): Promise<LinkedInConnectProfile> {
  const tokenRes = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.LINKEDIN_REDIRECT_URI ?? '',
      client_id: config.LINKEDIN_CLIENT_ID ?? '',
      client_secret: config.LINKEDIN_CLIENT_SECRET ?? '',
    }),
  });
  if (!tokenRes.ok) {
    log.error({
      event: 'linkedin_token_exchange_failed',
      status: tokenRes.status,
      body: await tokenRes.text().catch(() => '<unreadable>'),
    });
    throw new Error('linkedin_token_exchange_failed');
  }
  const { access_token } = (await tokenRes.json()) as { access_token: string };

  const meRes = await fetch('https://api.linkedin.com/rest/identityMe', {
    headers: {
      Authorization: `Bearer ${access_token}`,
      'LinkedIn-Version': LINKEDIN_API_VERSION,
    },
  });
  if (!meRes.ok) {
    log.error({
      event: 'linkedin_identity_fetch_failed',
      status: meRes.status,
      body: await meRes.text().catch(() => '<unreadable>'),
    });
    throw new Error('linkedin_identity_fetch_failed');
  }
  const me = (await meRes.json()) as LinkedInIdentityMeResponse;

  const profileUrl = me.basicInfo?.profileUrl;
  if (!profileUrl) {
    log.error({ event: 'linkedin_profile_url_missing', response: me });
    throw new Error('linkedin_profile_url_missing');
  }

  return {
    profileUrl,
    firstName: firstLocalizedValue(me.basicInfo?.firstName),
    lastName: firstLocalizedValue(me.basicInfo?.lastName),
  };
}
