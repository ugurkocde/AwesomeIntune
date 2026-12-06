export const SUBSCRIPTION_LISTS = ["tools", "newsletter"] as const;
export type SubscriptionList = (typeof SUBSCRIPTION_LISTS)[number];
export const UNSUBSCRIBE_LISTS = [...SUBSCRIPTION_LISTS, "all"] as const;
export type UnsubscribeList = (typeof UNSUBSCRIBE_LISTS)[number];

export const SUBSCRIPTION_LABELS: Record<UnsubscribeList, string> = {
  tools: "new tool alerts",
  newsletter: "the Awesome Intune Newsletter",
  all: "all Awesome Intune email",
};
