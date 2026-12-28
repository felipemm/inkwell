// Compatibility entry point. Rendering and reading-time logic live in the
// pure domain layer; keep these re-exports for existing imports and tests.

export { renderMarkdown } from "./domain/markdown.ts";
export { readingMinutes } from "./domain/stats.ts";
