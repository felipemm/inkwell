import { db } from "../database.ts";
import type { Post } from "../domain/post.ts";

export function getPost(id: number): Post | null {
  return db().query("SELECT * FROM posts WHERE id = ?").get(id) as Post | null;
}

export function listPosts(): Post[] {
  return db().query("SELECT * FROM posts ORDER BY updated_at DESC, id DESC").all() as Post[];
}

export function listPublishedPosts(limit: number): Post[] {
  return db()
    .query(
      "SELECT * FROM posts WHERE status = 'published' ORDER BY updated_at DESC, id DESC LIMIT ?",
    )
    .all(limit) as Post[];
}

export function insertPost(
  title: string,
  content: string,
  targetWordCount: number,
  timestamp: string,
): Post {
  const { lastInsertRowid } = db().run(
    "INSERT INTO posts (title, content, status, target_word_count, created_at, updated_at) VALUES (?, ?, 'draft', ?, ?, ?)",
    [title, content, targetWordCount, timestamp, timestamp],
  );
  return getPost(Number(lastInsertRowid)) as Post;
}

export function updatePostFields(
  id: number,
  title: string | null,
  content: string | null,
  targetWordCount: number,
  timestamp: string,
): void {
  db().run(
    "UPDATE posts SET title = ?, content = ?, target_word_count = ?, updated_at = ? WHERE id = ?",
    [title, content, targetWordCount, timestamp, id],
  );
}

export function setPostStatus(
  id: number,
  status: string,
  publishAt: string | null,
  timestamp: string,
): void {
  db().run(
    "UPDATE posts SET status = ?, publish_at = ?, updated_at = ? WHERE id = ?",
    [status, publishAt, timestamp, id],
  );
}

export function deletePostCascade(id: number): void {
  const remove = db().transaction(() => {
    db().run("DELETE FROM revisions WHERE post_id = ?", [id]);
    db().run("DELETE FROM post_revisions WHERE post_id = ?", [id]);
    db().run("DELETE FROM posts WHERE id = ?", [id]);
  });
  remove();
}

export function readStatusCounts(): {
  total: number;
  published: number;
  drafts: number;
} {
  return db()
    .query(
      "SELECT COUNT(*) as total, COUNT(CASE WHEN status = 'published' THEN 1 END) as published, COUNT(CASE WHEN status = 'draft' THEN 1 END) as drafts FROM posts",
    )
    .get() as { total: number; published: number; drafts: number };
}

export function readAllContent(): { content: string | null }[] {
  return db().query("SELECT content FROM posts").all() as { content: string | null }[];
}
