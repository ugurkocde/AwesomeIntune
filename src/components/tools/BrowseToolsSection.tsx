"use client";

import {
  Fragment,
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import type { Tool } from "~/types/tool";
import { useUrlFilters } from "~/hooks/useUrlFilters";
import { useViewTracking } from "~/hooks/useViewTracking";
import { useVoting } from "~/hooks/useVoting";
import { useAiSearch } from "~/hooks/useAiSearch";
import { shouldUseAiSearch } from "~/lib/aiSearch";
import { filterTools } from "~/lib/tools";
import { CATEGORY_CONFIG, TYPE_CONFIG, WORKS_WITH_CONFIG } from "~/lib/constants";
import { FilterDrawer } from "./FilterSidebar";
import { ViewToggle } from "./ViewToggle";
import { ToolCard } from "./ToolCard";
import { ToolListItem } from "./ToolListItem";
import { HouseCard } from "../HouseCard";
import { LoadMoreButton } from "./LoadMoreButton";
import { SearchBar } from "./SearchBar";
import { SearchProgress } from "./SearchProgress";

const INITIAL_LOAD = 9;
const LOAD_MORE_COUNT = 9;
const SCROLL_STATE_KEY = "tools-list-scroll-state";
// After two rows of three and three rows of two, so the row never splits a
// row of tools.
const HOUSE_CARD_INDEX = 6;

interface ScrollState {
  scrollPosition: number;
  displayCount: number;
}

function saveScrollState(state: ScrollState) {
  try {
    sessionStorage.setItem(SCROLL_STATE_KEY, JSON.stringify(state));
  } catch {
    // Navigation must still work when storage is disabled.
  }
}

function getScrollState(): ScrollState | null {
  try {
    const saved = sessionStorage.getItem(SCROLL_STATE_KEY);
    if (!saved) return null;
    sessionStorage.removeItem(SCROLL_STATE_KEY);
    const state = JSON.parse(saved) as ScrollState;
    if (Number.isFinite(state.scrollPosition) && Number.isInteger(state.displayCount) &&
        state.displayCount >= INITIAL_LOAD) return state;
  } catch {
    // Ignore blocked storage and invalid saved state.
  }
  return null;
}

interface BrowseToolsSectionProps {
  tools: Tool[];
}

export function BrowseToolsSection({ tools }: BrowseToolsSectionProps) {
  const { viewCounts, recordView } = useViewTracking();
  const { voteCounts, hasVoted, isVotePending, vote } = useVoting();

  // URL-synced filter state
  const {
    selectedCategory,
    selectedType,
    selectedWorksWith,
    sortBy,
    viewMode,
    searchQuery,
    setCategory,
    setType,
    toggleWorksWith,
    setSortBy,
    setViewMode,
    setSearchQuery,
    clearAllFilters,
    hasActiveFilters,
    activeFilterCount,
  } = useUrlFilters();

  // The local value is a draft. Results and AI update only after submit.
  const [localSearchQuery, setLocalSearchQuery] = useState(searchQuery);

  // Sync URL search -> local input (initial load, back/forward, hero handoff)
  useEffect(() => {
    setLocalSearchQuery(searchQuery);
  }, [searchQuery]);

  // Mobile filter drawer state
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

  const effectiveSearchQuery = searchQuery;

  // AI runs only for a committed query, never for partial keystrokes.
  const {
    isAiMode: effectiveIsAiMode,
    isAiSearching,
    aiConfidenceScores,
    aiToolIds,
    aiError,
    retryAfterSeconds,
    retryAiSearch,
    clearAiSearch,
  } = useAiSearch(effectiveSearchQuery);

  // Combined clear handler - immediately cancels AI search and clears all
  const handleClearAll = useCallback(() => {
    clearAiSearch();
    setLocalSearchQuery("");
    clearAllFilters();
  }, [clearAiSearch, clearAllFilters]);

  // Clear just search (used when removing search filter pill)
  const handleClearSearch = useCallback(() => {
    clearAiSearch();
    setLocalSearchQuery("");
    setSearchQuery("");
  }, [clearAiSearch, setSearchQuery]);

  const handleSearchSubmit = useCallback(() => {
    const normalizedQuery = localSearchQuery.trim();
    setLocalSearchQuery(normalizedQuery);

    if (normalizedQuery === searchQuery) {
      if (shouldUseAiSearch(normalizedQuery)) retryAiSearch();
      return;
    }

    clearAiSearch();
    setSearchQuery(normalizedQuery);
  }, [
    clearAiSearch,
    localSearchQuery,
    retryAiSearch,
    searchQuery,
    setSearchQuery,
  ]);

  // Load more state - initialize from saved state if available
  const savedScrollState = useRef<ScrollState | null>(null);
  const [displayCount, setDisplayCount] = useState(() => {
    // Only read once during initialization
    if (savedScrollState.current === null && typeof window !== "undefined") {
      savedScrollState.current = getScrollState();
    }
    return savedScrollState.current?.displayCount ?? INITIAL_LOAD;
  });
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [pendingScrollRestore, setPendingScrollRestore] = useState<
    number | null
  >(() => {
    return savedScrollState.current?.scrollPosition ?? null;
  });

  // Callback to save scroll state before navigating to a tool
  const handleBeforeNavigate = useCallback(() => {
    saveScrollState({
      scrollPosition: window.scrollY,
      displayCount,
    });
  }, [displayCount]);

  // Reset display count when filters change (but not on initial load)
  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    setDisplayCount(INITIAL_LOAD);
  }, [selectedCategory, selectedType, selectedWorksWith, sortBy, effectiveSearchQuery]);

  // Keyword-filtered list — always populated, never gated on AI
  const keywordTools = useMemo(() => {
    let filtered = filterTools(tools, {
      query: effectiveSearchQuery,
      category: selectedCategory,
      type: selectedType,
    });

    if (selectedWorksWith.length > 0) {
      filtered = filtered.filter((t) =>
        t.worksWith?.some((tag) => selectedWorksWith.includes(tag)),
      );
    }

    if (sortBy === "popular") {
      filtered = [...filtered].sort((a, b) => {
        const viewsA = viewCounts[a.id] ?? 0;
        const viewsB = viewCounts[b.id] ?? 0;
        return viewsB - viewsA;
      });
    } else if (sortBy === "most-voted") {
      filtered = [...filtered].sort((a, b) => {
        const votesA = voteCounts[a.id] ?? 0;
        const votesB = voteCounts[b.id] ?? 0;
        return votesB - votesA;
      });
    } else if (sortBy === "newest") {
      filtered = [...filtered].sort((a, b) => {
        return (
          new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime()
        );
      });
    } else {
      filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
    }

    return filtered;
  }, [
    tools,
    effectiveSearchQuery,
    selectedCategory,
    selectedType,
    selectedWorksWith,
    sortBy,
    viewCounts,
    voteCounts,
  ]);

  // AI-recommended tools — only populated when AI returned results
  const aiTools = useMemo(() => {
    if (!effectiveIsAiMode || aiToolIds === null || aiToolIds.length === 0) {
      return [];
    }

    let aiFiltered = tools.filter((t) => aiToolIds.includes(t.id));

    if (selectedCategory) {
      aiFiltered = aiFiltered.filter((t) => t.category === selectedCategory);
    }
    if (selectedType) {
      aiFiltered = aiFiltered.filter((t) => t.type === selectedType);
    }
    if (selectedWorksWith.length > 0) {
      aiFiltered = aiFiltered.filter((t) =>
        t.worksWith?.some((tag) => selectedWorksWith.includes(tag)),
      );
    }

    return aiFiltered.sort((a, b) => {
      const confA = aiConfidenceScores[a.id] ?? 0;
      const confB = aiConfidenceScores[b.id] ?? 0;
      if (confA !== confB) return confB - confA;
      const viewsA = viewCounts[a.id] ?? 0;
      const viewsB = viewCounts[b.id] ?? 0;
      return viewsB - viewsA;
    });
  }, [
    tools,
    effectiveIsAiMode,
    aiToolIds,
    aiConfidenceScores,
    selectedCategory,
    selectedType,
    selectedWorksWith,
    viewCounts,
  ]);

  // Keep immediate keyword results stable. AI only adds tools that are not
  // already visible, so completed AI requests never move existing cards.
  const keywordIdSet = useMemo(
    () => new Set(keywordTools.map((tool) => tool.id)),
    [keywordTools],
  );
  const additionalAiTools = useMemo(
    () => aiTools.filter((tool) => !keywordIdSet.has(tool.id)),
    [aiTools, keywordIdSet],
  );
  const additionalAiIdSet = useMemo(
    () => new Set(additionalAiTools.map((tool) => tool.id)),
    [additionalAiTools],
  );
  const unifiedTools = useMemo(
    () => [...keywordTools, ...additionalAiTools],
    [keywordTools, additionalAiTools],
  );

  // Direct matches stay in place. AI-only matches append to the same list.
  const displayedTools = useMemo(() => {
    return unifiedTools.slice(0, displayCount);
  }, [unifiedTools, displayCount]);

  const visibleResultCount = unifiedTools.length;
  const showEmptyState = !isAiSearching && unifiedTools.length === 0;

  // Restore scroll position after content has rendered
  useEffect(() => {
    if (pendingScrollRestore !== null && displayedTools.length > 0) {
      // Use requestAnimationFrame to ensure DOM has updated
      requestAnimationFrame(() => {
        window.scrollTo(0, pendingScrollRestore);
        setPendingScrollRestore(null);
      });
    }
  }, [pendingScrollRestore, displayedTools.length]);

  const hasMore = displayCount < unifiedTools.length;

  // The card for the maintainer's own product sits in the unfiltered
  // directory only. Someone who searches or filters asked for something
  // specific, and gets exactly that.
  const showHouseCard =
    !hasActiveFilters && displayedTools.length > HOUSE_CARD_INDEX;

  // Load more handler
  const loadMore = useCallback(() => {
    if (isLoadingMore || !hasMore) return;

    setIsLoadingMore(true);
    setTimeout(() => {
      setDisplayCount((prev) =>
        Math.min(prev + LOAD_MORE_COUNT, unifiedTools.length),
      );
      setIsLoadingMore(false);
    }, 300);
  }, [isLoadingMore, hasMore, unifiedTools.length]);

  const filterProps = {
    tools,
    selectedCategory,
    selectedType,
    selectedWorksWith,
    sortBy,
    onCategoryChange: setCategory,
    onTypeChange: setType,
    onWorksWithToggle: toggleWorksWith,
    onSortChange: setSortBy,
    onClearAll: handleClearAll,
    hasActiveFilters,
  };

  return (
    <section className="relative pb-16">
      <div className="container-main py-4 sm:py-6">
        <div className="mb-6 rounded-2xl border border-[color:var(--border-subtle)] bg-[var(--bg-secondary)] p-3 shadow-[var(--shadow-sm)] sm:p-4">
          <div className="max-w-2xl">
            <label
              htmlFor="directory-search"
              className="mb-2 block text-xs font-semibold tracking-[0.12em] text-[var(--text-tertiary)] uppercase"
            >
              Search the directory
            </label>
            <SearchBar
              value={localSearchQuery}
              onChange={setLocalSearchQuery}
              onSubmit={handleSearchSubmit}
              onClear={handleClearSearch}
              inputId="directory-search"
              ariaControls="tool-search-results"
              isAiMode={shouldUseAiSearch(localSearchQuery)}
              isAiSearching={
                isAiSearching && localSearchQuery.trim() === searchQuery
              }
              placeholder="Search by tool, task, or problem…"
            />
          </div>
        </div>

        <div className="mb-[18px] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2
              id="tool-results-heading"
              tabIndex={-1}
              className="font-display text-[22px] font-bold text-[var(--text-primary)]"
            >
              {isAiSearching && keywordTools.length === 0
                ? "Searching for matching tools…"
                : hasActiveFilters
                  ? `${visibleResultCount} matching ${visibleResultCount === 1 ? "tool" : "tools"}`
                  : "Newest tools"}
            </h2>
            {effectiveIsAiMode && !isAiSearching && (
              <div className="mt-1.5 flex min-h-5 items-center gap-2 text-xs text-[var(--text-tertiary)]">
                {aiError ? (
                  <>
                    <span>Related search is temporarily unavailable.</span>
                    {retryAfterSeconds ? (
                      <span>Try again in a moment.</span>
                    ) : (
                      <button
                        type="button"
                        onClick={retryAiSearch}
                        className="font-semibold text-[var(--accent-primary)] transition-colors hover:text-[var(--accent-secondary)]"
                      >
                        Try Again
                      </button>
                    )}
                  </>
                ) : additionalAiTools.length > 0 ? (
                  <>
                    <SparkleIcon />
                    {additionalAiTools.length} related{" "}
                    {additionalAiTools.length === 1 ? "match" : "matches"} added
                  </>
                ) : aiToolIds !== null ? (
                  "No additional related tools found."
                ) : null}
              </div>
            )}
            <p aria-live="polite" role="status" className="sr-only">
              {isAiSearching && keywordTools.length === 0
                ? "Searching for matching tools."
                : `${visibleResultCount} ${visibleResultCount === 1 ? "tool" : "tools"} found.${
                    isAiSearching
                      ? " Finding related tools."
                      : additionalAiTools.length > 0
                        ? ` ${additionalAiTools.length} related ${additionalAiTools.length === 1 ? "match" : "matches"} added.`
                        : ""
                  }`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              aria-haspopup="dialog"
              onClick={() => setIsFilterDrawerOpen(true)}
              className="flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors hover:border-[color:var(--border-accent)] hover:text-[var(--accent-primary)]"
              style={{
                background: hasActiveFilters
                  ? "var(--accent-glow)"
                  : "var(--bg-secondary)",
                borderColor: hasActiveFilters
                  ? "var(--border-accent)"
                  : "var(--border-subtle)",
                color: hasActiveFilters
                  ? "var(--accent-primary)"
                  : "var(--text-secondary)",
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              Filters
              {activeFilterCount > 0 && (
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold"
                  style={{
                    background: "var(--accent-solid)",
                    color: "#ffffff",
                  }}
                >
                  {activeFilterCount}
                </span>
              )}
            </button>

            <select
              value={sortBy}
              onChange={(event) =>
                setSortBy(event.currentTarget.value as typeof sortBy)
              }
              aria-label="Sort tools"
              className="cursor-pointer appearance-none rounded-full border border-[color:var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] focus-visible:border-[var(--accent-primary)]"
            >
              <option value="newest">Sort: Newest</option>
              <option value="alphabetical">Sort: A–Z</option>
              <option value="popular">Sort: Popular</option>
              <option value="most-voted">Sort: Most voted</option>
            </select>

            <ViewToggle viewMode={viewMode} onViewModeChange={setViewMode} />
          </div>
        </div>

        <div id="tool-search-results">
          <div>
            {/* Active Filters Pills */}
            <AnimatePresence>
              {hasActiveFilters && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mb-6 flex flex-wrap items-center gap-2"
                >
                  <span
                    className="text-xs font-medium"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    Active filters:
                  </span>
                  {selectedCategory && (
                    <FilterPill
                      label={CATEGORY_CONFIG[selectedCategory].label}
                      color={CATEGORY_CONFIG[selectedCategory].color}
                      onRemove={() => setCategory(null)}
                    />
                  )}
                  {selectedType && (
                    <FilterPill
                      label={TYPE_CONFIG[selectedType].label}
                      onRemove={() => setType(null)}
                    />
                  )}
                  {selectedWorksWith.map((tag) => (
                    <FilterPill
                      key={tag}
                      label={WORKS_WITH_CONFIG[tag].label}
                      color={WORKS_WITH_CONFIG[tag].color}
                      onRemove={() => toggleWorksWith(tag)}
                    />
                  ))}
                  {effectiveSearchQuery && (
                    <FilterPill
                      label={`"${effectiveSearchQuery}"`}
                      onRemove={handleClearSearch}
                    />
                  )}
                  <button
                    onClick={handleClearAll}
                    className="cursor-pointer text-xs font-medium transition-colors hover:text-[var(--accent-primary)]"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    Clear all
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {isAiSearching && (
              <SearchProgress
                key={effectiveSearchQuery}
                query={effectiveSearchQuery}
                toolCount={tools.length}
                directMatchCount={keywordTools.length}
              />
            )}

            {/* One stable grid: direct matches first, then deduplicated related matches. */}
            {showEmptyState ? (
              <EmptyState
                searchQuery={effectiveSearchQuery}
                onClearFilters={handleClearAll}
              />
            ) : unifiedTools.length > 0 ? (
              <>
                {viewMode === "grid" && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {displayedTools.map((tool, index) => (
                      <Fragment key={tool.id}>
                        {showHouseCard && index === HOUSE_CARD_INDEX && (
                          <HouseCard
                            placement="home_grid"
                            className="md:col-span-2 xl:col-span-3"
                          />
                        )}
                        <ToolCard
                          tool={tool}
                          index={index}
                          isRelatedMatch={additionalAiIdSet.has(tool.id)}
                          viewCount={viewCounts[tool.id]}
                          onVisible={recordView}
                          voteCount={voteCounts[tool.id] ?? 0}
                          hasVoted={hasVoted(tool.id)}
                          isVotePending={isVotePending(tool.id)}
                          onVote={vote}
                          onBeforeNavigate={handleBeforeNavigate}
                        />
                      </Fragment>
                    ))}
                  </div>
                )}

                {viewMode === "list" && (
                  <div className="space-y-3">
                    {displayedTools.map((tool, index) => (
                      <Fragment key={tool.id}>
                        {showHouseCard && index === HOUSE_CARD_INDEX && (
                          <HouseCard placement="home_list" />
                        )}
                        <ToolListItem
                          tool={tool}
                          index={index}
                          isRelatedMatch={additionalAiIdSet.has(tool.id)}
                          viewCount={viewCounts[tool.id]}
                          onVisible={recordView}
                          voteCount={voteCounts[tool.id] ?? 0}
                          hasVoted={hasVoted(tool.id)}
                          isVotePending={isVotePending(tool.id)}
                          onVote={vote}
                          onBeforeNavigate={handleBeforeNavigate}
                        />
                      </Fragment>
                    ))}
                  </div>
                )}

                {(hasMore || !isAiSearching) && (
                  <LoadMoreButton
                    onLoadMore={loadMore}
                    isLoading={isLoadingMore}
                    hasMore={hasMore}
                    shownCount={displayedTools.length}
                    totalCount={unifiedTools.length}
                  />
                )}
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      <FilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        {...filterProps}
      />
    </section>
  );
}

function SparkleIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-[var(--accent-primary)]"
      aria-hidden="true"
    >
      <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z" />
    </svg>
  );
}

interface FilterPillProps {
  label: string;
  color?: string;
  onRemove: () => void;
}

function FilterPill({ label, color, onRemove }: FilterPillProps) {
  return (
    <motion.button
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      aria-label={`Remove ${label} filter`}
      onClick={onRemove}
      className="group flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors"
      style={{
        background: color ? `${color}15` : "var(--surface-hover)",
        border: color
          ? `1px solid ${color}30`
          : "1px solid var(--border-medium)",
        color: "var(--text-secondary)",
      }}
    >
      <span className="truncate">{label}</span>
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="shrink-0 opacity-60 transition-opacity group-hover:opacity-100"
        aria-hidden="true"
      >
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </svg>
    </motion.button>
  );
}

interface EmptyStateProps {
  searchQuery: string;
  onClearFilters: () => void;
}

function EmptyState({ searchQuery, onClearFilters }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center justify-center py-20 text-center"
    >
      <div
        className="mb-6 flex h-20 w-20 items-center justify-center rounded-2xl"
        style={{
          background: "var(--bg-tertiary)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <svg
          width="40"
          height="40"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--text-tertiary)"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.35-4.35" />
          <path d="M8 11h6" />
        </svg>
      </div>
      <h3
        className="font-display text-xl font-bold"
        style={{ color: "var(--text-primary)" }}
      >
        No tools found
      </h3>
      <p
        className="mt-2 max-w-md text-sm"
        style={{ color: "var(--text-secondary)" }}
      >
        {searchQuery
          ? `No tools match "${searchQuery}". Try adjusting your search or filters.`
          : "Try adjusting your filters to find what you're looking for."}
      </p>
      <div className="mt-6 flex gap-3">
        <button onClick={onClearFilters} className="btn btn-secondary">
          Clear Filters
        </button>
        <Link href="/submit" className="btn btn-primary">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Submit a Tool
        </Link>
      </div>
    </motion.div>
  );
}
