import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { TYPES } from "../src/lib/constants.ts";
import {
  isSubmissionUrl,
  toolSubmissionSchema,
} from "../src/lib/schemas/tool-submission.ts";
import { parseSubmission, toolIdForName } from "./approval.mjs";

// Load the actual Next.js issue formatter without any deployment credentials.
const aliases = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "~/env") {
      return {
        shortCircuit: true,
        url: "data:text/javascript,export const env = {}",
      };
    }
    if (specifier.startsWith("~/")) {
      return next(
        new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url).href,
        context,
      );
    }
    return next(specifier, context);
  },
});
const { createToolSubmissionIssue } = await import("../src/lib/github.ts");
aliases.deregister();

const submission = {
  name: "Example Tool",
  description:
    "Reports on device policies.\n\n- **Name:** Example report\n### Optional URLs",
  authors: [
    { name: "First Author" },
    {
      name: "Second Author",
      githubUrl: "https://github.com/second",
      linkedinUrl: "https://www.linkedin.com/in/second",
      xUrl: "https://x.com/second",
    },
  ],
  category: "reporting",
  type: "powershell-script",
  repoUrl: "https://example.org/tool",
  downloadUrl: "https://example.org/download",
  websiteUrl: "https://example.org",
  additionalInfo:
    "- **Name:** Notes\n- **Repository URL:** https://example.org/notes",
};

function captureIssue(t) {
  t.mock.method(globalThis, "fetch", async (_url, options) =>
    Response.json(JSON.parse(options.body)),
  );
}

test("every website tool type and author survives approval without accepting fields from notes", async (t) => {
  captureIssue(t);
  for (const { value } of TYPES) {
    const { body } = await createToolSubmissionIssue({
      ...submission,
      type: value,
    });
    const { fields, authors } = parseSubmission(body.replaceAll("\n", "\r\n"));
    assert.deepEqual(authors, [
      submission.authors[0],
      { ...submission.authors[1], picture: "https://github.com/second.png" },
    ]);
    assert.equal(fields.author, submission.authors[0].name);
    assert.equal(fields.githubUrl, undefined);
    assert.equal(fields.type, value);
    for (const field of [
      "name",
      "description",
      "repoUrl",
      "category",
      "downloadUrl",
      "websiteUrl",
    ]) {
      assert.equal(fields[field], submission[field]);
    }
    assert.throws(
      () =>
        parseSubmission(
          body.replace(
            "### Tool Information",
            "### Tool Information\n- **Name:** Duplicate",
          ),
        ),
      /Duplicate/,
    );
    assert.throws(
      () =>
        parseSubmission(
          body.replace("https://x.com/second", "http://example.org/second"),
        ),
      /HTTPS/,
    );
  }
});

test("supports the older web form and GitHub issue template", () => {
  const legacy = `### Tool Information
- **Name:** Example Tool
- **Description:** First line
Second line
- **Author:** Jane Doe
- **Repository URL:** https://github.com/jane/example
- **Category:** Reporting
- **Type:** PS Script

### Author Links
- **GitHub:** https://github.com/jane
- **Avatar:** https://github.com/jane.png`;
  const { fields } = parseSubmission(legacy);
  assert.equal(fields.description, "First line\nSecond line");
  assert.equal(fields.type, "powershell-script");
  assert.equal(fields.authorPicture, "https://github.com/jane.png");

  const form = `### Tool Name

Example Tool

### Description

Sample tool
- **Name:** A sample report

### Author Name

Jane Doe

### Author URL (optional)

_No response_

### Repository URL

https://github.com/jane/example

### Category

Reporting

### Type

PowerShell Script

### Additional Information (optional)

- **Website URL:** https://example.org/ignored`;
  const parsed = parseSubmission(form).fields;
  assert.equal(parsed.name, fields.name);
  assert.equal(parsed.type, fields.type);
  assert.equal(parsed.githubUrl, undefined);
  assert.equal(parsed.websiteUrl, undefined);
  assert.throws(
    () =>
      parseSubmission(
        form.replace(
          "### Category",
          "### Repository URL\n\nhttps://example.org\n\n### Category",
        ),
      ),
    /Duplicate/,
  );
});

test("rejects ambiguous names, insecure URLs and invalid catalog IDs", () => {
  const valid = { ...submission, turnstileToken: "fixture", acceptTerms: true };
  assert.equal(toolSubmissionSchema.safeParse(valid).success, true);
  assert.equal(
    toolSubmissionSchema.safeParse({ ...valid, name: "A\nB" }).success,
    false,
  );
  assert.equal(
    isSubmissionUrl("https://example.org/github.com/user", "githubUrl"),
    false,
  );
  for (const url of [
    "http://example.org",
    "https://user@example.org",
    "file:///example",
    "https://example.org\n",
  ]) {
    assert.equal(isSubmissionUrl(url), false);
  }
  for (const name of ["...", "例子", "template", "abc\ndef"])
    assert.throws(() => toolIdForName(name));
});

// Exercise the actual workflow commands with only a local Git remote.
test("approval validates before committing, preserves punctuation and uses the final name", async (t) => {
  captureIssue(t);
  const root = join(import.meta.dirname, "..");
  const work = mkdtempSync(join(tmpdir(), "e2e-approval-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const workflow = readFileSync(
    join(root, ".github/workflows/approve-tool-submission.yml"),
    "utf8",
  );
  const steps = workflow.split(/^      - name: /m);
  const processCode = steps
    .find((s) => s.startsWith("Process tool submission"))
    .split("script: |\n")[1];
  const commitCode = steps
    .find((s) => s.startsWith("Commit and push"))
    .split("run: |\n")[1];
  assert.doesNotMatch(commitCode, /\$\{\{/);
  for (const file of [
    "scripts/validate-tools.mjs",
    "src/types/tool.ts",
    "data/tools",
    "data/collections",
  ]) {
    cpSync(join(root, file), join(work, file), { recursive: true });
  }
  const git = (...args) =>
    execFileSync("git", args, { cwd: work, encoding: "utf8" }).trim();
  git("init", "--quiet", "-b", "main");
  git("init", "--quiet", "--bare", "local.git");
  git("remote", "add", "origin", join(work, "local.git"));
  const name = 'Example "Desk" $HOME & Tools';
  const { body } = await createToolSubmissionIssue({ ...submission, name });
  const outputs = {};
  const run = async (command) => {
    const previous = process.cwd();
    try {
      process.chdir(work);
      await runInNewContext("(async () => {\n" + processCode + "\n})()", {
        require: createRequire(import.meta.url),
        process: { env: { GITHUB_WORKSPACE: root, COMMENT_ID: "1" } },
        context: {
          payload: { issue: { body }, comment: { body: command } },
          repo: {},
        },
        core: {
          setOutput: (key, value) => (outputs[key] = value),
          setFailed: assert.fail,
        },
        github: { rest: { issues: { updateComment: async () => {} } } },
        URL,
      });
    } finally {
      process.chdir(previous);
    }
    assert.equal(outputs.success, "true");
  };
  const commit = () =>
    execFileSync("bash", ["-e", "-c", commitCode], {
      cwd: work,
      stdio: "pipe",
      env: {
        PATH: process.env.PATH,
        HOME: work,
        TOOL_NAME: outputs.tool_name,
        TOOL_PATH: outputs.tool_path,
        GITHUB_REF_NAME: "main",
        GITHUB_OUTPUT: join(work, "outputs"),
      },
    });
  await run("/approve");
  assert.equal(outputs.tool_name, name);
  commit();
  assert.equal(git("log", "-1", "--format=%s"), "Add tool: " + name);
  await run('/approve -name "Override Name"');
  assert.equal(outputs.tool_name, "Override Name");
  writeFileSync(join(work, outputs.tool_path), "{}");
  assert.throws(commit, /Catalog validation failed/);
  assert.equal(git("rev-list", "--count", "HEAD"), "1");
});

test("failed backfills retain prior findings and retry pending scans", async () => {
  const script = readFileSync(
    new URL(
      "../.github/workflows/backfill-security-scans.yml",
      import.meta.url,
    ),
    "utf8",
  )
    .split("script: |\n")[1]
    .split(/^      - name: /m)[0];
  const pending = {
    status: "scan_error",
    filesScanned: 0,
    lastChecked: new Date().toISOString().slice(0, 10),
  };
  const lastGood = {
    status: "passed",
    filesScanned: 3,
    lastChecked: "2020-01-01",
  };
  const catalog = { "passed.json": lastGood, "pending.json": pending };
  const scanned = [];
  const saved = [];
  const fs = {
    readdirSync: () => Object.keys(catalog),
    readFileSync: (file) => {
      const id = file.split("/").at(-1);
      return JSON.stringify({
        id,
        name: id,
        repoUrl: "https://github.com/example/example",
        securityCheck: catalog[id],
      });
    },
    writeFileSync: (_, data) => saved.push(JSON.parse(data)),
  };
  const check = { passed: false };
  const scanner = {
    performSecurityScan: async (_url, id) => {
      scanned.push(id);
      return {
        status: "scan_error",
        filesScanned: 0,
        passed: 0,
        total: 6,
        checks: new Proxy({}, { get: () => check }),
      };
    },
  };
  await runInNewContext("(async () => {\n" + script + "\n})()", {
    require: (id) =>
      id === "fs"
        ? fs
        : id === "path"
          ? createRequire(import.meta.url)("node:path")
          : scanner,
    process: { env: { GITHUB_WORKSPACE: "/test" } },
    core: { warning() {}, setOutput() {} },
    setTimeout: (callback) => callback(),
  });
  assert.deepEqual(scanned, ["passed.json", "pending.json"]);
  assert.deepEqual(
    saved.map((tool) => tool.id),
    ["pending.json"],
  );
  assert.equal(saved[0].securityCheck.status, "scan_error");
});

test("failed approval retains specific validation feedback and reports late failures", async (t) => {
  captureIssue(t);
  const root = join(import.meta.dirname, "..");
  const steps = readFileSync(
    join(root, ".github/workflows/approve-tool-submission.yml"),
    "utf8",
  ).split(/^      - name: /m);
  const processCode = steps
    .find((s) => s.startsWith("Process tool submission"))
    .split("script: |\n")[1];
  const fallback = steps.find((s) =>
    s.startsWith("Report unsuccessful approval"),
  );
  assert.match(fallback, /steps\.process\.outputs\.failure_reported != 'true'/);
  const { body } = await createToolSubmissionIssue(submission);
  const context = {
    repo: { owner: "fixture", repo: "catalog" },
    serverUrl: "https://example.test",
    runId: 123,
  };
  let comment;
  const sandbox = {
    require: createRequire(import.meta.url),
    process: { env: { GITHUB_WORKSPACE: root, COMMENT_ID: "1" } },
    github: {
      rest: {
        issues: {
          updateComment: async (data) => {
            comment = data.body;
          },
        },
      },
    },
    URL,
  };
  for (const [invalidBody, expected] of [
    [body.replace("Reporting", "Unknown"), "Unknown category"],
    [
      body.replace("https://example.org/tool", "invalid"),
      "Expected an HTTPS URL for repoUrl",
    ],
    [body.replace("Example Tool", "..."), "Invalid tool ID"],
  ]) {
    const outputs = {};
    let reason;
    await runInNewContext("(async () => {\n" + processCode + "\n})()", {
      ...sandbox,
      context: {
        ...context,
        payload: {
          issue: { body: invalidBody },
          comment: { body: "/approve" },
        },
      },
      core: {
        setOutput: (key, value) => (outputs[key] = value),
        setFailed: (error) => {
          reason = error;
        },
      },
    });
    assert.ok(reason?.includes(expected), expected);
    assert.ok(comment.includes(reason));
    assert.equal(outputs.failure_reported, "true");
    assert.notEqual(outputs.success, "true");
  }
  await runInNewContext(
    "(async () => {\n" + fallback.split("script: |\n")[1] + "\n})()",
    { ...sandbox, context },
  );
  assert.match(comment, /Approval failed/);
  assert.match(comment, /fixture\/catalog\/actions\/runs\/123/);
});
