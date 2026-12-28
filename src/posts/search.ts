import { db, hasFts } from "../database.ts";
import { readingMinutes } from "../domain/stats.ts";
import { wordCount, type Post, type SearchRow } from "../domain/post.ts";

/** Converts free text to an FTS5 query with a prefix match on every term. */
export function buildFtsQuery(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((term) => (term.endsWith("*") ? term : `${term}*`))
    .join(" ");
}

const SEARCH_SQL = `
  SELECT p.id, p.title, p.status, p.updated_at, p.target_word_count, p.content,
         rank,
         CASE WHEN snippet(posts_fts, 0, '<mark>', '</mark>', '…', 12) LIKE '%<mark>%'
              THEN snippet(posts_fts, 0, '<mark>', '</mark>', '…', 12)
              ELSE snippet(posts_fts, 1, '<mark>', '</mark>', '…', 12)
         END AS snippet
  FROM posts_fts
  JOIN posts p ON p.id = posts_fts.rowid
  WHERE posts_fts MATCH ?
  ORDER BY rank, p.updated_at DESC, p.id DESC
`;

export function searchPosts(query: string): SearchRow[] {
  if (hasFts()) {
    try {
      // Do not cache this statement: FTS5 can retain stale snippet state.
      const rows = db().prepare(SEARCH_SQL).all(buildFtsQuery(query)) as (Post & {
        rank: number;
        snippet: string | null;
      })[];
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status,
        updated_at: row.updated_at,
        word_count: wordCount(row.content),
        target_word_count: row.target_word_count ?? 0,
        reading_minutes: readingMinutes(wordCount(row.content)),
        snippet: row.snippet ?? "",
        rank: row.rank,
      }));
    } catch {
      // FTS5 can reject malformed/operator-heavy input. The LIKE fallback has
      // the same response contract, so user input never produces a 500.
    }
  }
  return likeSearchPosts(query);
}

function countOccurrences(source: string, lowerQuery: string): number {
  let count = 0;
  let offset = 0;
  const lower = source.toLowerCase();
  while ((offset = lower.indexOf(lowerQuery, offset)) !== -1) {
    count++;
    offset += lowerQuery.length;
  }
  return count;
}

function makeSnippet(source: string, lowerQuery: string): string {
  const lower = source.toLowerCase();
  const at = lower.indexOf(lowerQuery);
  if (at === -1) return source.slice(0, 80);

  const start = Math.max(0, at - 30);
  const end = Math.min(source.length, at + lowerQuery.length + 90);
  let window = source.slice(start, end);
  if (start > 0) window = `…${window}`;
  if (end < source.length) window = `${window}…`;

  const out: string[] = [];
  let offset = 0;
  let searchFrom = 0;
  for (;;) {
    const index = window.toLowerCase().indexOf(lowerQuery, searchFrom);
    if (index === -1) {
      out.push(window.slice(offset));
      break;
    }
    out.push(
      window.slice(offset, index),
      "<mark>",
      window.slice(index, index + lowerQuery.length),
      "</mark>",
    );
    offset = index + lowerQuery.length;
    searchFrom = offset;
  }
  return out.join("");
}

/** LIKE fallback for SQLite builds without FTS5. */
export function likeSearchPosts(query: string): SearchRow[] {
  const pattern = `%${query}%`;
  const rows = db()
    .query("SELECT * FROM posts WHERE title LIKE ? OR content LIKE ? ORDER BY updated_at DESC, id DESC")
    .all(pattern, pattern) as Post[];
  const lowerQuery = query.toLowerCase();

  return rows
    .map((post) => {
      const title = post.title ?? "";
      const content = post.content ?? "";
      const titleHits = countOccurrences(title, lowerQuery);
      const contentHits = countOccurrences(content, lowerQuery);
      const source = titleHits > 0 ? title : content;
      return {
        id: post.id,
        title: post.title,
        status: post.status,
        updated_at: post.updated_at,
        word_count: wordCount(content),
        target_word_count: post.target_word_count ?? 0,
        reading_minutes: readingMinutes(wordCount(content)),
        snippet: makeSnippet(source, lowerQuery),
        rank: -(2 * titleHits + contentHits),
      };
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.updated_at.localeCompare(a.updated_at) ||
        b.id - a.id,
    );
}
