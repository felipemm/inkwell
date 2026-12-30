import { notFound, json, methodNotAllowed, readBody } from "./responses.ts";
import { getPost, deletePostCascade } from "../posts/repository.ts";
import {
  cancelPostSchedule,
  createPost,
  getGlobalStats,
  getPostStats,
  listSummaries,
  publishPost,
  renderPost,
  setPostSchedule,
  updatePost,
  withPostStats,
} from "../posts/service.ts";
import {
  compareRevisions,
  diffRevisionAgainstCurrent,
  getRevision,
  listRevisions,
  restoreRevision,
} from "../posts/revisions.ts";
import { sweepScheduled } from "../posts/scheduling.ts";
import { listTags } from "../posts/tags.ts";

/** HTTP adapter for the JSON API. Domain decisions live in posts/* modules. */
export async function handleApi(req: Request, pathname: string): Promise<Response> {
  const segments = pathname.split("/").filter(Boolean); // ["api", "posts", ...]
  const method = req.method.toUpperCase();

  if (segments[1] === "stats") {
    if (segments.length === 2) {
      if (method === "GET") return json(getGlobalStats());
      return methodNotAllowed();
    }
    return notFound();
  }

  if (segments[1] === "tags") {
    if (segments.length === 2) {
      if (method === "GET") return json({ tags: listTags() });
      return methodNotAllowed();
    }
    return notFound();
  }

  if (segments[1] === "scheduled") {
    if (segments.length === 3 && segments[2] === "run" && method === "POST") {
      return json({ published: sweepScheduled() });
    }
    return methodNotAllowed();
  }

  if (segments[1] !== "posts") return notFound();

  // /api/posts
  if (segments.length === 2) {
    if (method === "GET") {
      const url = new URL(req.url);
      const query = url.searchParams.get("q") ?? url.searchParams.get("search") ?? "";
      return json(listSummaries(query));
    }
    if (method === "POST") {
      return json(createPost(await readBody(req)), 201);
    }
    return methodNotAllowed();
  }

  const id = Number(segments[2]);
  if (!Number.isInteger(id)) return notFound();

  // /api/posts/:id/publish
  if (segments.length === 4 && segments[3] === "publish") {
    if (method !== "POST") return methodNotAllowed();
    const post = publishPost(id);
    return post ? json(post) : notFound();
  }

  // /api/posts/:id/schedule
  if (segments.length === 4 && segments[3] === "schedule") {
    if (!getPost(id)) return notFound();

    if (method === "POST") {
      const body = await readBody(req);
      const raw = body.publish_at;
      if (typeof raw !== "string" || Number.isNaN(Date.parse(raw))) {
        return json(
          { error: "publish_at must be a parseable ISO-8601 timestamp" },
          400,
        );
      }
      const post = setPostSchedule(id, new Date(raw).toISOString());
      return post ? json(post) : notFound();
    }

    if (method === "DELETE") {
      const result = cancelPostSchedule(id);
      if (result.kind === "not-found") return notFound();
      if (result.kind === "not-scheduled") return json({ error: "post is not scheduled" }, 409);
      return json(result.post);
    }

    return methodNotAllowed();
  }

  // /api/posts/:id/stats
  if (segments.length === 4 && segments[3] === "stats") {
    if (method !== "GET") return methodNotAllowed();
    const stats = getPostStats(id);
    return stats ? json(stats) : notFound();
  }

  // /api/posts/:id/render
  if (segments.length === 4 && segments[3] === "render") {
    if (method !== "GET") return methodNotAllowed();
    const rendered = renderPost(id);
    return rendered ? json(rendered) : notFound();
  }

  // /api/posts/:id/revisions
  if (segments.length === 4 && segments[3] === "revisions") {
    if (method !== "GET") return methodNotAllowed();
    if (!getPost(id)) return notFound();
    return json(listRevisions(id));
  }

  // /api/posts/:id/revisions/:revId
  if (segments.length === 5 && segments[3] === "revisions") {
    const revisionId = Number(segments[4]);
    if (!Number.isInteger(revisionId)) return notFound();
    if (method !== "GET") return methodNotAllowed();
    if (!getPost(id)) return notFound();
    const revision = getRevision(id, revisionId);
    return revision ? json(revision) : notFound();
  }

  // /api/posts/:id/revisions/:a/compare/:b
  if (segments.length === 7 && segments[3] === "revisions" && segments[5] === "compare") {
    const firstId = Number(segments[4]);
    const secondId = Number(segments[6]);
    if (!Number.isInteger(firstId) || !Number.isInteger(secondId)) return notFound();
    if (method !== "GET") return methodNotAllowed();

    const result = compareRevisions(id, firstId, secondId);
    if (result.kind === "not-found") return notFound();
    if (result.kind === "invalid-owner") {
      return json({ error: "revision does not belong to this post" }, 400);
    }
    return json(result.comparison);
  }

  // /api/posts/:id/revisions/:revId/revert
  if (segments.length === 6 && segments[3] === "revisions" && segments[5] === "revert") {
    const revisionId = Number(segments[4]);
    if (!Number.isInteger(revisionId)) return notFound();
    if (method !== "POST") return methodNotAllowed();
    const post = restoreRevision(id, revisionId);
    return post ? json(post) : notFound();
  }

  // /api/posts/:id/revisions/:rev/diff
  if (segments.length === 6 && segments[3] === "revisions" && segments[5] === "diff") {
    const revisionId = Number(segments[4]);
    if (!Number.isInteger(revisionId)) return notFound();
    if (method !== "GET") return methodNotAllowed();
    if (!getPost(id)) return notFound();
    const lines = diffRevisionAgainstCurrent(id, revisionId);
    return lines ? json(lines) : notFound();
  }

  // /api/posts/:id/revisions/:rev/restore — legacy alias for revert
  if (segments.length === 6 && segments[3] === "revisions" && segments[5] === "restore") {
    const revisionId = Number(segments[4]);
    if (!Number.isInteger(revisionId)) return notFound();
    if (method !== "POST") return methodNotAllowed();
    const post = restoreRevision(id, revisionId);
    return post ? json(post) : notFound();
  }

  // /api/posts/:id
  if (segments.length === 3) {
    if (method === "GET") sweepScheduled();
    const post = getPost(id);
    if (!post) return notFound();

    if (method === "GET") return json(withPostStats(post));

    if (method === "PUT") {
      const post = updatePost(id, await readBody(req));
      return post ? json(post) : notFound();
    }

    if (method === "DELETE") {
      deletePostCascade(id);
      return json({ ok: true });
    }

    return methodNotAllowed();
  }

  return notFound();
}
