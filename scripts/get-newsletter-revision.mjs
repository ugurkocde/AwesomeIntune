import { readFile } from "node:fs/promises";
import { newsletterRevision } from "../src/lib/newsletter-revision.mjs";

const date = process.argv[2];
const index = new URL("../data/newsletter/editions.json", import.meta.url);
const editions = JSON.parse(await readFile(index, "utf8"));
const issue = editions.find((entry) => entry.date === date);

if (issue) {
  console.log(newsletterRevision(issue));
} else {
  console.error(`No newsletter issue found for ${date}`);
  process.exitCode = 1;
}
