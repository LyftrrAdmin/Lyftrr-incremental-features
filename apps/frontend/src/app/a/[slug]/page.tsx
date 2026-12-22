import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { fetchPublicArticle } from '@/lib/feed-api';
import { formatRelativeTime } from '@/lib/feed-formatters';
import { HeartIcon, FeedsCommentIcon, FeedsRepostIcon } from '@/components/feeds/FeedsSidebars';
import { ArticleVisitTracker } from '@/components/feeds/ArticleVisitTracker';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const article = await fetchPublicArticle(slug);
    return {
      title: `${article.og.title} — LYFTRR`,
      description: article.og.description || article.subtitle || article.excerpt || undefined,
      alternates: {
        canonical: article.canonical_url || `https://lyftrr.com/a/${slug}`,
      },
      openGraph: {
        type: 'article',
        title: article.og.title,
        description: article.og.description,
        url: article.og.url || article.canonical_url,
        siteName: article.og.site_name || 'Lyftrr',
        images: article.og.image ? [{ url: article.og.image }] : [],
        publishedTime: article.og.published_time,
        authors: [article.og.author],
      },
      twitter: {
        card: 'summary_large_image',
        title: article.og.title,
        description: article.og.description,
        images: article.og.image ? [article.og.image] : [],
      },
    };
  } catch {
    return {
      title: 'Article Not Found — LYFTRR',
    };
  }
}

export default async function PublicArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  let article;
  try {
    article = await fetchPublicArticle(slug);
  } catch {
    notFound();
  }

  return (
    <div className="min-h-screen bg-dash-header-bg text-white font-outfit">
      {/* Client visit tracker fired from browser when ?ref= is present */}
      <Suspense fallback={null}>
        <ArticleVisitTracker slug={slug} />
      </Suspense>

      {/* Top Bar for Public View */}
      <header className="sticky top-0 z-40 border-b border-divider bg-dash-header-bg/95 backdrop-blur-md">
        <div className="mx-auto flex h-[73px] max-w-[1200px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/lyftrr-wordmark-tm.png"
              alt="LYFTRR"
              className="h-[26px] w-auto object-contain"
            />
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href="/auth"
              className="font-outfit text-sm font-medium text-text-secondary hover:text-white transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/auth/register"
              className="rounded-xl bg-accent-cyan px-4 py-2 font-outfit text-sm font-medium text-base hover:opacity-90 transition-opacity"
            >
              Join Lyftrr
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[860px] px-4 py-10 sm:px-6 lg:px-8">
        <article className="flex flex-col gap-6">
          {/* Cover image using next/image with sizes */}
          {article.cover_url && (
            <div className="relative h-[360px] w-full overflow-hidden rounded-[20px] md:rounded-[24px] border border-dash-panel-border bg-dash-panel-bg shadow-xl">
              <Image
                src={article.cover_url}
                alt={article.title}
                fill
                priority
                sizes="(max-width: 860px) 100vw, 860px"
                className="object-cover"
              />
            </div>
          )}

          {/* Title & Read Time */}
          <div className="flex flex-wrap items-start justify-between gap-3 pt-2">
            <h1 className="font-outfit text-3xl md:text-4xl font-bold text-white leading-tight">
              {article.title}
            </h1>
            {article.read_time_minutes != null && (
              <span className="brand-gradient-text shrink-0 font-outfit text-base font-semibold mt-1">
                {article.read_time_minutes} min read
              </span>
            )}
          </div>

          {article.subtitle && (
            <p className="font-outfit text-lg text-text-secondary leading-relaxed">
              {article.subtitle}
            </p>
          )}

          {/* Author info & Date */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-y border-divider py-4 my-2">
            <div className="flex items-center gap-3">
              {article.author.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={article.author.avatar_url}
                  alt={article.author.name}
                  className="h-10 w-10 rounded-full object-cover"
                />
              ) : (
                <div
                  role="img"
                  aria-label={article.author.name}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-elevated font-semibold text-text-primary text-sm"
                >
                  {article.author.name
                    .trim()
                    .split(/\s+/)
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </div>
              )}
              <div>
                <p className="font-outfit text-[16px] font-medium text-white">
                  {article.author.name}
                </p>
                {article.author.headline && (
                  <p className="font-outfit text-xs text-text-secondary">
                    {article.author.headline}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-6 text-sm text-text-secondary">
              <span>{formatRelativeTime(article.published_at)}</span>
              <div className="flex items-center gap-1.5">
                <HeartIcon filled className="h-4 w-4" />
                <span>{article.counts.likes}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <FeedsCommentIcon className="h-4 w-4" />
                <span>{article.counts.comments}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <FeedsRepostIcon className="h-3 w-3 rotate-90" />
                <span>{article.counts.shares}</span>
              </div>
            </div>
          </div>

          {/* Article Body HTML */}
          <div
            className="prose prose-invert max-w-none font-outfit text-[16px] leading-relaxed text-feeds-meta-text [&_h2]:text-white [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:mt-8 [&_h2]:mb-3 [&_h3]:text-white [&_h3]:text-xl [&_h3]:font-medium [&_h3]:mt-6 [&_h3]:mb-2 [&_p]:mt-4 [&_blockquote]:border-l-2 [&_blockquote]:border-accent-cyan [&_blockquote]:pl-4 [&_blockquote]:italic [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ul]:mt-3 [&_a]:text-accent-cyan [&_a]:underline [&_a]:underline-offset-2 [&_a.lyftrr-button]:inline-block [&_a.lyftrr-button]:rounded-xl [&_a.lyftrr-button]:bg-accent-cyan [&_a.lyftrr-button]:px-5 [&_a.lyftrr-button]:py-2.5 [&_a.lyftrr-button]:text-sm [&_a.lyftrr-button]:font-semibold [&_a.lyftrr-button]:text-base [&_a.lyftrr-button]:no-underline [&_ol]:list-decimal [&_ol]:space-y-1 [&_ol]:pl-5 [&_ol]:mt-2 [&_ul.lyftrr-checklist]:list-none [&_ul.lyftrr-checklist]:pl-0 [&_li.lyftrr-checklist-item]:flex [&_li.lyftrr-checklist-item]:items-start [&_li.lyftrr-checklist-item]:gap-2 [&_img]:rounded-xl [&_img]:max-w-full [&_img]:h-auto"
            dangerouslySetInnerHTML={{ __html: article.body_html }}
          />

          {/* Call-to-action Section */}
          <section className="mt-12 rounded-[24px] border border-dash-panel-border bg-dash-panel-bg p-8 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex flex-col gap-2 text-center sm:text-left">
              <h2 className="text-xl font-bold text-white">Connect with {article.author.name}</h2>
              <p className="text-sm text-text-secondary max-w-md">
                Accelerate your career with 1-on-1 mentorship, tailored roadmaps, and interview guidance on Lyftrr.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/book-session?lifter=${article.author.id}`}
                className="rounded-xl border border-accent-cyan px-5 py-2.5 font-outfit text-sm font-semibold text-accent-cyan hover:bg-accent-cyan/10 transition-colors"
              >
                Book a session
              </Link>
              <Link
                href="/auth/register"
                className="rounded-xl bg-accent-cyan px-5 py-2.5 font-outfit text-sm font-semibold text-base hover:opacity-90 transition-opacity"
              >
                Join Lyftrr
              </Link>
            </div>
          </section>
        </article>
      </main>
    </div>
  );
}
