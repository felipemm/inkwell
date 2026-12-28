// Public reader page renderer: pure, server-rendered HTML for a published post.
// No server imports so the template can be unit-tested directly.

import { renderMarkdown, readingMinutes } from "./markdown.ts";

export type ReaderPost = {
  id: number;
  title: string | null;
  content: string | null;
  status?: string;
  created_at?: string | null;
  updated_at?: string | null;
  publish_at?: string | null;
};

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

const wordCount = (content: string): number =>
  content.trim() === "" ? 0 : content.trim().split(/\s+/).length;

/** A short, plain-text description for meta tags. Deliberately crude: it only
 *  needs to remove the noisiest markdown syntax, then collapse whitespace. */
function plainExcerpt(src: string, max = 160): string {
  const text = src
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "")
    .replace(/[*_~>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function renderReaderPage(post: ReaderPost, tags: string[] = []): string {
  const title = (post.title ?? "").trim() || "Untitled";
  const content = post.content ?? "";
  const minutes = readingMinutes(wordCount(content));
  const updatedIso = post.updated_at ?? post.created_at ?? "";
  const updatedLabel = formatDate(updatedIso);
  const excerpt = plainExcerpt(content) || "A post published on Inkwell.";
  const safeTitle = escapeHtml(title);
  const safeExcerpt = escapeHtml(excerpt);
  const tagItems = tags
    .map((tag) => `<li><span aria-hidden="true">#</span>${escapeHtml(tag)}</li>`)
    .join("");
  const metaParts = [
    updatedLabel ? `<time datetime="${escapeHtml(updatedIso)}">Updated ${escapeHtml(updatedLabel)}</time>` : "",
    `<span>${minutes} min read</span>`,
  ]
    .filter(Boolean)
    .join('<span class="dot" aria-hidden="true">·</span>');
  const body = renderMarkdown(content);
  const bodyHtml = body.trim() ? body : `<p class="reader-empty">This post has no content yet.</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle} — Inkwell</title>
<meta name="description" content="${safeExcerpt}">
<meta property="og:title" content="${safeTitle}">
<meta property="og:description" content="${safeExcerpt}">
<meta property="og:type" content="article">
<link rel="stylesheet" href="/reader.css">
</head>
<body>
<div class="progress" aria-hidden="true"><div id="progress-bar"></div></div>
<main class="reader">
  <article>
    <header class="reader-header">
      <h1>${safeTitle}</h1>
      <div class="reader-meta">${metaParts}</div>
      ${tagItems ? `<ul class="reader-tags" aria-label="Tags">${tagItems}</ul>` : ""}
    </header>
    <div class="reader-body">
${bodyHtml}
    </div>
  </article>
  <footer class="reader-footer">
    <a href="/">← Back to Inkwell</a>
  </footer>
</main>
<script>
(() => {
  const bar = document.getElementById("progress-bar");
  if (!bar) return;
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
    bar.style.width = pct + "%";
  };
  update();
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
})();
</script>
</body>
</html>
`;
}
