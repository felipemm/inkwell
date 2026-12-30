import { readingMinutes } from "./stats.ts";

export type Post = {
  id: number;
  title: string | null;
  content: string | null;
  status: string;
  target_word_count: number;
  publish_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PostRevision = {
  id: number;
  post_id: number;
  title: string | null;
  content: string | null;
  reason: string | null;
  created_at: string;
  word_count: number;
};

export type SummaryRow = {
  id: number;
  title: string | null;
  status: string;
  updated_at: string;
  word_count: number;
  target_word_count: number;
  reading_minutes: number;
};

export type SearchRow = SummaryRow & { snippet: string; rank: number };

export const now = (): string => new Date().toISOString();

export const wordCount = (content: string | null | undefined): number => {
  const text = content ?? "";
  return text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
};

export const summarize = (post: Post): SummaryRow => {
  const words = wordCount(post.content);
  return {
    id: post.id,
    title: post.title,
    status: post.status,
    updated_at: post.updated_at,
    word_count: words,
    target_word_count: post.target_word_count ?? 0,
    reading_minutes: readingMinutes(words),
  };
};
