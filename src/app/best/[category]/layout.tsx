import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { BEST_SLUG_TO_CATEGORY, BEST_TYPE_SLUGS } from "~/lib/best-categories";

const TYPE_SLUGS: readonly string[] = BEST_TYPE_SLUGS;

// Rejects unknown pages before the loading boundary streams, so they get a 404.
export default async function BestCategoryLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!BEST_SLUG_TO_CATEGORY[category] && !TYPE_SLUGS.includes(category)) {
    notFound();
  }
  return children;
}
