import { buildFeed } from "../feed.ts";
import { listPublishedPosts } from "../posts/repository.ts";
import { sweepScheduled } from "../posts/scheduling.ts";
import { textResponse } from "./responses.ts";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/** Junk or < 1 falls back to the default and anything above the cap is clamped,
 *  so a hostile query can never fail or dump the table. */
function clampLimit(raw: string | null): number {
  const limit = raw === null || raw.trim() === "" ? NaN : Math.floor(Number(raw));
  if (!Number.isFinite(limit) || limit < 1) return DEFAULT_LIMIT;
  return Math.min(limit, MAX_LIMIT);
}

/** HTTP adapter for GET /feed.xml: RSS 2.0 of published posts, newest updated first. */
export function handleFeed(req: Request): Response {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return textResponse("method not allowed", 405);
  }

  // Publish due schedules first, exactly like the list routes.
  sweepScheduled();
  const url = new URL(req.url);
  const posts = listPublishedPosts(clampLimit(url.searchParams.get("limit")));
  return new Response(buildFeed({ origin: url.origin, posts }), {
    headers: { "content-type": "application/rss+xml; charset=utf-8" },
  });
}
