import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { graphql, buildSchema } from "graphql";
import { MongoClient } from "mongodb";
import { BoardRepository } from "./repository.js";
import type { Board } from "./model.js";

export async function makeApi(uri: string, database: string) {
  const schema = buildSchema(await readFile(new URL("../schema.graphql", import.meta.url), "utf8"));
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  const db = client.db(database);
  const model = new BoardRepository(db.collection<Board>("boards"));
  try { await model.initialize(); } catch (error) { await client.close(); throw error; }
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    const send = (status: number, body: unknown) => { res.writeHead(status); res.end(JSON.stringify(body)); };
    try {
      if (req.url === "/health" && req.method === "GET") {
        await db.command({ ping: 1 }); return send(200, { status: "ok" });
      }
      if (req.url !== "/graphql") return send(404, { error: "Маршрут не найден." });
      if (req.method !== "POST") return send(405, { error: "Используйте POST." });
      if (req.headers["content-type"]?.split(";")[0] !== "application/json")
        return send(415, { error: "Требуется application/json." });
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) return send(413, { error: "Запрос слишком велик." });
        chunks.push(chunk);
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString()); }
      catch { return send(400, { error: "Некорректный JSON." }); }
      if (typeof body?.query !== "string") return send(400, { error: "Требуется поле query." });
      const result = await graphql({ schema, source: body.query, variableValues: body.variables,
        operationName: body.operationName, rootValue: model });
      return send(200, result);
    } catch { return send(503, { error: "База данных временно недоступна." }); }
  });
  return { server, client };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const api = await makeApi(process.env.MONGO_URL ?? "mongodb://127.0.0.1:27017",
    process.env.DB_NAME ?? "family_board");
  api.server.listen(Number(process.env.PORT ?? 4000), process.env.BIND_HOST ?? "127.0.0.1");
}
