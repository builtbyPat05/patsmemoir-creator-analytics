import { hasMetrics } from "./quality";

// Both catalogues expose likes and comments. TikTok shares have no YouTube counterpart.
export function responseRate(views: unknown, likes: unknown, comments: unknown) {
  if (!hasMetrics({views, likes, comments}, ["views", "likes", "comments"]) || !Number(views)) return null;
  return 100 * (Number(likes) + Number(comments)) / Number(views);
}

export function gap(left: number | null, right: number | null) {
  if (left === null || right === null) return "Incomplete metrics";
  const delta = Math.round((left - right) * 100);
  return delta === 0 ? "Even at this precision" :
    (delta > 0 ? "YouTube" : "TikTok") + " leads by " + (Math.abs(delta)/100).toFixed(2) + " percentage points";
}
