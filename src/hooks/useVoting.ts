"use client";

import { getVoterId, readVotes, saveVotes } from "~/lib/vote-storage";
import { useState, useEffect, useCallback, useRef } from "react";

export type VoteCounts = Record<string, number>;

const VOTED_TOOLS_KEY = "awesomeintune_voted_tools";

// Base poll interval with jitter to prevent thundering herd
const BASE_POLL_INTERVAL = 60000; // 60 seconds base
const POLL_JITTER = 15000; // +/- 15 seconds random jitter

// Get a randomized poll interval to spread out requests
function getJitteredInterval(): number {
  return BASE_POLL_INTERVAL + Math.random() * POLL_JITTER * 2 - POLL_JITTER;
}

export function useVoting() {
  const [voteCounts, setVoteCounts] = useState<VoteCounts>({});
  const [votedTools, setVotedTools] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [pendingVotes, setPendingVotes] = useState<Set<string>>(new Set());
  const voterIdRef = useRef<string>("");
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Initialize voter ID and voted tools from localStorage
  useEffect(() => {
    voterIdRef.current = getVoterId();
    setVotedTools(readVotes(VOTED_TOOLS_KEY));
  }, []);

  // Fetch vote counts with jittered polling
  useEffect(() => {
    let isMounted = true;

    const fetchVoteCounts = async () => {
      try {
        const response = await fetch("/api/votes");
        if (response.ok && isMounted) {
          const counts = (await response.json()) as VoteCounts;
          setVoteCounts(counts);
        }
      } catch (error) {
        console.error("Failed to fetch vote counts:", error);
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

  // Check if user has voted for a tool
  const hasVoted = useCallback((toolId: string): boolean => {
    return votedTools.has(toolId);
  }, [votedTools]);

  // Check if a vote is currently pending
  const isVotePending = useCallback((toolId: string): boolean => {
    // Load the starting count before allowing an optimistic change.
    return isLoading || pendingVotes.has(toolId);
  }, [isLoading, pendingVotes]);

  // Record or remove a vote for a tool (toggles)
  const vote = useCallback(async (toolId: string): Promise<boolean> => {
    // Skip if a request is already in flight
    if (pendingVotes.has(toolId)) {
      return false;
    }

    const voterId = voterIdRef.current;
    if (!voterId) {
      console.error("No voter ID available");
      return false;
    }

    const removing = votedTools.has(toolId);

    // Mark as pending
    setPendingVotes((prev) => new Set(prev).add(toolId));

    // Optimistically update
    setVotedTools((prev) => {
      const newSet = new Set(prev);
      if (removing) {
        newSet.delete(toolId);
      } else {
        newSet.add(toolId);
      }
      saveVotes(VOTED_TOOLS_KEY, newSet);
      return newSet;
    });
    // At zero, a removal has no numerical effect. Reversing it with +1
    // would invent a vote if the browser remembered an expired identity.
    const previousCount = voteCounts[toolId] ?? 0;
    const optimisticCount = Math.max(previousCount + (removing ? -1 : 1), 0);
    const rollbackCount = () => setVoteCounts((prev) =>
      prev[toolId] === optimisticCount
        ? { ...prev, [toolId]: previousCount }
        : prev,
    );
    setVoteCounts((prev) => ({
      ...prev,
      [toolId]: optimisticCount,
    }));

    try {
      const response = await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          removing ? { toolId, voterId, action: "remove" } : { toolId, voterId },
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
      setVotedTools((prev) => {
        const newSet = new Set(prev);
        if (removing) {
          newSet.add(toolId);
        } else {
          newSet.delete(toolId);
        }
        saveVotes(VOTED_TOOLS_KEY, newSet);
        return newSet;
      });
      rollbackCount();

      return false;
    } finally {
      // Remove from pending
      setPendingVotes((prev) => {
        const newSet = new Set(prev);
        newSet.delete(toolId);
        return newSet;
      });
    }
  }, [votedTools, pendingVotes, voteCounts]);

  return {
    voteCounts,
    isLoading,
    hasVoted,
    isVotePending,
    vote,
  };
}

// Helper function to format vote counts (reuse the same format as views)
export function formatVoteCount(count: number): string {
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return count.toString();
}
