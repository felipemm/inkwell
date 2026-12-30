// Inkwell entry point and composition root. Feature logic lives under domain/,
// database/, posts/, and http/ so this file only wires transport to modules.

import { handleApi } from "./http/api.ts";
import { handleFeed } from "./http/feed.ts";
import { handleReader } from "./http/reader.ts";
import { json, textResponse } from "./http/responses.ts";
import { serveStatic } from "./http/static.ts";

export { closeDb } from "./database.ts";
export { lineDiff } from "./domain/diff.ts";
export { buildFtsQuery, likeSearchPosts, searchPosts } from "./posts/search.ts";

const PORT = Number(process.env.PORT ?? 4501);

export async function handleRequest(req: Request): Promise<Response> {
  try {
    return await routeRequest(req);
  } catch (error) {
    console.error("request failed", error);
    return textResponse("internal server error", 500);
  }
}

async function routeRequest(req: Request): Promise<Response> {
  const { pathname } = new URL(req.url);

  if (pathname === "/ping" && req.method === "GET") {
    return new Response("pong", { headers: { "content-type": "text/plain" } });
  }

  if (pathname === "/api" || pathname.startsWith("/api/")) {
    try {
      return await handleApi(req, pathname);
    } catch (error) {
      if (error instanceof SyntaxError) {
        return json({ error: "malformed JSON body" }, 400);
      }
      return json({ error: String(error) }, 500);
    }
  }

  if (pathname === "/feed.xml") {
    return handleFeed(req);
  }

  if (pathname === "/p" || pathname.startsWith("/p/")) {
    return handleReader(req, pathname);
  }

  return serveStatic(pathname);
}

if (import.meta.main) {
  const server = Bun.serve({
    port: PORT,
    fetch: handleRequest,
    error(error) {
      console.error("server error", error);
      return textResponse("internal server error", 500);
    },
  });
  console.log(`inkwell listening on http://localhost:${server.port}`);
}
