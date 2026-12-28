import { db } from "../database.ts";
import { postTags } from "../domain/tags.ts";

export function listTags(): { tag: string; count: number }[] {
  const tableInfo = db().query("PRAGMA table_info(posts)").all() as { name: string }[];
  const hasTagsColumn = tableInfo.some((column) => column.name === "tags");

  const posts: { title: string | null; tags?: string | null }[] = hasTagsColumn
    ? (db().query("SELECT title, tags FROM posts").all() as {
        title: string | null;
        tags?: string | null;
      }[])
    : (db().query("SELECT title FROM posts").all() as { title: string | null }[]);

  const tagCounts: Record<string, number> = {};
  for (const post of posts) {
    for (const tag of postTags(post.title, post.tags)) {
      tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
    }
  }

  return Object.entries(tagCounts)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}
