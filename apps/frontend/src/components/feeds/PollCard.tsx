'use client';

import { useState } from 'react';
import { votePoll, type PollData } from '@/lib/feed-api';

export function PollCard({
  postId,
  initialPoll,
}: {
  postId: string;
  initialPoll: PollData;
}) {
  const [poll, setPoll] = useState<PollData>(initialPoll);
  const [voting, setVoting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasVoted = poll.my_vote_option_id !== null;
  const isClosed = poll.closed || (poll.ends_at ? new Date(poll.ends_at) < new Date() : false);
  const showResults = hasVoted || isClosed;

  const handleVote = async (optionId: string) => {
    if (showResults || voting) return;
    setVoting(true);
    setError(null);

    // Optimistic calculation
    const updatedOptions = poll.options.map((opt) =>
      opt.id === optionId ? { ...opt, vote_count: opt.vote_count + 1 } : opt,
    );
    const optimisticPoll: PollData = {
      ...poll,
      total_votes: poll.total_votes + 1,
      my_vote_option_id: optionId,
      options: updatedOptions,
    };
    setPoll(optimisticPoll);

    try {
      const res = await votePoll(postId, optionId);
      setPoll(res.poll);
    } catch (err: unknown) {
      setPoll(initialPoll); // rollback
      const msg = err instanceof Error ? err.message : 'Failed to cast vote';
      setError(msg === 'already_voted' ? 'You have already voted on this poll.' : msg);
    } finally {
      setVoting(false);
    }
  };

  return (
    <div className="mt-4 flex flex-col gap-2 rounded-xl border border-dash-panel-border bg-dash-panel-bg p-4 font-outfit">
      <div className="flex flex-col gap-2">
        {poll.options.map((option) => {
          const isMyVote = poll.my_vote_option_id === option.id;
          const percentage =
            poll.total_votes > 0 ? Math.round((option.vote_count / poll.total_votes) * 100) : 0;

          if (showResults) {
            return (
              <div
                key={option.id}
                className="relative flex h-11 items-center justify-between overflow-hidden rounded-lg border border-dash-panel-border bg-auth-input px-3.5 text-sm"
              >
                {/* Fill bar */}
                <div
                  className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                    isMyVote ? 'brand-gradient-bg opacity-30' : 'bg-elevated opacity-50'
                  }`}
                  style={{ width: `${percentage}%` }}
                />
                <span className="relative z-10 flex items-center gap-2 font-medium text-white truncate pr-2">
                  {option.label}
                  {isMyVote && <span className="brand-gradient-text text-xs">✓ Your vote</span>}
                </span>
                <span className="relative z-10 font-semibold text-text-secondary text-xs shrink-0">
                  {percentage}% ({option.vote_count})
                </span>
              </div>
            );
          }

          return (
            <button
              key={option.id}
              type="button"
              disabled={voting}
              onClick={() => handleVote(option.id)}
              className="flex h-11 w-full items-center justify-between rounded-lg border border-dash-panel-border bg-auth-input px-3.5 text-left text-sm font-medium text-white transition-colors hover:border-accent-cyan hover:bg-auth-input/80 disabled:opacity-50"
            >
              <span className="truncate">{option.label}</span>
              <span className="h-4 w-4 rounded-full border border-text-secondary shrink-0" />
            </button>
          );
        })}
      </div>

      <div className="mt-1 flex items-center justify-between text-xs text-text-secondary">
        <span>{poll.total_votes} {poll.total_votes === 1 ? 'vote' : 'votes'}</span>
        {isClosed ? (
          <span className="text-accent-gold font-medium">Final results</span>
        ) : poll.ends_at ? (
          <span>Ends {new Date(poll.ends_at).toLocaleDateString()}</span>
        ) : (
          <span>Poll open</span>
        )}
      </div>

      {error && <p className="text-xs text-accent-red mt-1">{error}</p>}
    </div>
  );
}
