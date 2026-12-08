import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { makeApi } from "../dist/api.js";
import { makeGateway } from "../gateway/server.js";

async function listen(server) {
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
async function stop(server) {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
test("Доска семьи через HTTP-шлюз и MongoDB", async t => {
  const uri = process.env.MONGO_URL ?? "mongodb://127.0.0.1:27017";
  const database = "board_test_" + randomUUID().replaceAll("-", "");
  let api = await makeApi(uri, database);
  let gateway = makeGateway(await listen(api.server));
  let base = await listen(gateway);
  t.after(async () => { await stop(gateway); await stop(api.server);
    await api.client.db(database).dropDatabase(); await api.client.close(); });
  const call = async (query, variables) => (await fetch(base + "/graphql", { method:"POST",
    headers:{"Content-Type":"application/json"}, body:JSON.stringify({query, variables}) })).json();
  const board = async () => (await call("{board{members{id name} tasks{id assigneeId status version}}}")).data.board;
  const create = (title, assigneeId = "anna", due = "2026-12-06") => call(
    "mutation($t:String!,$a:ID!,$d:String!){createTask(title:$t,assigneeId:$a,due:$d){id version assigneeId status}}",
    {t:title, a:assigneeId, d:due});
  let id;
  await t.test("Шлюз отдаёт интерфейс и готовность базы", async () => {
    assert.match(await (await fetch(base)).text(), /Домашние дела/);
    assert.deepEqual(await (await fetch(base + "/health")).json(), {status:"ok"});
  });
  await t.test("Добавление участника и защита от дубля", async () => {
    assert.equal((await call('mutation{addMember(name:"Лена"){name}}')).data.addMember.name,"Лена");
    assert.equal((await call('mutation{addMember(name:" лена "){id}}')).errors[0].extensions.code,"INVALID_INPUT");
    assert.equal((await board()).members.length,3);
  });
  await t.test("Создание и назначение поручения", async () => {
    const task = (await create("Полить цветы")).data.createTask; id = task.id;
    assert.equal(task.version,1); assert.equal(task.assigneeId,"anna"); assert.equal(task.status,"OPEN");
  });
  await t.test("Проверка имени, даты и исполнителя до записи", async () => {
    for (const args of [[" "],["Дело","никто"],["Дело","anna","2026-02-30"]]) {
      assert.equal((await create(...args)).errors[0].extensions.code,"INVALID_INPUT");
    }
    assert.equal((await board()).tasks.length,1);
  });
  await t.test("Две одновременные записи одной версии", async () => {
    const query = 'mutation($id:ID!){reassign(id:$id,version:1,assigneeId:"ivan"){version assigneeId}}';
    const replies = await Promise.all([call(query,{id}),call(query,{id})]);
    assert.deepEqual(replies.filter(r=>r.data).map(r=>r.data.reassign),[{version:2,assigneeId:"ivan"}]);
    assert.equal(replies.find(r=>r.errors).errors[0].extensions.code,"CONFLICT");
  });
  await t.test("Завершение, защита от повторной команды", async () => {
    const query = "mutation($id:ID!){complete(id:$id,version:2){status version}}";
    assert.deepEqual((await call(query,{id})).data.complete,{status:"DONE",version:3});
    assert.equal((await call(query,{id})).errors[0].extensions.code,"CONFLICT");
  });
  await t.test("Новый экземпляр API читает сохранённое состояние", async () => {
    await stop(gateway); await stop(api.server); await api.client.close();
    api = await makeApi(uri,database); gateway = makeGateway(await listen(api.server)); base = await listen(gateway);
    assert.deepEqual((await board()).tasks,[{id,assigneeId:"ivan",status:"DONE",version:3}]);
  });
  await t.test("Уборка завершённой карточки", async () => {
    assert.equal((await call("mutation($id:ID!){archive(id:$id,version:3)}",{id})).data.archive,true);
    assert.equal((await board()).tasks.length,0);
  });
  await t.test("Протокол и проверка схемы", async () => {
    assert.equal((await fetch(base+"/graphql")).status,405);
    assert.equal((await fetch(base+"/graphql",{method:"POST",body:"{}"})).status,415);
    assert.ok((await call("{board{unknown}}")).errors.length);
  });
  await t.test("Границы ёмкости и отклик заполненной доски", async () => {
    for(let i=3;i<8;i++) assert.ok((await call('mutation($n:String!){addMember(name:$n){id}}',{n:"Участник "+i})).data);
    assert.ok((await call('mutation{addMember(name:"Девятый"){id}}')).errors);
    for(let i=1;i<=100;i++) assert.ok((await create("Дело "+i)).data);
    assert.ok((await create("Сто первое")).errors);
    const times=[];
    await Promise.all(Array.from({length:5},async () => {
      for(let i=0;i<20;i++) {
        const start=performance.now(); assert.equal((await board()).tasks.length,100);
        times.push(performance.now()-start);
      }
    }));
    times.sort((a,b)=>a-b);
    console.log("100 чтений, 5 клиентов, 100 карточек, p95 = "+times[94].toFixed(1)+" мс");
    assert.ok(times[94]<1000);
  });
});
