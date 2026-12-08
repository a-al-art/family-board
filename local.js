import { makeApi } from "./dist/api.js";
import { makeGateway } from "./gateway/server.js";
import { once } from "node:events";
const uri = process.env.MONGO_URL ?? "mongodb://127.0.0.1:27017";
const db = process.env.DB_NAME ?? "family_board";
const api = await makeApi(uri, db);
api.server.listen(0, "127.0.0.1");
await once(api.server,"listening");
const gateway = makeGateway("http://127.0.0.1:" + api.server.address().port);
gateway.listen(Number(process.env.BOARD_PORT ?? 8080), "127.0.0.1");
await once(gateway,"listening");
console.log("Доска доступна по адресу http://127.0.0.1:" + gateway.address().port);
async function close() {
  await new Promise(resolve => gateway.close(resolve));
  await new Promise(resolve => api.server.close(resolve));
  await api.client.close();
}
process.once("SIGINT", close);
process.once("SIGTERM", close);
