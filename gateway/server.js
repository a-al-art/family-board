import { createServer, request } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const assets = new Map([
  ["/", ["index.html", "text/html"]], ["/app.js", ["app.js", "text/javascript"]],
  ["/style.css", ["style.css", "text/css"]]
]);
export function makeGateway(api) {
  return createServer(async (req, res) => {
    const path = req.url.split("?")[0];
    res.setHeader("Cache-Control", "no-store");
    if (path === "/graphql" || path === "/health") {
      const expected = path === "/graphql" ? "POST" : "GET";
      if (req.method !== expected) { res.writeHead(405, { Allow: expected }); return res.end(); }
      if (req.headers.origin && req.headers.origin !== "http://" + req.headers.host) {
        res.writeHead(403); return res.end();
      }
      const upstream = request(new URL(path, api), { method: expected,
        headers: { "content-type": req.headers["content-type"] ?? "" }, timeout: 8000 }, reply => {
        res.writeHead(reply.statusCode, { "Content-Type": "application/json; charset=utf-8" }); reply.pipe(res);
      });
      upstream.on("timeout", () => upstream.destroy());
      upstream.on("error", () => {
        if (!res.headersSent) res.writeHead(502, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Сервер приложения недоступен." }));
      });
      return req.pipe(upstream);
    }
    const asset = assets.get(path);
    if (!asset || req.method !== "GET") { res.writeHead(404); return res.end(); }
    try {
      const data = await readFile(new URL("../web/" + asset[0], import.meta.url));
      res.writeHead(200, { "Content-Type": asset[1] + "; charset=utf-8" }); res.end(data);
    } catch { res.writeHead(500); res.end(); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  makeGateway(process.env.API_URL ?? "http://127.0.0.1:4000").listen(
    Number(process.env.GATEWAY_PORT ?? 8080), process.env.BIND_HOST ?? "127.0.0.1");
}
