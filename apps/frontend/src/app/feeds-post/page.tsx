import { redirect } from 'next/navigation';

export default function FeedsPostPage() {
  redirect('/feeds?tab=posts');
}
