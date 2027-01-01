export type ToolCategory =
  | "reporting"
  | "automation"
  | "packaging"
  | "troubleshooting"
  | "security"
  | "configuration"
  | "monitoring"
  | "migration"
  | "other";

export type ToolType =
  | "powershell-module"
  | "powershell-script"
  | "web-app"
  | "desktop-app"
  | "browser-extension"
  | "cli-tool"
  | "api-wrapper"
  | "documentation"
  | "other";

export type WorksWithTag =
  // Platforms
  | "windows"
  | "macos"
  | "ios"
  | "android"
  | "linux"
  // Intune Features
  | "autopilot"
  | "win32-apps"
  | "configuration-profiles"
  | "compliance-policies"
  | "remediation-scripts"
  | "security-baselines"
  | "settings-catalog"
  | "app-protection-policies"
  | "device-filters"
  | "conditional-access"
  // Microsoft Services
  | "graph-api"
  | "defender"
  | "entra-id"
  | "bitlocker"
  | "laps"
  // External Integrations
  | "admx"
  | "azure-automation"
  | "azure-devops"
  | "winget"
  | "homebrew";

export interface Author {
  name: string;
  picture?: string;
  githubUrl?: string;
  linkedinUrl?: string;
  xUrl?: string;
}

export interface SecurityCheckItem {
  passed: boolean;
  reason?: string;
}

export interface SecurityChecks {
  noObfuscatedCode: SecurityCheckItem;
  noRemoteExecution: SecurityCheckItem;
  noCredentialTheft: SecurityCheckItem;
  noDataExfiltration: SecurityCheckItem;
  noMaliciousPatterns: SecurityCheckItem;
  noHardcodedSecrets: SecurityCheckItem;
}

export type SecurityStatus =
  | "passed"
  | "failed"
  | "not_applicable"
  | "scan_error";

export interface SecurityNote {
  check: string;
  pattern: string;
  file?: string;
  githubLink?: string | null;
}

export interface SecurityCheck {
  passed: number;
  total: number;
  filesScanned: number;
  coverage?: {
    filesFound: number;
    treeTruncated: boolean;
    aiStatus: "completed" | "truncated" | "failed" | "skipped";
  };
  lastChecked: string;
  forceApproved: boolean;
  aiSummary?: string | null;
  checks: SecurityChecks;
  /**
   * Honest scan outcome. Optional for backward compatibility with tools scanned
   * before this field existed; derive from filesScanned/passed when absent.
   */
  status?: SecurityStatus;
  /** Informational findings (e.g. common admin techniques) that do not fail a check. */
  notes?: SecurityNote[];
}

export interface RepoStats {
  stars: number;
  forks: number;
  license: string | null;
  lastUpdated: string | null;
  archived: boolean;
}

export interface Tool {
  id: string;
  /** Optional public URL slug when it should differ from the stable internal ID. */
  slug?: string;
  name: string;
  description: string;
  keywords?: string[];
  author: string;
  authorPicture?: string;
  githubUrl?: string;
  linkedinUrl?: string;
  xUrl?: string;
  authors?: Author[];
  repoUrl?: string;
  downloadUrl?: string;
  websiteUrl?: string;
  category: ToolCategory;
  type: ToolType;
  dateAdded: string;
  screenshots?: string[];
  securityCheck?: SecurityCheck;
  repoStats?: RepoStats;
  worksWith?: WorksWithTag[];
}

export interface ToolsData {
  tools: Tool[];
}
