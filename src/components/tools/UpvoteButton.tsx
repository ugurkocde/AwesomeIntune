"use client";

import { memo, useState } from "react";
import { formatVoteCount } from "~/hooks/useVoting";

interface UpvoteButtonProps {
  toolId: string;
  voteCount: number;
  hasVoted: boolean;
  isPending: boolean;
  onVote: (toolId: string) => Promise<boolean>;
  variant?: "compact" | "default";
}

export const UpvoteButton = memo(function UpvoteButton({
  toolId,
  voteCount,
  hasVoted,
  isPending,
  onVote,
  variant = "compact",
}: UpvoteButtonProps) {
  const [failed, setFailed] = useState(false);
  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    if (isPending) return;
    setFailed(false);
    setFailed(!(await onVote(toolId)));
  };

  const isCompact = variant === "compact";

  return (
    <span className="relative inline-flex">
    <button
      onClick={handleClick}
      disabled={isPending}
      className={`
        group/vote inline-flex items-center justify-center gap-1
        rounded-lg font-medium transition-all duration-200
        min-h-[32px] min-w-[32px]
        ${isCompact ? "px-2 py-1.5 text-xs" : "px-3 py-2 text-sm"}
        cursor-pointer hover:scale-105 active:scale-95
        ${isPending ? "animate-pulse" : ""}
      `}
      style={{
        background: hasVoted
          ? "color-mix(in srgb, var(--signal-success) 15%, transparent)"
          : "var(--bg-tertiary)",
        color: hasVoted ? "var(--signal-success)" : "var(--text-secondary)",
        border: hasVoted
          ? "1px solid color-mix(in srgb, var(--signal-success) 30%, transparent)"
          : "1px solid var(--border-subtle)",
      }}
      title={hasVoted ? "Click to remove your vote" : "Upvote this tool"}
      aria-pressed={hasVoted}
      aria-label={
        hasVoted
          ? `Remove your upvote. ${voteCount} votes.`
          : `Upvote this tool. ${voteCount} votes.`
      }
    >
      {/* Upvote Arrow */}
      <svg
        width={isCompact ? "12" : "14"}
        height={isCompact ? "12" : "14"}
        viewBox="0 0 24 24"
        fill={hasVoted ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`
          transition-transform duration-200
          ${!hasVoted && !isPending ? "group-hover/vote:-translate-y-0.5" : ""}
        `}
      >
        <path d="M12 19V5" />
        <path d="M5 12l7-7 7 7" />
      </svg>

      {/* Vote Count - only show when > 0 */}
      {voteCount > 0 && (
        <span className="tabular-nums">
          {formatVoteCount(voteCount)}
        </span>
      )}
    </button>
    {failed && (
      <span role="alert" className="absolute right-0 bottom-full z-10 mb-1 w-max rounded-md bg-[var(--bg-tertiary)] px-2 py-1 text-xs text-[var(--text-primary)] shadow-sm">
        Vote failed. Try again.
      </span>
    )}
    </span>
  );
});
