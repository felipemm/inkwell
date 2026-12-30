import { db } from "../database.ts";
import {
  now,
  summarize,
  wordCount,
  type Post,
  type SearchRow,
  type SummaryRow,
} from "../domain/post.ts";
import { postTags } from "../domain/tags.ts";
import { renderMarkdown } from "../domain/markdown.ts";
import { readingMinutes } from "../domain/stats.ts";
import {
  getPost,
  insertPost,
  listPosts as readPosts,
  readAllContent,
  readStatusCounts,
  setPostStatus,
  updatePostFields,
} from "./repository.ts";
import { snapshotRevision } from "./revisions.ts";
import { sweepScheduled } from "./scheduling.ts";
import { searchPosts } from "./search.ts";

export type PostInput = Record<string, unknown>;

export function listSummaries(query = ""): SummaryRow[] | SearchRow[] {
  sweepScheduled();
  const trimmed = query.trim();
  if (trimmed) return searchPosts(trimmed);
  return readPosts().map(summarize);
}

export function createPost(input: PostInput): Post {
  const title = typeof input.title === "string" ? input.title : "Untitled";
  const content = typeof input.content === "string" ? input.content : "";
  const targetWordCount =
    typeof input.target_word_count === "number" && input.target_word_count >= 0
      ? Math.floor(input.target_word_count)
      : 0;
  return insertPost(title, content, targetWordCount, now());
}

export function updatePost(id: number, input: PostInput): Post | null {
  const update = db().transaction(() => {
    const post = getPost(id);
    if (!post) return null;

    const title = typeof input.title === "string" ? input.title : post.title;
    const content = typeof input.content === "string" ? input.content : post.content;
    let targetWordCount = post.target_word_count ?? 0;
    if (typeof input.target_word_count === "number" && input.target_word_count >= 0) {
      targetWordCount = Math.floor(input.target_word_count);
    } else if (input.target_word_count === null) {
      targetWordCount = 0;
    }

    if (title !== post.title || content !== post.content) {
      snapshotRevision(post, "edit");
    }
    updatePostFields(id, title, content, targetWordCount, now());
    return getPost(id);
  });
  return update();
}

export function withPostStats(post: Post): Post & { reading_minutes: number } {
  return {
    ...post,
    reading_minutes: readingMinutes(wordCount(post.content)),
  };
}

export function getPostWithStats(id: number): (Post & { reading_minutes: number }) | null {
  sweepScheduled();
  const post = getPost(id);
  return post ? withPostStats(post) : null;
}

export function publishPost(id: number): Post | null {
  return db().transaction(() => {
    const post = getPost(id);
    if (!post) return null;
    const status = post.status === "published" ? "draft" : "published";
    const reason = status === "published" ? "publish" : "unpublish";
    // Publishing a scheduled post publishes it immediately and cancels its schedule.
    snapshotRevision(post, reason);
    setPostStatus(id, status, null, now());
    return getPost(id);
  })();
}

export function setPostSchedule(id: number, publishAt: string): Post | null {
  return db().transaction(() => {
    if (!getPost(id)) return null;
    setPostStatus(id, "scheduled", publishAt, now());
    return getPost(id);
  })();
}

export type CancelScheduleResult =
  | { kind: "not-found" }
  | { kind: "not-scheduled" }
  | { kind: "ok"; post: Post };

export function cancelPostSchedule(id: number): CancelScheduleResult {
  return db().transaction(() => {
    const post = getPost(id);
    if (!post) return { kind: "not-found" } as const;
    if (post.status !== "scheduled") return { kind: "not-scheduled" } as const;
    setPostStatus(id, "draft", null, now());
    return { kind: "ok", post: getPost(id) as Post } as const;
  })();
}

export function getGlobalStats(): {
  total: number;
  published: number;
  drafts: number;
  total_words: number;
} {
  const counts = readStatusCounts();
  const totalWords = readAllContent().reduce(
    (sum, post) => sum + wordCount(post.content),
    0,
  );
  return { ...counts, total_words: totalWords };
}

export function getPostStats(
  id: number,
): { word_count: number; reading_minutes: number; status: string } | null {
  const post = getPost(id);
  if (!post) return null;
  const words = wordCount(post.content);
  return {
    word_count: words,
    reading_minutes: words === 0 ? 0 : Math.ceil(words / 200),
    status: post.status,
  };
}

export function renderPost(
  id: number,
): {
  id: number;
  title: string | null;
  html: string;
  reading_minutes: number;
  word_count: number;
  tags: string[];
} | null {
  const post = getPost(id);
  if (!post) return null;
  const content = post.content ?? "";
  const words = wordCount(content);
  const tags = postTags(post.title, (post as Post & { tags?: string | null }).tags);
  return {
    id: post.id,
    title: post.title,
    html: renderMarkdown(content),
    reading_minutes: readingMinutes(words),
    word_count: words,
    tags,
  };
}
