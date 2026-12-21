import type {
  PostView,
  CommentView,
  FeedAnalytics,
  TrendingArticle,
  FeedSuggestions,
  PublicArticleView,
} from './feed-api';

export const MOCK_ANALYTICS: FeedAnalytics = {
  impressions: 1200,
  posts: 24,
  articles: 18,
  comments: 100,
  likes: 180,
  saves: 14,
};

export const MOCK_SAVED_ARTICLES: PostView[] = [
  {
    id: 'art-saved-1',
    kind: 'article',
    status: 'published',
    title: '5 PM Interview mistakes (and how to avoid them)',
    subtitle: 'Common pitfalls and how to avoid them in product interviews',
    slug: '5-pm-interview-mistakes-and-how-to-avoid-them',
    body: '',
    excerpt: 'Landing a Product Manager role isn’t just about knowing frameworks and buzzwords...',
    cover_url: '/images/feeds-article-thumbnail.png',
    read_time_minutes: 5,
    published_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    scheduled_at: null,
    created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    author: {
      id: 'author-priya',
      name: 'Priya Kapoor',
      avatar_url: '/images/myra-smith-avatar.png',
      headline: 'Product Designer, Swiggy',
      current_role: 'Product Designer',
      current_company: 'Swiggy',
    },
    tags: [{ tag: 'ProductDesign', skill_key: 'product-design' }],
    media: [],
    poll: null,
    counts: { likes: 100, comments: 30, shares: 10, bookmarks: 4 },
    viewer: { liked: true, bookmarked: true, is_author: false },
  },
  {
    id: 'art-saved-2',
    kind: 'article',
    status: 'published',
    title: 'How I moved from Engineering to Product...',
    subtitle: 'My journey and transition frameworks',
    slug: 'how-i-moved-from-engineering-to-product',
    body: '',
    excerpt: 'Transitioning from a developer mindset to product strategy required unlearning many habits...',
    cover_url: '/images/feeds-article-thumbnail.png',
    read_time_minutes: 5,
    published_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
    scheduled_at: null,
    created_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
    author: {
      id: 'author-priya',
      name: 'Priya Kapoor',
      avatar_url: '/images/myra-smith-avatar.png',
      headline: 'Product Designer, Swiggy',
      current_role: 'Product Designer',
      current_company: 'Swiggy',
    },
    tags: [{ tag: 'ProductManagement', skill_key: 'product-management' }],
    media: [],
    poll: null,
    counts: { likes: 100, comments: 30, shares: 10, bookmarks: 3 },
    viewer: { liked: false, bookmarked: true, is_author: false },
  },
  {
    id: 'art-saved-3',
    kind: 'article',
    status: 'published',
    title: 'Roadmap to become a Senior PM in 2026',
    subtitle: 'Skills and milestones required for advancement',
    slug: 'roadmap-to-become-a-senior-pm-in-2026',
    body: '',
    excerpt: 'Here are the key competencies you need to cultivate to scale from IC PM to Senior PM...',
    cover_url: '/images/feeds-article-thumbnail.png',
    read_time_minutes: 5,
    published_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    scheduled_at: null,
    created_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    author: {
      id: 'author-priya',
      name: 'Priya Kapoor',
      avatar_url: '/images/myra-smith-avatar.png',
      headline: 'Product Designer, Swiggy',
      current_role: 'Product Designer',
      current_company: 'Swiggy',
    },
    tags: [{ tag: 'CareerGrowth', skill_key: 'career-growth' }],
    media: [],
    poll: null,
    counts: { likes: 100, comments: 30, shares: 10, bookmarks: 5 },
    viewer: { liked: false, bookmarked: true, is_author: false },
  },
];

export const MOCK_TRENDING_ARTICLES: TrendingArticle[] = [
  {
    id: 'art-saved-1',
    slug: '5-pm-interview-mistakes-and-how-to-avoid-them',
    title: '5 PM Interview mistakes (and how to avoid them)',
    read_time_minutes: 5,
    likes: 100,
    cover_url: null,
    author: { id: 'author-priya', name: 'Priya Kapoor' },
    engagement_7d: 142,
  },
  {
    id: 'art-saved-2',
    slug: 'how-i-moved-from-engineering-to-product',
    title: 'How I moved from Engineering to Product...',
    read_time_minutes: 5,
    likes: 100,
    cover_url: null,
    author: { id: 'author-priya', name: 'Priya Kapoor' },
    engagement_7d: 120,
  },
  {
    id: 'art-saved-3',
    slug: 'roadmap-to-become-a-senior-pm-in-2026',
    title: 'Roadmap to become a Senior PM in 2026',
    read_time_minutes: 5,
    likes: 100,
    cover_url: null,
    author: { id: 'author-priya', name: 'Priya Kapoor' },
    engagement_7d: 95,
  },
];

export const MOCK_SUGGESTIONS: FeedSuggestions = {
  risers: [
    {
      id: 'riser-1',
      name: 'Madhari Roy',
      avatar_url: '/images/myra-smith-avatar.png',
      headline: 'Product Designer',
      match_score: 94,
      connect_status: 'none',
    },
    {
      id: 'riser-2',
      name: 'Mia Sharma',
      avatar_url: '/images/akash-rai-avatar.png',
      headline: 'Aspiring PM',
      match_score: 94,
      connect_status: 'none',
    },
    {
      id: 'riser-3',
      name: 'Rohit Kapoor',
      avatar_url: '/images/arun-kumar-avatar.png',
      headline: 'Frontend Engineer',
      match_score: 94,
      connect_status: 'none',
    },
  ],
  lifters: [
    {
      id: 'lifter-1',
      name: 'Madhari Roy',
      avatar_url: '/images/myra-smith-avatar.png',
      headline: 'Staff Product Designer',
      match_score: 94,
    },
    {
      id: 'lifter-2',
      name: 'Mukesh Sharma',
      avatar_url: '/images/akash-rai-avatar.png',
      headline: 'Director of Engineering',
      match_score: 94,
    },
    {
      id: 'lifter-3',
      name: 'Rohit Kapoor',
      avatar_url: '/images/arun-kumar-avatar.png',
      headline: 'VP of Product',
      match_score: 94,
    },
  ],
};

export const MOCK_FEED_ITEMS: PostView[] = [
  {
    id: 'post-1',
    kind: 'post',
    status: 'published',
    title: null,
    subtitle: null,
    slug: null,
    body: 'Completed SQL Advanced milestone today! Finally understood window functions after struggling for weeks.',
    excerpt: 'Completed SQL Advanced milestone today! Finally understood window functions after struggling for weeks.',
    cover_url: null,
    read_time_minutes: null,
    published_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    scheduled_at: null,
    created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    author: {
      id: 'author-priya',
      name: 'Priya Kapoor',
      avatar_url: '/images/myra-smith-avatar.png',
      headline: 'Product Designer, Swiggy',
      current_role: 'Product Designer',
      current_company: 'Swiggy',
    },
    tags: [{ tag: 'SQL', skill_key: 'sql' }],
    media: [],
    poll: null,
    counts: { likes: 100, comments: 30, shares: 10, bookmarks: 2 },
    viewer: { liked: false, bookmarked: false, is_author: false },
  },
  {
    id: 'post-2',
    kind: 'post',
    status: 'published',
    title: null,
    subtitle: null,
    slug: null,
    body: "What are the best PM books you've read that changed your way of thinking completely? #ProductDesign #AI/ML #DesignThinking",
    excerpt: "What are the best PM books you've read that changed your way of thinking completely?",
    cover_url: null,
    read_time_minutes: null,
    published_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    scheduled_at: null,
    created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    author: {
      id: 'author-akash',
      name: 'Akash Roy',
      avatar_url: '/images/akash-rai-avatar.png',
      headline: 'Product Designer, Swiggy',
      current_role: 'Product Designer',
      current_company: 'Swiggy',
    },
    tags: [
      { tag: 'ProductDesign', skill_key: 'product-design' },
      { tag: 'AI/ML', skill_key: 'ai-ml' },
      { tag: 'DesignThinking', skill_key: 'design-thinking' },
    ],
    media: [],
    poll: null,
    counts: { likes: 100, comments: 30, shares: 10, bookmarks: 1 },
    viewer: { liked: false, bookmarked: false, is_author: false },
  },
  {
    id: 'post-3',
    kind: 'article',
    status: 'published',
    title: 'Roadmap to become a Senior PM in 2026',
    subtitle: null,
    slug: 'roadmap-to-become-a-senior-pm-in-2026',
    body: '',
    excerpt: 'Detailed roadmap and step-by-step guidance for rising PMs.',
    cover_url: '/images/feeds-sample-pm.jpg',
    read_time_minutes: 10,
    published_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    scheduled_at: null,
    created_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    author: {
      id: 'author-priya',
      name: 'Priya Kapoor',
      avatar_url: '/images/myra-smith-avatar.png',
      headline: 'Product Designer, Swiggy',
      current_role: 'Product Designer',
      current_company: 'Swiggy',
    },
    tags: [{ tag: 'ProductManagement', skill_key: 'product-management' }],
    media: [],
    poll: null,
    counts: { likes: 100, comments: 30, shares: 10, bookmarks: 6 },
    viewer: { liked: false, bookmarked: false, is_author: false },
  },
  {
    id: 'post-4',
    kind: 'post',
    status: 'published',
    title: null,
    subtitle: null,
    slug: null,
    body: 'Just received an offer from RazorPay. This is such an amazing opportunity I am thrilled.',
    excerpt: 'Just received an offer from RazorPay. This is such an amazing opportunity I am thrilled.',
    cover_url: null,
    read_time_minutes: null,
    published_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    scheduled_at: null,
    created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    author: {
      id: 'author-jia',
      name: 'Jia Sharma',
      avatar_url: '/images/myra-smith-avatar.png',
      headline: 'Product Designer, Swiggy',
      current_role: 'Product Designer',
      current_company: 'Swiggy',
    },
    tags: [],
    media: [
      {
        id: 'media-jia-1',
        media_type: 'image',
        url: '/images/feeds-sample-jia.jpg',
        variants: {
          w400: '/images/feeds-sample-jia.jpg',
          w800: '/images/feeds-sample-jia.jpg',
        },
        width: 800,
        height: 500,
        status: 'ready',
      },
    ],
    poll: null,
    counts: { likes: 100, comments: 30, shares: 10, bookmarks: 0 },
    viewer: { liked: false, bookmarked: false, is_author: false },
  },
  {
    id: 'post-5',
    kind: 'post',
    status: 'published',
    title: null,
    subtitle: null,
    slug: null,
    body: 'Product Designer, Swiggy',
    excerpt: 'Product Designer, Swiggy',
    cover_url: null,
    read_time_minutes: null,
    published_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    scheduled_at: null,
    created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    author: {
      id: 'author-aarav',
      name: 'Aarav Rai',
      avatar_url: '/images/arun-kumar-avatar.png',
      headline: 'Product Designer, Swiggy',
      current_role: 'Product Designer',
      current_company: 'Swiggy',
    },
    tags: [],
    media: [],
    poll: null,
    counts: { likes: 100, comments: 30, shares: 10, bookmarks: 0 },
    viewer: { liked: false, bookmarked: false, is_author: false },
  },
];

export const MOCK_ARTICLE_DETAIL: PostView & { body_html: string } = {
  id: 'art-full-1',
  kind: 'article',
  status: 'published',
  title: '5 PM Interview mistakes (and how to avoid them)',
  subtitle: 'Landing a PM role isn’t just about knowing frameworks and buzzwords.',
  slug: '5-pm-interview-mistakes-and-how-to-avoid-them',
  body: '',
  body_html: `
    <p>Landing a Product Manager role isn't just about knowing frameworks and buzzwords. Most candidates fail interviews not because they lack knowledge, but because they communicate it poorly.</p>
    <p>After reviewing hundreds of PM interview experiences and mentoring aspiring product managers, I've noticed the same mistakes appear repeatedly.</p>
    <p>Here are the five most common PM interview mistakes—and how you can avoid them.</p>
    <h2>1. Jumping Straight To The Solution</h2>
    <p>One of the biggest mistakes candidates make is rushing into feature ideas before fully understanding the problem.</p>
    <p>When asked:</p>
    <blockquote>"How would you improve Spotify?"</blockquote>
    <p>Many candidates immediately start suggesting new features. Strong PMs do something different.</p>
    <p>They first ask:</p>
    <ul>
      <li>Who is the user?</li>
      <li>What problem are we solving?</li>
      <li>What business goal are we optimizing for?</li>
      <li>How will success be measured?</li>
    </ul>
    <h2>How To Avoid It</h2>
    <p>Slow down. Spend the first few minutes clarifying assumptions and defining the problem space before proposing solutions.</p>
    <p>Interviewers are evaluating your thinking process, not your creativity alone.</p>
  `,
  excerpt: 'Landing a Product Manager role isn’t just about knowing frameworks...',
  cover_url: '/images/feeds-article-thumbnail.png',
  read_time_minutes: 10,
  published_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  scheduled_at: null,
  created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  updated_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  author: {
    id: 'author-priya',
    name: 'Priya Kapoor',
    avatar_url: '/images/myra-smith-avatar.png',
    headline: 'Product Designer, Swiggy',
    current_role: 'Product Designer',
    current_company: 'Swiggy',
  },
  tags: [{ tag: 'ProductManagement', skill_key: 'product-management' }],
  media: [],
  poll: null,
  counts: { likes: 100, comments: 30, shares: 10, bookmarks: 12 },
  viewer: { liked: true, bookmarked: false, is_author: false },
};

const MOCK_BOOKMARKS_STORAGE_KEY = 'lyftrr_mock_bookmarks';
export const FEED_BOOKMARK_CHANGED_EVENT = 'lyftrr:feed-bookmark-changed';

export function getMockBookmarkedSlugs(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MOCK_BOOKMARKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function isMockArticleBookmarked(slugOrId: string): boolean {
  const canonical =
    slugOrId === 'art-full-1' || slugOrId === 'art-saved-1' || slugOrId === '5-pm-interview-mistakes-1a2b3c'
      ? MOCK_ARTICLE_DETAIL.slug!
      : slugOrId;
  return getMockBookmarkedSlugs().includes(canonical);
}

export function toggleMockArticleBookmark(slugOrId: string): boolean {
  if (typeof window === 'undefined') return false;
  const canonical =
    slugOrId === 'art-full-1' || slugOrId === 'art-saved-1' || slugOrId === '5-pm-interview-mistakes-1a2b3c'
      ? MOCK_ARTICLE_DETAIL.slug!
      : slugOrId;
  const current = getMockBookmarkedSlugs();
  const exists = current.includes(canonical);
  const next = exists ? current.filter((s) => s !== canonical) : [...current, canonical];
  try {
    window.localStorage.setItem(MOCK_BOOKMARKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new Event(FEED_BOOKMARK_CHANGED_EVENT));
  return !exists;
}

export const MOCK_COMMENTS: CommentView[] = [
  {
    id: 'c-1',
    post_id: 'art-full-1',
    parent_id: null,
    body: 'Loved the article. It is quite insightful. Keep these articles coming. Looking forward to the next one!',
    created_at: new Date(Date.now() - 3600 * 1000).toISOString(),
    author: {
      id: 'user-akash',
      name: 'Akash Rai',
      avatar_url: '/images/akash-rai-avatar.png',
      headline: 'Associate PM',
      current_role: 'Associate PM',
      current_company: 'Freshworks',
    },
    like_count: 100,
    reply_count: 0,
    viewer: { liked: false, is_author: false },
    replies: [],
  },
  {
    id: 'c-2',
    post_id: 'art-full-1',
    parent_id: null,
    body: 'Loved the article. It is quite insightful. Keep these articles coming. Looking forward to the next one!',
    created_at: new Date(Date.now() - 3600 * 1000).toISOString(),
    author: {
      id: 'user-madhav',
      name: 'Madhav Rai',
      avatar_url: '/images/arun-kumar-avatar.png',
      headline: 'Software Engineer',
      current_role: 'Software Engineer',
      current_company: 'Swiggy',
    },
    like_count: 100,
    reply_count: 0,
    viewer: { liked: false, is_author: false },
    replies: [],
  },
  {
    id: 'c-3',
    post_id: 'art-full-1',
    parent_id: null,
    body: 'Loved the article. It is quite insightful. Keep these articles coming. Looking forward to the next one!',
    created_at: new Date(Date.now() - 3600 * 1000).toISOString(),
    author: {
      id: 'user-akash',
      name: 'Akash Rai',
      avatar_url: '/images/akash-rai-avatar.png',
      headline: 'Associate PM',
      current_role: 'Associate PM',
      current_company: 'Freshworks',
    },
    like_count: 100,
    reply_count: 0,
    viewer: { liked: false, is_author: false },
    replies: [],
  },
];

export const MOCK_PUBLIC_ARTICLE: PublicArticleView = {
  id: 'art-full-1',
  slug: '5-pm-interview-mistakes-and-how-to-avoid-them',
  title: '5 PM Interview mistakes (and how to avoid them)',
  subtitle: 'Landing a PM role isn’t just about knowing frameworks and buzzwords.',
  excerpt: 'Landing a Product Manager role isn’t just about knowing frameworks and buzzwords. Most candidates fail interviews...',
  cover_url: '/images/feeds-article-thumbnail.png',
  body_html: MOCK_ARTICLE_DETAIL.body_html,
  read_time_minutes: 10,
  published_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  updated_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
  author: {
    id: 'author-priya',
    name: 'Priya Kapoor',
    avatar_url: '/images/myra-smith-avatar.png',
    headline: 'Product Designer, Swiggy',
  },
  tags: [{ tag: 'ProductManagement', skill_key: 'product-management' }],
  counts: { likes: 100, comments: 30, shares: 10 },
  canonical_url: 'https://lyftrr.com/a/5-pm-interview-mistakes-and-how-to-avoid-them',
  og: {
    type: 'article',
    site_name: 'Lyftrr',
    title: '5 PM Interview mistakes (and how to avoid them)',
    description: 'Landing a PM role isn’t just about knowing frameworks and buzzwords.',
    image: '/images/feeds-article-thumbnail.png',
    url: 'https://lyftrr.com/a/5-pm-interview-mistakes-and-how-to-avoid-them',
    published_time: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    author: 'Priya Kapoor',
  },
};
