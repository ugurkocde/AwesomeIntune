import { createHash } from "node:crypto";

/** @param {object} issue */
export function newsletterRevision(issue) {
  return createHash("sha256").update(JSON.stringify(issue)).digest("hex");
}
