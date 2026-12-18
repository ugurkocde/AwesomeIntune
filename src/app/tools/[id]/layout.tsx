import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getToolBySlug } from "~/lib/tools.server";

// Rejects unknown tools before the loading boundary streams, so they get a 404.
export default async function ToolLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!getToolBySlug(id)) notFound();
  return children;
}
