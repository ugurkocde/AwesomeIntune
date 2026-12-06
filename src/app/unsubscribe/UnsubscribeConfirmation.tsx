"use client";

import { useState } from "react";
import { SUBSCRIPTION_LABELS, type UnsubscribeList } from "~/lib/subscription";

export function UnsubscribeConfirmation({
  token,
  list,
}: {
  token: string;
  list: UnsubscribeList;
}) {
  const [selected, setSelected] = useState(list);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(
    token ? "" : "This unsubscribe link is invalid.",
  );

  async function handleUnsubscribe(event: React.FormEvent) {
    event.preventDefault();
    if (!token || loading) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, list: selected }),
      });
      if (!response.ok) throw new Error("Unsubscribe request failed");
      setDone(true);
    } catch {
      setError("Failed to unsubscribe. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="container-main flex min-h-[65vh] items-center justify-center pt-32 pb-16">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-8 text-center">
        <h1
          aria-live="polite"
          className="font-display mb-3 text-3xl font-semibold"
        >
          {done ? "Unsubscribe request processed" : "Unsubscribe"}
        </h1>
        {!done && token && (
          <form onSubmit={handleUnsubscribe} className="space-y-5">
            <label className="block text-left text-sm text-[var(--text-secondary)]">
              Stop receiving
              <select
                className="input mt-2 w-full"
                value={selected}
                disabled={loading}
                onChange={(event) => {
                  setSelected(event.target.value === "all" ? "all" : list);
                }}
              >
                {list !== "all" && (
                  <option value={list}>{SUBSCRIPTION_LABELS[list]}</option>
                )}
                <option value="all">{SUBSCRIPTION_LABELS.all}</option>
              </select>
            </label>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
            >
              {loading ? "Unsubscribing…" : "Unsubscribe"}
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-4 text-[var(--signal-error)]">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
