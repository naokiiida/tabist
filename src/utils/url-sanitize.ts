// The rule catalogs, split out of url.ts so the timeline loads them in their
// own chunk instead of on its first-paint path; url.ts imports this lazily
export { sanitize } from "@url-sanitize/merged";
