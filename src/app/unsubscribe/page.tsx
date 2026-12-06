import type { Metadata } from "next";
import { z } from "zod";
import { UNSUBSCRIBE_LISTS } from "~/lib/subscription";
import { UnsubscribeConfirmation } from "./UnsubscribeConfirmation";

export const metadata: Metadata = {
  title: "Unsubscribe | Awesome Intune",
  description: "Unsubscribe from Awesome Intune email notifications.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; list?: string }>;
}) {
  const { token, list } = await searchParams;
  const target = z.enum(UNSUBSCRIBE_LISTS).default("tools").safeParse(list);
  return (
    <UnsubscribeConfirmation
      token={
        z.uuid().safeParse(token).success && target.success ? (token ?? "") : ""
      }
      list={target.data ?? "tools"}
    />
  );
}
