import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getNewsletterIssues } from "~/lib/newsletter.server";

// Rejects unknown issues before the loading boundary streams, so they get a 404.
export default async function IssueLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ date: string }>;
}) {
  const { date } = await params;
  if (!getNewsletterIssues().some((issue) => issue.date === date)) notFound();
  return children;
}
