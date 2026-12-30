const PUBLIC_DIR = `${import.meta.dir}/../public`;

const CONTENT_TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  woff2: "font/woff2",
  txt: "text/plain; charset=utf-8",
};

export async function serveStatic(pathname: string): Promise<Response> {
  let rel: string;
  try {
    rel = pathname === "/" ? "index.html" : decodeURIComponent(pathname).slice(1);
  } catch {
    return new Response("bad request", { status: 400 });
  }
  if (rel.includes("..")) return new Response("forbidden", { status: 403 });

  const file = Bun.file(`${PUBLIC_DIR}/${rel}`);
  if (!(await file.exists())) return new Response("not found", { status: 404 });

  const extension = rel.split(".").pop()?.toLowerCase() ?? "";
  return new Response(file, {
    headers: {
      "content-type": CONTENT_TYPES[extension] ?? "application/octet-stream",
    },
  });
}
