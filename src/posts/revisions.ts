import { db } from "../database.ts";
import { lineDiff, type DiffLine } from "../domain/diff.ts";
import {
  now,
  wordCount,
  type Post,
  type PostRevision,
} from "../domain/post.ts";
import { getPost } from "./repository.ts";

/** Snapshots the current state before an edit or lifecycle action. */
export function snapshotRevision(
  post: Post,
  reason = "edit",
  timestamp = now(),
): void {
  db().run(
    "INSERT INTO post_revisions (post_id, title, content, created_at, word_count, reason) VALUES (?, ?, ?, ?, ?, ?)",
    [
      post.id,
      post.title ?? "",
      post.content ?? "",
      timestamp,
      wordCount(post.content),
      reason,
    ],
  );
}

export function listRevisions(postId: number): {
  id: number;
  created_at: string;
  title: string | null;
  word_count: number;
  reason: string;
  summary: string;
}[] {
  const rows = db()
    .query(
      "SELECT id, title, content, created_at, word_count, reason FROM post_revisions WHERE post_id = ? ORDER BY id DESC",
    )
    .all(postId) as Pick<
      PostRevision,
      "id" | "title" | "content" | "created_at" | "word_count" | "reason"
    >[];

  return rows.map((row) => ({
    id: row.id,
    created_at: row.created_at,
    title: row.title,
    word_count: row.word_count,
    reason: row.reason || "edit",
    summary: (row.content ?? "").slice(0, 80),
  }));
}

export function getRevision(postId: number, revisionId: number): PostRevision | null {
  return db()
    .query("SELECT * FROM post_revisions WHERE id = ? AND post_id = ?")
    .get(revisionId, postId) as PostRevision | null;
}

export function getRevisionById(revisionId: number): PostRevision | null {
  return db()
    .query("SELECT * FROM post_revisions WHERE id = ?")
    .get(revisionId) as PostRevision | null;
}

export type RevisionComparison =
  | { kind: "not-found" }
  | { kind: "invalid-owner" }
  | {
      kind: "ok";
      comparison: {
        lines: DiffLine[];
        added: number;
        removed: number;
        word_delta: number;
      };
    };

export function compareRevisions(
  postId: number,
  firstRevisionId: number,
  secondRevisionId: number,
): RevisionComparison {
  if (!getPost(postId)) return { kind: "not-found" };

  const first = getRevisionById(firstRevisionId);
  if (!first) return { kind: "not-found" };
  if (first.post_id !== postId) return { kind: "invalid-owner" };

  const second = getRevisionById(secondRevisionId);
  if (!second) return { kind: "not-found" };
  if (second.post_id !== postId) return { kind: "invalid-owner" };

  const lines = lineDiff(first.content ?? "", second.content ?? "");
  return {
    kind: "ok",
    comparison: {
      lines,
      added: lines.filter((line) => line.op === "+").length,
      removed: lines.filter((line) => line.op === "-").length,
      word_delta: wordCount(second.content) - wordCount(first.content),
    },
  };
}

export function diffRevisionAgainstCurrent(
  postId: number,
  revisionId: number,
): DiffLine[] | null {
  const revision = db()
    .query("SELECT content FROM post_revisions WHERE id = ? AND post_id = ?")
    .get(revisionId, postId) as { content: string | null } | null;
  if (!revision) return null;

  const post = getPost(postId);
  if (!post) return null;
  return lineDiff(revision.content ?? "", post.content ?? "");
}

function restore(postId: number, revision: PostRevision): Post | null {
  const current = getPost(postId);
  if (!current) return null;

  // The pre-restore state is itself undoable.
  snapshotRevision(current, "restore");
  db().run("UPDATE posts SET title = ?, content = ?, updated_at = ? WHERE id = ?", [
    revision.title ?? "",
    revision.content ?? "",
    now(),
    postId,
  ]);
  return getPost(postId);
}

/**
 * Restoring through either the current or legacy route has identical
 * semantics: snapshot the current state, then apply the selected revision.
 */
export function restoreRevision(postId: number, revisionId: number): Post | null {
  const restoreTx = db().transaction(() => {
    if (!getPost(postId)) return null;
    const revision = getRevision(postId, revisionId);
    if (!revision) return null;
    return restore(postId, revision);
  });
  return restoreTx();
}
