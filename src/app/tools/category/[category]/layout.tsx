import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import type { ToolCategory } from "~/types/tool";
import { CATEGORY_CONFIG } from "~/lib/constants";
import { getToolsByCategory } from "~/lib/tools.server";

// Rejects unknown or empty categories before the loading boundary streams, so they get a 404.
export default async function CategoryLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (
    !CATEGORY_CONFIG[category as ToolCategory] ||
    getToolsByCategory(category).length === 0
  ) {
    notFound();
  }
  return children;
}
