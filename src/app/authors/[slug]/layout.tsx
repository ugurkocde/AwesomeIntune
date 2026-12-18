import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getAuthorBySlug } from "~/lib/tools.server";

// Rejects unknown authors before the loading boundary streams, so they get a 404.
export default async function AuthorLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!getAuthorBySlug(slug)) notFound();
  return children;
}
