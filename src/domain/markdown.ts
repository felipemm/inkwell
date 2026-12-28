// Markdown → safe HTML. This stays pure and dependency-injected only through
// the parser package so both the API renderer and future callers can reuse it.

import { marked } from "marked";

const escapeHtml = (source: string): string =>
  source.replace(/[&<>"]/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  })[char]!);

/** Renders markdown to safe HTML: escape the source BEFORE markdown (so raw
 *  HTML like <script> is inert text), then strip dangerous URL schemes from
 *  any href/src marked produced (escape-before-markdown does NOT touch
 *  link destinations, so [x](javascript:alert(1)) would otherwise be live). */
export function renderMarkdown(source: string): string {
  const escaped = escapeHtml(source);
  const html = marked.parse(escaped, { async: false }) as string;
  return html.replace(
    /(href|src)="(?:javascript|vbscript|data):[^"]*"/gi,
    '$1="#"',
  );
}
