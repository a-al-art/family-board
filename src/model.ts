import { GraphQLError } from "graphql";

export interface Member { id: string; name: string }
export interface Task {
  id: string; title: string; assigneeId: string; due: string;
  status: "OPEN" | "DONE"; version: number;
}
export interface Board { _id: string; members: Member[]; tasks: Task[] }
export interface Revision { id: string; version: number }

export function fail(message: string, code = "INVALID_INPUT"): never {
  throw new GraphQLError(message, { extensions: { code } });
}
export function label(value: string, max: number): string {
  const clean = value.trim().replace(/\s+/gu, " ");
  if (!clean || clean.length > max) fail("Проверьте длину текста (1–" + max + ").");
  return clean;
}
export function validDate(value: string): string {
  const day = new Date(value + "T12:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(+day) ||
      day.toISOString().slice(0, 10) !== value) fail("Укажите существующую календарную дату.");
  return value;
}
