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
        <h1 className="font-display mb-3 text-3xl font-semibold">
          {done ? "You are unsubscribed" : "Unsubscribe"}
        </h1>
        {done ? (
          <p role="status" className="text-[var(--text-secondary)]">
            You will no longer receive {SUBSCRIPTION_LABELS[selected]}.
          </p>
        ) : (
          token && (
            <form onSubmit={handleUnsubscribe} className="space-y-5">
              <label className="block text-left text-sm text-[var(--text-secondary)]">
                Stop receiving
                <select
                  className="input mt-2 w-full"
                  value={selected}
                  disabled={loading}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (
                      value === "tools" ||
                      value === "newsletter" ||
                      value === "all"
                    ) {
                      setSelected(value);
                    }
                  }}
                >
                  <option value="tools">New tool alerts</option>
                  <option value="newsletter">Awesome Intune Newsletter</option>
                  <option value="all">All Awesome Intune email</option>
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
          )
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
