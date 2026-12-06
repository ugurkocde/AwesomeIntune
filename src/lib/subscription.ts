export const SUBSCRIPTION_LISTS = ["tools", "newsletter"] as const;
export type SubscriptionList = (typeof SUBSCRIPTION_LISTS)[number];
export type UnsubscribeList = SubscriptionList | "all";

export const SUBSCRIPTION_LABELS: Record<UnsubscribeList, string> = {
  tools: "new tool alerts",
  newsletter: "the Awesome Intune Newsletter",
  all: "all Awesome Intune email",
};
