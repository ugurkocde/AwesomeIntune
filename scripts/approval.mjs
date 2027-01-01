// The approval job and the submission form share their URL rules and vocabulary.
// Node 24 (also used by actions/github-script) can load these TS modules directly.
import { CATEGORIES, TYPES } from "../src/lib/constants.ts";
import { isSubmissionUrl } from "../src/lib/schemas/tool-submission.ts";

const infoFields = {
  name: "name",
  description: "description",
  author: "author",
  "repository url": "repoUrl",
  category: "category",
  type: "type",
};
const authorLinks = {
  github: "githubUrl",
  avatar: "picture",
  linkedin: "linkedinUrl",
  "x/twitter": "xUrl",
};
const optionalLinks = {
  "website url": "websiteUrl",
  "download url": "downloadUrl",
};
const issueForm = {
  "tool name": "name",
  description: "description",
  "author name": "author",
  "author url (optional)": "githubUrl",
  "repository url": "repoUrl",
  "download url (optional)": "downloadUrl",
  "website url (optional)": "websiteUrl",
  category: "category",
  type: "type",
};

// Read only anchored markers. Values can span more than one line.
function splitFields(source, pattern) {
  const markers = [...source.matchAll(pattern)];
  return markers.map((match, i) => [
    match[1].trim().toLowerCase(),
    source.slice(match.index + match[0].length, markers[i + 1]?.index).trim(),
  ]);
}

function readFields(entries, mapping) {
  const result = {};
  const seen = new Set();
  for (const [label, value] of entries) {
    if (!Object.hasOwn(mapping, label)) continue;
    const field = mapping[label];
    if (seen.has(field))
      throw new Error("Duplicate submission field: " + field);
    seen.add(field);
    if (!value || /^(not provided|n\/a|none|-|_no response_)$/i.test(value))
      continue;
    if (field !== "description" && value.includes("\n")) {
      throw new Error("Expected one line for " + field);
    }
    result[field] = value;
  }
  return result;
}

function readBullets(section, mapping) {
  return readFields(splitFields(section, /^- \*\*([^:*\n]+):\*\*/gm), mapping);
}

function parseWebsite(sections) {
  const blocks = new Map();
  for (const [name, content] of sections) {
    if (blocks.has(name)) throw new Error("Duplicate submission section");
    blocks.set(name, content);
  }
  const fields = readBullets(blocks.get("tool information"), infoFields);
  // Undo the website formatter's indentation of continuation lines.
  fields.description = fields.description?.replace(/\n  /g, "\n");
  Object.assign(
    fields,
    readBullets(blocks.get("optional urls") ?? "", optionalLinks),
  );

  if (!blocks.has("authors")) {
    // Older website submissions used a single Author field and Author Links.
    const { picture, ...links } = readBullets(
      blocks.get("author links") ?? "",
      authorLinks,
    );
    return {
      fields: { ...fields, ...links, authorPicture: picture },
      authors: [],
    };
  }
  if (fields.author || blocks.has("author links")) {
    throw new Error("Use one author format per submission");
  }

  const authors = [];
  for (const block of blocks.get("authors").split(/(?=^#### Author \d+:)/m)) {
    const header = /^#### Author (\d+):[ \t]*(.+)$/m.exec(block);
    if (
      !header ||
      Number(header[1]) !== authors.length + 1 ||
      !header[2].trim()
    ) {
      throw new Error("Expected numbered author names");
    }
    const links = readBullets(block, authorLinks);
    validateLinks(links);
    authors.push({ name: header[2].trim(), ...links });
  }
  const { name, picture, ...links } = authors[0];
  return {
    fields: { ...fields, author: name, authorPicture: picture, ...links },
    authors,
  };
}

function validateLinks(record) {
  for (const [field, value] of Object.entries(record)) {
    if (
      !value ||
      (!field.endsWith("Url") &&
        field !== "picture" &&
        field !== "authorPicture")
    )
      continue;
    if (!isSubmissionUrl(value))
      throw new Error("Expected an HTTPS URL for " + field);
    if (
      (field === "picture" || field === "authorPicture") &&
      !["github.com", "avatars.githubusercontent.com"].includes(
        new URL(value).hostname,
      )
    ) {
      throw new Error("Avatar must be hosted on GitHub");
    }
  }
}

export function parseSubmission(body) {
  // Do not search free-form notes for fields. The GitHub issue form and the
  // website use different layouts and must never fill in one another's fields.
  const source = (body ?? "")
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/\n---\n\*Submitted via the Awesome Intune website form\*\s*$/, "")
    .split(/^### Additional Information(?: \(optional\))?[ \t]*$/im, 1)[0];
  const sections = splitFields(source, /^### ([^\n]+)$/gm);
  const { fields, authors } =
    sections[0]?.[0] === "tool information"
      ? parseWebsite(sections)
      : { fields: readFields(sections, issueForm), authors: [] };
  for (const field of [
    "name",
    "description",
    "author",
    "repoUrl",
    "category",
    "type",
  ]) {
    if (!fields[field]) throw new Error("Missing required field: " + field);
  }
  validateLinks(fields);
  fields.category = fields.category.toLowerCase();
  if (!CATEGORIES.some(({ value }) => value === fields.category)) {
    throw new Error("Unknown category");
  }
  // Accept canonical slugs, GitHub's full labels and historical UI labels.
  const type = fields.type.toLowerCase();
  fields.type = TYPES.find(
    ({ value, label }) =>
      value === type ||
      value.replaceAll("-", " ") === type ||
      label.toLowerCase() === type,
  )?.value;
  if (!fields.type) throw new Error("Unknown tool type");
  return { fields, authors };
}

export function toolIdForName(name) {
  const id = name
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (
    /[\r\n\u2028\u2029]/.test(name) ||
    id.length > 250 ||
    !/^[a-z0-9][a-z0-9_-]*$/.test(id) ||
    id === "template"
  ) {
    throw new Error(
      'Invalid tool ID. Provide a different name with /approve -name "Name".',
    );
  }
  return id;
}

// Both approval comments describe the same scan, including incomplete coverage.
export function describeScan(scan) {
  if (scan.status === "scan_error") return "Scan pending";
  if (scan.status === "not_applicable") return "No scannable source";
  const { filesScanned, coverage } = scan;
  const count = scan.passed + "/" + scan.total + " checks passed";
  if (!coverage) return count + " · Coverage unknown";
  const files = filesScanned + " of " + coverage.filesFound + " files";
  const tree = coverage.treeTruncated ? " (incomplete list)" : "";
  return count + " · " + files + tree + " · AI review " + coverage.aiStatus;
}
