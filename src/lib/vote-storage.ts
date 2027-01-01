// The server binds votes to its signed cookie. Browser storage only remembers
// the local display state, and may be denied even when reading the property.
const voterIdKey = "awesomeintune_voter_id";
let fallbackId: string | undefined;

export function getVoterId(): string {
  // randomUUID is only available in secure contexts. getRandomValues is
  // available on plain HTTP too, for local network previews.
  if (!fallbackId) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6]! & 15) | 64;
    bytes[8] = (bytes[8]! & 63) | 128;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    fallbackId = [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join("-");
  }
  try {
    const saved = localStorage.getItem(voterIdKey);
    if (saved) return saved;
    localStorage.setItem(voterIdKey, fallbackId);
  } catch {
    // Use the same ID for this document when storage is disabled.
  }
  return fallbackId;
}

export function readVotes(key: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(parsed) && parsed.every((id) => typeof id === "string")) {
      return new Set(parsed);
    }
  } catch {
    // Ignore unavailable storage and malformed records.
  }
  return new Set();
}

export function saveVotes(key: string, votes: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...votes]));
  } catch {
    // React state still tracks the current vote.
  }
}
