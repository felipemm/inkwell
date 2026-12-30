import type { Post } from "../domain/post.ts";
import { postTags } from "../domain/tags.ts";
import { getPost } from "../posts/repository.ts";
import { sweepScheduled } from "../posts/scheduling.ts";
import { renderReaderPage } from "../reader.ts";
import { textResponse } from "./responses.ts";

/** HTTP adapter for the public reader page: GET /p/:id, published posts only. */
export function handleReader(req: Request, pathname: string): Response {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return textResponse("method not allowed", 405);
  }

  const segments = pathname.split("/").filter(Boolean); // ["p", ":id"]
  const id = Number(segments[1]);
  if (segments.length !== 2 || !Number.isInteger(id)) return textResponse("not found", 404);

  // Publish due schedules first, so a link never 404s once its publish time passes.
  sweepScheduled();
  const post = getPost(id);
  if (!post || post.status !== "published") return textResponse("not found", 404);

  const tags = postTags(post.title, (post as Post & { tags?: string | null }).tags);
  return new Response(renderReaderPage(post, tags), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
