import { randomUUID } from "node:crypto";
import type { Collection, Filter, UpdateFilter } from "mongodb";
import { fail, label, validDate, type Board, type Revision, type Task } from "./model.js";

export class BoardRepository {
  constructor(private readonly boards: Collection<Board>) {}
  async initialize() {
    await this.boards.updateOne({ _id: "home" }, { $setOnInsert: {
      members: [{ id: "anna", name: "Анна" }, { id: "ivan", name: "Иван" }],
      tasks: []
    } }, { upsert: true });
  }
  async board() {
    return await this.boards.findOne({ _id: "home" }) ?? fail("Доска недоступна.", "UNAVAILABLE");
  }
  async addMember({ name }: { name: string }) {
    const member = { id: randomUUID(), name: label(name, 32) };
    const result = await this.boards.updateOne({
      _id: "home", "members.7": { $exists: false }, "members.name": { $ne: member.name }
    }, { $push: { members: member } }, { collation: { locale: "ru", strength: 2 } });
    if (!result.modifiedCount) fail("Имя уже занято или в семье восемь участников.");
    return member;
  }
  async createTask(input: { title: string; assigneeId: string; due: string }) {
    const task: Task = { id: randomUUID(), title: label(input.title, 100),
      assigneeId: input.assigneeId, due: validDate(input.due), version: 1, status: "OPEN" };
    const result = await this.boards.updateOne({
      _id: "home", "members.id": task.assigneeId, "tasks.99": { $exists: false }
    }, { $push: { tasks: task } });
    if (!result.modifiedCount) fail("Проверьте исполнителя и лимит в 100 поручений.");
    return task;
  }
  private async change(rev: Revision, update: UpdateFilter<Board>, extra: Filter<Board> = {}) {
    const board = await this.boards.findOneAndUpdate({
      _id: "home", tasks: { $elemMatch: { id: rev.id, version: rev.version, status: "OPEN" } }, ...extra
    }, update, { returnDocument: "after", arrayFilters: [{ "current.id": rev.id }] });
    if (!board) fail("Данные изменились или исполнитель недоступен. Обновите список.", "CONFLICT");
    return board.tasks.find(task => task.id === rev.id)!;
  }
  reassign(input: Revision & { assigneeId: string }) {
    return this.change(input, { $set: { "tasks.$[current].assigneeId": input.assigneeId },
      $inc: { "tasks.$[current].version": 1 } }, { members: { $elemMatch: { id: input.assigneeId } } });
  }
  complete(rev: Revision) {
    return this.change(rev, { $set: { "tasks.$[current].status": "DONE" }, $inc: { "tasks.$[current].version": 1 } });
  }
  async archive(rev: Revision) {
    const task = { id: rev.id, version: rev.version, status: "DONE" as const };
    const result = await this.boards.updateOne({ _id: "home", tasks: { $elemMatch: task } },
      { $pull: { tasks: task } });
    if (!result.modifiedCount) fail("Убрать можно завершённое поручение актуальной версии.", "CONFLICT");
    return true;
  }
}

