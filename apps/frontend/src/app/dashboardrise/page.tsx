import { redirect } from 'next/navigation';
import { RISE_HOME_URL } from '@/lib/auth-redirect';

/** Retired route — kept only so old bookmarks/links don't 404. The live page is /rise. */
export default function DashboardRisePage() {
  redirect(RISE_HOME_URL);
}
