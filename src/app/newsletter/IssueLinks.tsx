import { editionAssetPath, issuePath } from "~/lib/newsletter";
import type { NewsletterIssue } from "~/lib/newsletter.server";

export function IssueLinks({
  issue,
  showIssue = false,
}: {
  issue: NewsletterIssue;
  showIssue?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {showIssue && (
        <a className="btn btn-primary" href={issuePath(issue.date)}>
          Read issue
        </a>
      )}
      <a
        className="btn btn-secondary"
        href={editionAssetPath(issue.pdf)}
        download
      >
        Download PDF
      </a>
    </div>
  );
}
