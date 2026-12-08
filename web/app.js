const el = id => document.getElementById(id);
const state = { board: { members: [], tasks: [] }, status: "OPEN" };
const fields = "id title assigneeId due status version";
const model = {
  async request(query, variables = {}) {
    const response = await fetch("/graphql", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }) });
    const data = await response.json();
    if (!response.ok || data.errors) throw new Error(data.errors?.[0]?.message ?? data.error ?? "Ошибка запроса.");
    return data.data;
  },
  async load() {
    state.board = (await this.request("{ board { members { id name } tasks { " + fields + " } } }")).board;
  }
};
function node(tag, text, cls) {
  const item = document.createElement(tag); item.textContent = text;
  if (cls) item.className = cls;
  return item;
}
function memberOptions(select, current, all = false) {
  select.replaceChildren();
  if (all) select.add(new Option("Все участники", ""));
  for (const m of state.board.members) select.add(new Option(m.name, m.id));
  if ([...select.options].some(o => o.value === current)) select.value = current;
}
function message(text) { el("message").textContent = text; el("message").hidden = !text; }
async function action(callback, button) {
  if (button) button.disabled = true;
  try { const notice = await callback(); await model.load(); render(); message(notice); }
  catch (error) { message(error.message); }
  finally { if (button) button.disabled = false; }
}
function command(title, vars, button) {
  const queries = {
    complete: "mutation($id:ID!,$version:Int!){complete(id:$id,version:$version){id}}",
    archive: "mutation($id:ID!,$version:Int!){archive(id:$id,version:$version)}",
    reassign: "mutation($id:ID!,$version:Int!,$assigneeId:ID!){reassign(id:$id,version:$version,assigneeId:$assigneeId){id}}"
  };
  return action(async () => { await model.request(queries[title], vars);
    return { complete: "Поручение выполнено.", reassign: "Исполнитель изменён.", archive: "Завершённое поручение убрано." }[title];
  }, button);
}
function taskView(task) {
  const card = node("article", "", "task");
  const owner = state.board.members.find(m => m.id === task.assigneeId);
  card.append(node("h3", task.title), node("p", owner.name + " · до " + task.due.split("-").reverse().join("."), "meta"));
  const controls = node("div", "", "actions");
  const rev = { id: task.id, version: task.version };
  const button = node("button", task.status === "OPEN" ? "Выполнить" : "Убрать из списка");
  button.onclick = () => command(task.status === "OPEN" ? "complete" : "archive", rev, button);
  controls.append(button);
  if (task.status === "OPEN") {
    const select = node("select", ""); select.setAttribute("aria-label", "Новый исполнитель");
    memberOptions(select, task.assigneeId);
    const save = node("button", "Передать", "quiet");
    save.onclick = () => command("reassign", { ...rev, assigneeId: select.value }, save);
    controls.append(select, save);
  }
  card.append(controls); return card;
}
function render() {
  const { members, tasks } = state.board;
  const filter = el("filter");
  memberOptions(filter, filter.value, true);
  const assignee = el("create").elements.assigneeId;
  memberOptions(assignee, assignee.value);
  const openCount = tasks.filter(t => t.status === "OPEN").length;
  el("summary").textContent = "В работе: " + openCount + " · Выполнено: " + (tasks.length - openCount);
  el("people").textContent = members.map(m => m.name).join(", ");
  for (const id of ["open", "done"]) el(id).setAttribute("aria-pressed", String(id.toUpperCase() === state.status));
  const visible = tasks.filter(t => t.status === state.status && (!filter.value || t.assigneeId === filter.value))
    .sort((a,b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title, "ru"));
  el("list").replaceChildren(...visible.map(taskView));
  if (!visible.length) el("list").append(node("p", "В этом списке пока нет поручений.", "empty"));
}
for (const id of ["open", "done"]) el(id).onclick = () => { state.status = id.toUpperCase(); render(); };
el("filter").onchange = render;
el("refresh").onclick = () => action(async () => "Доска обновлена.", el("refresh"));
el("create").onsubmit = event => {
  event.preventDefault(); const form = event.currentTarget;
  action(async () => {
    await model.request("mutation($title:String!,$assigneeId:ID!,$due:String!){createTask(title:$title,assigneeId:$assigneeId,due:$due){id}}", Object.fromEntries(new FormData(form)));
    form.elements.title.value = ""; state.status = "OPEN"; el("filter").value = "";
    return "Поручение добавлено.";
  }, event.submitter);
};
el("member").onsubmit = event => {
  event.preventDefault(); const form = event.currentTarget;
  action(async () => { await model.request("mutation($name:String!){addMember(name:$name){id}}",
    { name: form.elements.name.value }); form.reset(); return "Участник добавлен."; }, event.submitter);
};
action(async () => "");

