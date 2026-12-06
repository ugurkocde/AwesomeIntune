import fs from "node:fs";
import path from "node:path";

export interface NewsletterIssue {
  date: string;
  edition_no: number;
  date_range: string;
  headline: string;
  brand: "Intune Weekly" | "Awesome Intune";
  pdf: string;
  pdf_sha256?: string;
  cover: string;
  pdf_url?: string;
  linkedin_url?: string;
  radar_items: {
    title: string;
    why: string;
    source_label: string;
    url: string;
  }[];
  timeline_items?: {
    date: string;
    precision: string;
    title: string;
    url: string;
    label: string;
    source: string;
  }[];
}

export interface NewsletterSponsor {
  id: string;
  name: string;
  url: string;
}

const directory = path.join(process.cwd(), "data", "newsletter");
let issueCache: NewsletterIssue[] | undefined;
let sponsorCache: NewsletterSponsor[] | undefined;

export function getNewsletterIssues(): NewsletterIssue[] {
  return (issueCache ??= (
    JSON.parse(
      fs.readFileSync(path.join(directory, "editions.json"), "utf8"),
    ) as NewsletterIssue[]
  ).sort((a, b) => b.date.localeCompare(a.date)));
}

export function getNewsletterSponsors(): NewsletterSponsor[] {
  return (sponsorCache ??= JSON.parse(
    fs.readFileSync(path.join(directory, "sponsors.json"), "utf8"),
  ) as NewsletterSponsor[]);
}

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

export function formatIssueDate(date: string) {
  return dateFormatter.format(new Date(date));
}
