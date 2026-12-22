import { redirect } from 'next/navigation';

export default function CreateArticleRoute() {
  redirect('/feeds/articles/new');
}
