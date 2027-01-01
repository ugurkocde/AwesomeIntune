"use client";

import { getVoterId, readVotes, saveVotes } from "~/lib/vote-storage";
import { useState, useEffect, useCallback, useRef } from "react";

export type RequestVoteCounts = Record<string, number>;

const VOTED_REQUESTS_KEY = "awesomeintune_voted_requests";

// Base poll interval with jitter to prevent thundering herd
const BASE_POLL_INTERVAL = 60000; // 60 seconds base
const POLL_JITTER = 15000; // +/- 15 seconds random jitter

// Get a randomized poll interval to spread out requests
function getJitteredInterval(): number {
  return BASE_POLL_INTERVAL + Math.random() * POLL_JITTER * 2 - POLL_JITTER;
}

export function useRequestVoting() {
  const [voteCounts, setVoteCounts] = useState<RequestVoteCounts>({});
  const [votedRequests, setVotedRequests] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [pendingVotes, setPendingVotes] = useState<Set<string>>(new Set());
  const voterIdRef = useRef<string>("");
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Initialize voter ID and voted requests from localStorage
  useEffect(() => {
    voterIdRef.current = getVoterId();
    setVotedRequests(readVotes(VOTED_REQUESTS_KEY));
  }, []);

  // Fetch vote counts with jittered polling
  useEffect(() => {
    let isMounted = true;

    const fetchVoteCounts = async () => {
      try {
        const response = await fetch("/api/ideas/votes");
        if (response.ok && isMounted) {
          const counts = (await response.json()) as RequestVoteCounts;
          setVoteCounts(counts);
        }
      } catch (error) {
        console.error("Failed to fetch request vote counts:", error);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    // Schedule next poll with jitter
    const scheduleNextPoll = () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(() => {
        void fetchVoteCounts().then(() => {
          if (isMounted && document.visibilityState === "visible") {
            scheduleNextPoll();
          }
        });
      }, getJitteredInterval());
    };

    // Initial fetch
    void fetchVoteCounts().then(() => {
      if (isMounted && document.visibilityState === "visible") {
        scheduleNextPoll();
      }
    });

    const stopPolling = () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void fetchVoteCounts();
        scheduleNextPoll();
      } else {
        stopPolling();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // Check if user has voted for a request
  const hasVoted = useCallback(
    (requestId: string): boolean => {
      return votedRequests.has(requestId);
    },
    [votedRequests]
  );

  // Check if a vote is currently pending
  const isVotePending = useCallback(
    (requestId: string): boolean => {
      return pendingVotes.has(requestId);
    },
    [pendingVotes]
  );

  // Record or remove a vote for a request (toggles)
  const vote = useCallback(
    async (requestId: string, displayedCount: number): Promise<boolean> => {
      // Skip if a request is already in flight
      if (pendingVotes.has(requestId)) {
        return false;
      }

      const voterId = voterIdRef.current;
      if (!voterId) {
        console.error("No voter ID available");
        return false;
      }

      const removing = votedRequests.has(requestId);

      // Mark as pending
      setPendingVotes((prev) => new Set(prev).add(requestId));

      // Optimistically update
      setVotedRequests((prev) => {
        const newSet = new Set(prev);
        if (removing) {
          newSet.delete(requestId);
        } else {
          newSet.add(requestId);
        }
        saveVotes(VOTED_REQUESTS_KEY, newSet);
        return newSet;
      });
      // The ideas feed supplies a count even if polling /votes failed.
      const optimisticCount = Math.max(displayedCount + (removing ? -1 : 1), 0);
      const rollbackCount = () => setVoteCounts((prev) =>
        prev[requestId] === optimisticCount
          ? { ...prev, [requestId]: displayedCount }
          : prev,
      );
      setVoteCounts((prev) => ({
        ...prev,
        [requestId]: optimisticCount,
      }));

      try {
        const response = await fetch("/api/ideas/votes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            removing
              ? { requestId, voterId, action: "remove" }
              : { requestId, voterId }
          ),
        });

        if (!response.ok) {
          throw new Error("Failed to record vote");
        }

        const data = (await response.json()) as { result?: string };
        if (data.result === "already_voted" || data.result === "not_voted") {
          rollbackCount();
        }
        return true;
      } catch (error) {
        console.error("Failed to record vote:", error);

        // Rollback optimistic update on error
        setVotedRequests((prev) => {
          const newSet = new Set(prev);
          if (removing) {
            newSet.add(requestId);
          } else {
            newSet.delete(requestId);
          }
          saveVotes(VOTED_REQUESTS_KEY, newSet);
          return newSet;
        });
        rollbackCount();

        return false;
      } finally {
        // Remove from pending
        setPendingVotes((prev) => {
          const newSet = new Set(prev);
          newSet.delete(requestId);
          return newSet;
        });
      }
    },
    [votedRequests, pendingVotes]
  );

  return {
    voteCounts,
    isLoading,
    hasVoted,
    isVotePending,
    vote,
  };
}

// Helper function to format vote counts
export function formatRequestVoteCount(count: number): string {
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return count.toString();
}
