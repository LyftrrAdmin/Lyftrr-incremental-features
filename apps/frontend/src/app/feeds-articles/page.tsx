import { redirect } from 'next/navigation';

export default function FeedsArticlesPage() {
  redirect('/feeds?tab=articles');
}
