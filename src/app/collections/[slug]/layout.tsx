import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getCollectionBySlug } from "~/lib/tools.server";

// Rejects unknown collections before the loading boundary streams, so they get a 404.
export default async function CollectionLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!getCollectionBySlug(slug)) notFound();
  return children;
}
