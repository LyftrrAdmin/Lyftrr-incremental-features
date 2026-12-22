import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { formatCount, formatRelativeTime, renderBodyWithHashtags } from '@/lib/feed-formatters';
import { HeartIcon, AnalyticsMetricsGrid } from '@/components/feeds/FeedsSidebars';
import { PollCard } from '@/components/feeds/PollCard';
import type { PollData, FeedAnalytics } from '@/lib/feed-api';

describe('Feed Formatters', () => {
  it('formats counts to "k" format properly', () => {
    expect(formatCount(0)).toBe('0');
    expect(formatCount(100)).toBe('100');
    expect(formatCount(1000)).toBe('1k');
    expect(formatCount(1200)).toBe('1.2k');
    expect(formatCount(10500)).toBe('10k');
    expect(formatCount(null)).toBe('0');
  });

  it('formats relative times correctly', () => {
    const now = new Date();
    const twoHoursAgo = new Date(now.getTime() - 2 * 3600 * 1000).toISOString();
    const threeDaysAgo = new Date(now.getTime() - 3 * 86400 * 1000).toISOString();

    expect(formatRelativeTime(twoHoursAgo)).toBe('2 hr');
    expect(formatRelativeTime(threeDaysAgo)).toBe('3 d');
    expect(formatRelativeTime(null)).toBe('');
  });

  it('highlights hashtags in text', () => {
    const text = 'Exploring #ProductManagement and #DesignThinking!';
    const elements = renderBodyWithHashtags(text);
    render(<div>{elements}</div>);

    const pmTag = screen.getByText('#ProductManagement');
    const dtTag = screen.getByText('#DesignThinking');

    expect(pmTag).toBeInTheDocument();
    expect(dtTag).toBeInTheDocument();
    expect(pmTag).toHaveClass('brand-gradient-text');
  });
});

describe('Analytics Metrics Grid', () => {
  it('renders analytics numbers and labels correctly', () => {
    const mockAnalytics: FeedAnalytics = {
      impressions: 1200,
      posts: 24,
      articles: 18,
      comments: 100,
      likes: 180,
      saves: 14,
    };

    render(<AnalyticsMetricsGrid analytics={mockAnalytics} loading={false} />);

    expect(screen.getByText('1.2k')).toBeInTheDocument();
    expect(screen.getByText('Impressions')).toBeInTheDocument();
    expect(screen.getByText('24')).toBeInTheDocument();
    expect(screen.getByText('Posts')).toBeInTheDocument();
    expect(screen.getByText('18')).toBeInTheDocument();
    expect(screen.getByText('Articles')).toBeInTheDocument();
    expect(screen.getByText('180')).toBeInTheDocument();
    expect(screen.getByText('Likes')).toBeInTheDocument();
  });
});

describe('Poll Card Component', () => {
  it('renders poll options and allows voting', async () => {
    const mockPoll: PollData = {
      id: 'poll-1',
      ends_at: null,
      closed: false,
      total_votes: 10,
      my_vote_option_id: null,
      options: [
        { id: 'opt-1', label: 'Option A', vote_count: 6 },
        { id: 'opt-2', label: 'Option B', vote_count: 4 },
      ],
    };

    render(<PollCard postId="post-1" initialPoll={mockPoll} />);

    expect(screen.getByText('Option A')).toBeInTheDocument();
    expect(screen.getByText('Option B')).toBeInTheDocument();
    expect(screen.getByText('10 votes')).toBeInTheDocument();

    const optionBtn = screen.getByRole('button', { name: /Option A/i });
    fireEvent.click(optionBtn);

    // After voting, percentages and results appear
    expect(screen.getByText(/Your vote/i)).toBeInTheDocument();
  });

  it('renders closed poll results directly', () => {
    const closedPoll: PollData = {
      id: 'poll-closed',
      ends_at: null,
      closed: true,
      total_votes: 20,
      my_vote_option_id: 'opt-1',
      options: [
        { id: 'opt-1', label: 'Option 1', vote_count: 15 },
        { id: 'opt-2', label: 'Option 2', vote_count: 5 },
      ],
    };

    render(<PollCard postId="post-closed" initialPoll={closedPoll} />);

    expect(screen.getByText('Final results')).toBeInTheDocument();
    expect(screen.getByText('75% (15)')).toBeInTheDocument();
    expect(screen.getByText('25% (5)')).toBeInTheDocument();
  });
});

describe('Heart Icon toggle', () => {
  it('toggles color based on filled prop', () => {
    const { container: unliked } = render(<HeartIcon filled={false} />);
    expect(unliked.querySelector('path')).toHaveAttribute('fill', '#FF4D6D');

    const { container: liked } = render(<HeartIcon filled={true} />);
    expect(liked.querySelector('path')).toHaveAttribute('fill', '#FF0404');
  });
});
