import { z } from "zod";

const VALID_CATEGORIES = [
  "reporting",
  "automation",
  "packaging",
  "troubleshooting",
  "security",
  "configuration",
  "monitoring",
  "migration",
  "other",
] as const;

const VALID_TYPES = [
  "powershell-module",
  "powershell-script",
  "web-app",
  "desktop-app",
  "browser-extension",
  "cli-tool",
  "api-wrapper",
  "documentation",
  "other",
] as const;

const profileHosts = {
  githubUrl: ["github.com"],
  linkedinUrl: ["linkedin.com"],
  xUrl: ["x.com", "twitter.com"],
};
type ProfileField = keyof typeof profileHosts;

export function isSubmissionUrl(value: string, field?: ProfileField): boolean {
  if (!/^https:\/\//i.test(value) || /[\s\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password) return false;
    if (!field) return true;
    const host = url.hostname.replace(/^www\./, "");
    if (!profileHosts[field].includes(host)) return false;
    return field === "githubUrl"
      ? /^\/[a-z0-9-]+\/?$/i.test(url.pathname)
      : url.pathname !== "/";
  } catch {
    return false;
  }
}

const httpsUrl = z
  .string()
  .trim()
  .refine((value) => isSubmissionUrl(value), "Please enter a valid HTTPS URL");
function profileUrl(field: ProfileField, label: string) {
  return z
    .string()
    .trim()
    .refine(
      (value) => !value || isSubmissionUrl(value, field),
      `Please enter a valid HTTPS ${label} profile URL`,
    )
    .optional();
}

const singleLine = z
  .string()
  .trim()
  .regex(/^[^\r\n\u2028\u2029]+$/, "Please use a single line");

const authorSchema = z.object({
  name: singleLine
    .min(2, "Author name must be at least 2 characters")
    .max(50, "Author name must be less than 50 characters"),
  githubUrl: profileUrl("githubUrl", "GitHub"),
  linkedinUrl: profileUrl("linkedinUrl", "LinkedIn"),
  xUrl: profileUrl("xUrl", "X/Twitter"),
});

export type SubmissionAuthor = z.infer<typeof authorSchema>;

export const toolSubmissionSchema = z.object({
  // Required fields
  name: singleLine
    .min(2, "Tool name must be at least 2 characters")
    .max(100, "Tool name must be less than 100 characters"),
  description: z
    .string()
    .trim()
    .min(20, "Description must be at least 20 characters")
    .max(500, "Description must be less than 500 characters"),
  authors: z
    .array(authorSchema)
    .min(1, "At least one author is required")
    .max(5, "Maximum 5 authors allowed"),
  repoUrl: httpsUrl,
  category: z.enum(VALID_CATEGORIES),
  type: z.enum(VALID_TYPES),

  // Optional tool links
  downloadUrl: httpsUrl.optional().or(z.literal("")),
  websiteUrl: httpsUrl.optional().or(z.literal("")),

  // Additional info
  additionalInfo: z
    .string()
    .max(1000, "Additional info must be less than 1000 characters")
    .optional()
    .or(z.literal("")),

  // Turnstile token (required)
  turnstileToken: z.string().min(1, "Please complete the CAPTCHA verification"),

  // Terms acceptance
  acceptTerms: z.literal(true, {
    message: "You must accept the submission guidelines",
  }),
});

export type ToolSubmissionData = z.infer<typeof toolSubmissionSchema>;

// Helper to extract GitHub username from URL
export function extractGitHubUsername(url: string): string | null {
  if (!isSubmissionUrl(url, "githubUrl")) return null;
  return new URL(url).pathname.split("/")[1] ?? null;
}

// Derive avatar URL from GitHub profile URL
export function deriveAvatarUrl(githubUrl: string): string | null {
  const username = extractGitHubUsername(githubUrl);
  return username ? `https://github.com/${username}.png` : null;
}
