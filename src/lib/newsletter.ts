export { NEWSLETTER_ORIGIN } from "./newsletter-routing.js";
export const NEWSLETTER_NAME = "Awesome Intune Newsletter";
export const NEWSLETTER_DESCRIPTION =
  "Weekly Microsoft Intune updates, upcoming changes, and deadlines for admins.";

export function issuePath(date: string) {
  return `/issues/${date}`;
}

export function editionAssetPath(path: string) {
  return `/${path}`;
}
