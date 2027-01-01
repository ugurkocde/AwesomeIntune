"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { CATEGORIES, TYPES } from "~/lib/constants";
import { CollapsibleSection } from "./CollapsibleSection";
import { trackFormSubmission } from "~/lib/plausible";
import { useTheme } from "~/hooks/useTheme";
import { isSubmissionUrl } from "~/lib/schemas/tool-submission";

const profileFields = [
  { field: "githubUrl", label: "GitHub" },
  { field: "linkedinUrl", label: "LinkedIn" },
  { field: "xUrl", label: "X/Twitter" },
] as const;

function profileError(
  value: string,
  { field, label }: (typeof profileFields)[number],
) {
  const url = value.trim();
  return url && !isSubmissionUrl(url, field)
    ? `Enter a valid HTTPS ${label} profile URL.`
    : undefined;
}

// Extract owner/repo from a github.com repository URL
function parseGitHubRepo(url: string): { owner: string; repo: string } | null {
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname !== "github.com" &&
      parsed.hostname !== "www.github.com"
    ) {
      return null;
    }
    const parts = parsed.pathname.split("/").filter(Boolean);
    const owner = parts[0];
    const repo = parts[1]?.replace(/\.git$/, "");
    if (!owner || !repo) return null;
    return { owner, repo };
  } catch {
    return null;
  }
}

// Turn a repo slug like "intune-backup-tool" into "intune backup tool"
function prettifyRepoName(repo: string): string {
  return repo.replace(/[-_]+/g, " ").trim();
}

interface GitHubRepoInfo {
  name?: string;
  description?: string | null;
  owner?: { login?: string } | null;
}

function createInitialFormData(): FormData {
  return {
    name: "",
    description: "",
    authors: [{ name: "", githubUrl: "", linkedinUrl: "", xUrl: "" }],
    repoUrl: "",
    category: "",
    type: "",
    downloadUrl: "",
    websiteUrl: "",
    additionalInfo: "",
    acceptTerms: false,
  };
}

// Themed chevron for native selects. Uses currentColor so it follows the
// active light/dark theme instead of a hardcoded stroke value.
function SelectChevron() {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2"
      style={{ color: "var(--text-tertiary)" }}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

type FormState = "idle" | "loading" | "success" | "error";

interface FormAuthor {
  name: string;
  githubUrl: string;
  linkedinUrl: string;
  xUrl: string;
}

interface FormData {
  name: string;
  description: string;
  authors: FormAuthor[];
  repoUrl: string;
  category: string;
  type: string;
  downloadUrl: string;
  websiteUrl: string;
  additionalInfo: string;
  acceptTerms: boolean;
}

type FormErrors = Record<string, string | undefined>;

interface SubmitResponse {
  success?: boolean;
  message?: string;
  error?: string;
  issueUrl?: string;
  issueNumber?: number;
  details?: Record<string, string[]>;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.5,
      ease: [0.22, 1, 0.36, 1] as const,
    },
  },
};

export function ToolSubmitForm() {
  const { theme } = useTheme();
  const [state, setState] = useState<FormState>("idle");
  const [message, setMessage] = useState("");
  const [issueUrl, setIssueUrl] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const challenge = useRef<TurnstileInstance>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [githubPrefilled, setGithubPrefilled] = useState(false);
  const lastFetchedRepoRef = useRef("");

  const [formData, setFormData] = useState<FormData>(createInitialFormData);

  useEffect(() => setTurnstileToken(""), [theme]);

  // Keep a live snapshot so the async GitHub prefill never overwrites
  // values typed while the fetch was in flight
  const formDataRef = useRef(formData);
  formDataRef.current = formData;

  const updateField = (
    field: keyof FormData,
    value: string | boolean | FormAuthor[],
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear error when field is updated
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (field === "repoUrl") {
      setGithubPrefilled(false);
    }
  };

  // Validate URL format on blur, mirroring the server-side Zod rules:
  // repoUrl must be a valid URL, downloadUrl/websiteUrl may be empty
  const validateUrlField = (
    field: "repoUrl" | "downloadUrl" | "websiteUrl",
    value: string,
  ) => {
    const trimmed = value.trim();
    if (!trimmed) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
      return false;
    }
    if (!isSubmissionUrl(trimmed)) {
      setErrors((prev) => ({
        ...prev,
        [field]: "Enter a valid HTTPS URL.",
      }));
      return false;
    }
    setErrors((prev) => ({ ...prev, [field]: undefined }));
    return true;
  };

  // Fetch repo metadata from the public GitHub API and prefill fields the
  // user has not typed into yet. Fails silently
  const prefillFromGitHub = async (repoUrl: string) => {
    const repoInfo = parseGitHubRepo(repoUrl.trim());
    if (!repoInfo) return;

    const repoKey = `${repoInfo.owner}/${repoInfo.repo}`.toLowerCase();
    if (lastFetchedRepoRef.current === repoKey) return;
    lastFetchedRepoRef.current = repoKey;

    try {
      const response = await fetch(
        `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}`,
      );
      if (!response.ok) return;

      const repo = (await response.json()) as GitHubRepoInfo;
      const prefillName = repo.name ? prettifyRepoName(repo.name) : "";
      const prefillDescription = repo.description?.trim().slice(0, 500) ?? "";
      const prefillAuthor = repo.owner?.login ?? "";

      // Only fill fields that are still empty so user input is never overwritten
      const current = formDataRef.current;
      const next = { ...current };
      let didPrefill = false;

      if (!current.name.trim() && prefillName) {
        next.name = prefillName;
        didPrefill = true;
      }
      if (!current.description.trim() && prefillDescription) {
        next.description = prefillDescription;
        didPrefill = true;
      }
      const firstAuthor = current.authors[0];
      if (firstAuthor && !firstAuthor.name.trim() && prefillAuthor) {
        next.authors = current.authors.map((author, i) =>
          i === 0
            ? {
                ...author,
                name: prefillAuthor,
                githubUrl:
                  author.githubUrl.trim() === ""
                    ? `https://github.com/${prefillAuthor}`
                    : author.githubUrl,
              }
            : author,
        );
        didPrefill = true;
      }

      if (didPrefill) {
        setFormData(next);
        setGithubPrefilled(true);
      }
    } catch {
      // Network or parsing failure: show nothing, the user fills the form manually
    }
  };

  const handleRepoUrlBlur = () => {
    const value = formData.repoUrl;
    if (validateUrlField("repoUrl", value)) {
      void prefillFromGitHub(value);
    }
  };

  const updateAuthor = (
    index: number,
    field: keyof FormAuthor,
    value: string,
  ) => {
    setFormData((prev) => {
      const newAuthors = prev.authors.map((author, i) =>
        i === index ? { ...author, [field]: value } : author,
      );
      return { ...prev, authors: newAuthors };
    });
    // Clear author error when updated
    if (errors[`author_${index}_${field}`]) {
      setErrors((prev) => ({
        ...prev,
        [`author_${index}_${field}`]: undefined,
      }));
    }
  };

  const addAuthor = () => {
    if (formData.authors.length < 5) {
      setFormData((prev) => ({
        ...prev,
        authors: [
          ...prev.authors,
          { name: "", githubUrl: "", linkedinUrl: "", xUrl: "" },
        ],
      }));
    }
  };

  const removeAuthor = (index: number) => {
    if (formData.authors.length > 1) {
      // Removing an author changes the indices used by subsequent fields.
      setErrors((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([key]) => !key.startsWith("author_")),
        ),
      );
      setFormData((prev) => ({
        ...prev,
        authors: prev.authors.filter((_, i) => i !== index),
      }));
    }
  };

  // Real-time form validity check for submit button state
  const isFormValid =
    formData.name.trim().length >= 2 &&
    formData.description.trim().length >= 20 &&
    formData.authors.length > 0 &&
    formData.authors.every((author) => author.name.trim().length >= 2) &&
    formData.repoUrl.length > 0 &&
    formData.category !== "" &&
    formData.type !== "" &&
    formData.acceptTerms &&
    turnstileToken !== "";

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    if (!formData.name || formData.name.trim().length < 2) {
      newErrors.name = "Tool name must be at least 2 characters";
    }
    if (!formData.description || formData.description.trim().length < 20) {
      newErrors.description = "Description must be at least 20 characters";
    }
    if (formData.authors.length === 0) {
      newErrors.authors = "At least one author is required";
    } else {
      formData.authors.forEach((author, index) => {
        if (!author.name || author.name.trim().length < 2) {
          newErrors[`author_${index}_name`] =
            "Author name must be at least 2 characters";
        }
        for (const profile of profileFields) {
          const error = profileError(author[profile.field], profile);
          if (error) newErrors[`author_${index}_${profile.field}`] = error;
        }
      });
    }
    if (!formData.repoUrl) {
      newErrors.repoUrl = "Tool URL is required";
    } else if (!isSubmissionUrl(formData.repoUrl.trim())) {
      newErrors.repoUrl = "Enter a valid HTTPS URL.";
    }
    if (
      formData.downloadUrl.trim() &&
      !isSubmissionUrl(formData.downloadUrl.trim())
    ) {
      newErrors.downloadUrl = "Enter a valid HTTPS URL.";
    }
    if (
      formData.websiteUrl.trim() &&
      !isSubmissionUrl(formData.websiteUrl.trim())
    ) {
      newErrors.websiteUrl = "Enter a valid HTTPS URL.";
    }
    if (!formData.category) {
      newErrors.category = "Please select a category";
    }
    if (!formData.type) {
      newErrors.type = "Please select a type";
    }
    if (!formData.acceptTerms) {
      newErrors.acceptTerms = "You must accept the submission guidelines";
    }
    if (!turnstileToken) {
      newErrors.turnstile = "Please complete the CAPTCHA verification";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (state === "loading" || !validateForm()) {
      return;
    }

    setState("loading");

    try {
      const response = await fetch("/api/submit-tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          turnstileToken,
        }),
      });

      const data = (await response.json()) as SubmitResponse;

      if (response.ok && data.success) {
        setState("success");
        setMessage(data.message ?? "Tool submitted successfully!");
        setIssueUrl(data.issueUrl ?? "");
        trackFormSubmission("tool-submission");
      } else {
        setState("error");
        if (data.details) {
          // Handle validation errors from server
          const serverErrors: FormErrors = {};
          Object.entries(data.details).forEach(([key, messages]) => {
            serverErrors[key] = messages[0];
          });
          setErrors(serverErrors);
        }
        setMessage(data.error ?? "Something went wrong. Please try again.");
      }
    } catch {
      setState("error");
      setMessage("Failed to submit. Please try again.");
    } finally {
      // Turnstile tokens are single-use, including when a later operation fails.
      setTurnstileToken("");
      challenge.current?.reset();
    }
  };

  const handleReset = () => {
    setFormData(createInitialFormData());
    setErrors({});
    setMessage("");
    setIssueUrl("");
    setTurnstileToken("");
    setGithubPrefilled(false);
    lastFetchedRepoRef.current = "";
    setState("idle");
  };

  if (state === "success") {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="rounded-2xl p-8 text-center md:p-12"
        style={{
          background: "var(--bg-secondary)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
          className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full"
          style={{
            background: "rgba(0, 255, 136, 0.15)",
            border: "1px solid rgba(0, 255, 136, 0.3)",
          }}
        >
          <svg
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--signal-success)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </motion.div>

        <h2
          className="font-display text-2xl font-bold"
          style={{ color: "var(--text-primary)" }}
        >
          Submission Received!
        </h2>
        <p
          className="mx-auto mt-3 max-w-md"
          style={{ color: "var(--text-secondary)" }}
        >
          Your submission has been received! A GitHub issue has been created for
          our maintainers to review.
        </p>
        <p
          className="mx-auto mt-2 max-w-md text-sm"
          style={{ color: "var(--text-tertiary)" }}
        >
          Submissions are typically reviewed within a few days.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {issueUrl && (
            <motion.a
              href={issueUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary inline-flex px-6 py-3"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
              </svg>
              View GitHub Issue
            </motion.a>
          )}
          <motion.button
            type="button"
            onClick={handleReset}
            className={`btn ${issueUrl ? "btn-secondary" : "btn-primary"} inline-flex px-6 py-3`}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            Submit another tool
          </motion.button>
          <Link
            href="/#tools"
            className="btn btn-secondary inline-flex px-6 py-3"
          >
            Browse tools
          </Link>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.form
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      onSubmit={handleSubmit}
      className="rounded-2xl p-6 md:p-8"
      style={{
        background: "var(--bg-secondary)",
        border: "1px solid var(--border-subtle)",
      }}
    >
      {/* Tool Information Section */}
      <motion.div variants={itemVariants} className="space-y-5">
        <h3
          className="font-display text-lg font-bold"
          style={{ color: "var(--text-primary)" }}
        >
          Tool Information
        </h3>

        {/* Tool Name */}
        <div>
          <label
            htmlFor="name"
            className="mb-2 block text-sm font-medium"
            style={{ color: "var(--text-primary)" }}
          >
            Tool Name <span style={{ color: "var(--signal-error)" }}>*</span>
          </label>
          <input
            id="name"
            type="text"
            value={formData.name}
            onChange={(e) => updateField("name", e.target.value)}
            placeholder="e.g., IntuneBackupAndRestore"
            className="input"
            disabled={state === "loading"}
          />
          {errors.name ? (
            <p
              className="mt-1 text-xs"
              style={{ color: "var(--signal-error)" }}
            >
              {errors.name}
            </p>
          ) : (
            <p
              className="mt-1 text-xs"
              style={{ color: "var(--text-tertiary)" }}
            >
              Minimum 2 characters
            </p>
          )}
        </div>

        {/* Description */}
        <div>
          <label
            htmlFor="description"
            className="mb-2 block text-sm font-medium"
            style={{ color: "var(--text-primary)" }}
          >
            Description <span style={{ color: "var(--signal-error)" }}>*</span>
          </label>
          <textarea
            id="description"
            value={formData.description}
            onChange={(e) => updateField("description", e.target.value)}
            placeholder="Describe what your tool does and how it helps Intune administrators..."
            rows={3}
            className="input resize-none"
            disabled={state === "loading"}
          />
          <div className="mt-1 flex justify-between">
            {errors.description ? (
              <p className="text-xs" style={{ color: "var(--signal-error)" }}>
                {errors.description}
              </p>
            ) : (
              <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                Minimum 20 characters
              </p>
            )}
            <span
              className="text-xs"
              style={{
                color:
                  formData.description.length > 500
                    ? "var(--signal-error)"
                    : formData.description.trim().length < 20
                      ? "var(--text-tertiary)"
                      : "var(--signal-success)",
              }}
            >
              {formData.description.length}/500
            </span>
          </div>
        </div>

        {/* Authors */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label
              className="block text-sm font-medium"
              style={{ color: "var(--text-primary)" }}
            >
              Authors <span style={{ color: "var(--signal-error)" }}>*</span>
            </label>
            {formData.authors.length < 5 && (
              <button
                type="button"
                onClick={addAuthor}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--accent-primary)" }}
                disabled={state === "loading"}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Add Author
              </button>
            )}
          </div>
          {errors.authors && (
            <p
              className="mb-2 text-xs"
              style={{ color: "var(--signal-error)" }}
            >
              {errors.authors}
            </p>
          )}
          <div className="space-y-4">
            {formData.authors.map((author, index) => (
              <div
                key={index}
                className="rounded-lg p-4"
                style={{
                  background: "var(--bg-primary)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span
                    className="text-sm font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Author {index + 1}
                  </span>
                  {formData.authors.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove author ${index + 1}`}
                      onClick={() => removeAuthor(index)}
                      className="flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors hover:bg-[var(--surface-hover)]"
                      style={{ color: "var(--signal-error)" }}
                      disabled={state === "loading"}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                      Remove
                    </button>
                  )}
                </div>
                <div className="space-y-3">
                  {/* Author Name */}
                  <div>
                    <input
                      type="text"
                      aria-label={`Author ${index + 1} name`}
                      maxLength={50}
                      value={author.name}
                      onChange={(e) =>
                        updateAuthor(index, "name", e.target.value)
                      }
                      placeholder="Author name"
                      className="input"
                      disabled={state === "loading"}
                    />
                    {errors[`author_${index}_name`] && (
                      <p
                        className="mt-1 text-xs"
                        style={{ color: "var(--signal-error)" }}
                      >
                        {errors[`author_${index}_name`]}
                      </p>
                    )}
                  </div>
                  {/* Author Social Links */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    {profileFields.map((profile) => {
                      const { field, label } = profile;
                      const key = `author_${index}_${field}`;
                      return (
                        <div key={field}>
                          <input
                            type="url"
                            aria-label={`Author ${index + 1} ${label} URL (optional)`}
                            aria-invalid={Boolean(errors[key])}
                            aria-describedby={errors[key] ? key : undefined}
                            value={author[field]}
                            onChange={(event) =>
                              updateAuthor(index, field, event.target.value)
                            }
                            onBlur={(event) => {
                              const error = profileError(
                                event.target.value,
                                profile,
                              );
                              setErrors((prev) => ({ ...prev, [key]: error }));
                            }}
                            placeholder={`${label} URL (optional)`}
                            className="input text-sm"
                            disabled={state === "loading"}
                          />
                          {errors[key] && (
                            <p
                              id={key}
                              className="mt-1 text-xs text-[var(--signal-error)]"
                            >
                              {errors[key]}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs" style={{ color: "var(--text-tertiary)" }}>
            Add up to 5 authors. Use HTTPS profile links. GitHub profiles supply
            author pictures.
          </p>
        </div>

        {/* Tool URL */}
        <div>
          <label
            htmlFor="repoUrl"
            className="mb-2 block text-sm font-medium"
            style={{ color: "var(--text-primary)" }}
          >
            Tool URL <span style={{ color: "var(--signal-error)" }}>*</span>
            <span
              className="ml-2 font-normal"
              style={{ color: "var(--text-tertiary)" }}
            >
              (HTTPS required, GitHub recommended)
            </span>
          </label>
          <div className="relative">
            <div
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
              style={{ color: "var(--text-tertiary)" }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
            </div>
            <input
              id="repoUrl"
              type="url"
              value={formData.repoUrl}
              onChange={(e) => updateField("repoUrl", e.target.value)}
              onBlur={handleRepoUrlBlur}
              placeholder="https://github.com/username/repo"
              className="input pl-10"
              disabled={state === "loading"}
            />
          </div>
          {errors.repoUrl ? (
            <p
              className="mt-1 text-xs"
              style={{ color: "var(--signal-error)" }}
            >
              {errors.repoUrl}
            </p>
          ) : githubPrefilled ? (
            <p
              className="mt-1 text-xs"
              style={{ color: "var(--signal-success)" }}
            >
              Fetched details from GitHub
            </p>
          ) : null}
        </div>
      </motion.div>

      {/* Classification Section */}
      <motion.div variants={itemVariants} className="mt-8 space-y-5">
        <h3
          className="font-display text-lg font-bold"
          style={{ color: "var(--text-primary)" }}
        >
          Classification
        </h3>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Category */}
          <div>
            <label
              htmlFor="category"
              className="mb-2 block text-sm font-medium"
              style={{ color: "var(--text-primary)" }}
            >
              Category <span style={{ color: "var(--signal-error)" }}>*</span>
            </label>
            <div className="relative">
              <select
                id="category"
                value={formData.category}
                onChange={(e) => updateField("category", e.target.value)}
                className="input appearance-none pr-10"
                disabled={state === "loading"}
              >
                <option value="">Select a category</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
              <SelectChevron />
            </div>
            {errors.category && (
              <p
                className="mt-1 text-xs"
                style={{ color: "var(--signal-error)" }}
              >
                {errors.category}
              </p>
            )}
          </div>

          {/* Type */}
          <div>
            <label
              htmlFor="type"
              className="mb-2 block text-sm font-medium"
              style={{ color: "var(--text-primary)" }}
            >
              Type <span style={{ color: "var(--signal-error)" }}>*</span>
            </label>
            <div className="relative">
              <select
                id="type"
                value={formData.type}
                onChange={(e) => updateField("type", e.target.value)}
                className="input appearance-none pr-10"
                disabled={state === "loading"}
              >
                <option value="">Select a type</option>
                {TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              <SelectChevron />
            </div>
            {errors.type && (
              <p
                className="mt-1 text-xs"
                style={{ color: "var(--signal-error)" }}
              >
                {errors.type}
              </p>
            )}
          </div>
        </div>
      </motion.div>

      {/* Optional Fields */}
      <motion.div variants={itemVariants} className="mt-8">
        <CollapsibleSection title="Optional: Additional Links">
          {/* Download URL */}
          <div>
            <label
              htmlFor="downloadUrl"
              className="mb-2 block text-sm"
              style={{ color: "var(--text-secondary)" }}
            >
              Download URL
            </label>
            <input
              id="downloadUrl"
              type="url"
              value={formData.downloadUrl}
              onChange={(e) => updateField("downloadUrl", e.target.value)}
              onBlur={(e) => validateUrlField("downloadUrl", e.target.value)}
              placeholder="https://powershellgallery.com/packages/..."
              className="input"
              disabled={state === "loading"}
            />
            {errors.downloadUrl && (
              <p
                className="mt-1 text-xs"
                style={{ color: "var(--signal-error)" }}
              >
                {errors.downloadUrl}
              </p>
            )}
          </div>

          {/* Website URL */}
          <div>
            <label
              htmlFor="websiteUrl"
              className="mb-2 block text-sm"
              style={{ color: "var(--text-secondary)" }}
            >
              Website / Demo URL
            </label>
            <input
              id="websiteUrl"
              type="url"
              value={formData.websiteUrl}
              onChange={(e) => updateField("websiteUrl", e.target.value)}
              onBlur={(e) => validateUrlField("websiteUrl", e.target.value)}
              placeholder="https://example.com"
              className="input"
              disabled={state === "loading"}
            />
            {errors.websiteUrl && (
              <p
                className="mt-1 text-xs"
                style={{ color: "var(--signal-error)" }}
              >
                {errors.websiteUrl}
              </p>
            )}
          </div>

          {/* Additional Info */}
          <div>
            <label
              htmlFor="additionalInfo"
              className="mb-2 block text-sm"
              style={{ color: "var(--text-secondary)" }}
            >
              Additional Information
            </label>
            <textarea
              id="additionalInfo"
              value={formData.additionalInfo}
              onChange={(e) => updateField("additionalInfo", e.target.value)}
              placeholder="Any additional context or notes about your tool..."
              rows={3}
              className="input resize-none"
              disabled={state === "loading"}
            />
          </div>
        </CollapsibleSection>
      </motion.div>

      {/* Turnstile CAPTCHA */}
      <motion.div variants={itemVariants} className="mt-8">
        {process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? (
          <Turnstile
            ref={challenge}
            key={theme}
            siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
            onSuccess={setTurnstileToken}
            onError={() => setTurnstileToken("")}
            onExpire={() => setTurnstileToken("")}
            options={{
              theme,
            }}
          />
        ) : (
          <p role="status">Verification is unavailable. Please try again later.</p>
        )}
        {errors.turnstile && (
          <p className="mt-2 text-xs" style={{ color: "var(--signal-error)" }}>
            {errors.turnstile}
          </p>
        )}
      </motion.div>

      {/* Terms Checkbox */}
      <motion.div variants={itemVariants} className="mt-6">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={formData.acceptTerms}
            onChange={(e) => updateField("acceptTerms", e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded"
            style={{
              accentColor: "var(--accent-primary)",
            }}
            disabled={state === "loading"}
          />
          <span className="text-sm" style={{ color: "var(--text-secondary)" }}>
            I confirm this tool is Intune-related, publicly accessible, and I
            have permission to submit it.
          </span>
        </label>
        {errors.acceptTerms && (
          <p
            className="mt-1 ml-8 text-xs"
            style={{ color: "var(--signal-error)" }}
          >
            {errors.acceptTerms}
          </p>
        )}
      </motion.div>

      {/* Error Message */}
      <AnimatePresence>
        {state === "error" && message && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="mt-6 rounded-lg p-4"
            style={{
              background: "rgba(255, 68, 68, 0.1)",
              border: "1px solid rgba(255, 68, 68, 0.3)",
            }}
          >
            <p className="text-sm" style={{ color: "var(--signal-error)" }}>
              {message}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Submit Button */}
      <motion.div variants={itemVariants} className="mt-8">
        <motion.button
          type="submit"
          disabled={state === "loading" || !isFormValid}
          className="btn btn-primary w-full py-4 text-base"
          whileHover={{ scale: state === "loading" || !isFormValid ? 1 : 1.02 }}
          whileTap={{ scale: state === "loading" || !isFormValid ? 1 : 0.98 }}
          style={{
            opacity: state === "loading" || !isFormValid ? 0.5 : 1,
            cursor: !isFormValid ? "not-allowed" : undefined,
          }}
        >
          <AnimatePresence mode="wait">
            {state === "loading" ? (
              <motion.div
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-2"
              >
                <motion.svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                >
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </motion.svg>
                <span>Submitting...</span>
              </motion.div>
            ) : (
              <motion.span
                key="submit"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                Submit Tool
              </motion.span>
            )}
          </AnimatePresence>
        </motion.button>
      </motion.div>
    </motion.form>
  );
}
