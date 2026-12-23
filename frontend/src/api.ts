import createClient from "openapi-fetch";
import { QueryClient, queryOptions } from "@tanstack/react-query";
import { redirect } from "react-router";
import type { paths, components } from "./schema";
export type S = components["schemas"];
export const qc = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15000 } },
});
export function logout() {
  sessionStorage.removeItem("access");
  sessionStorage.removeItem("refresh");
  qc.clear();
}
let pending: Promise<string> | undefined;
const auth = createClient<paths>({ baseUrl: location.origin });
async function refresh() {
  const token = sessionStorage.refresh;
  const { data } = await auth.POST("/api/token/refresh/", {
    body: { refresh: token },
  });
  if (!data || token !== sessionStorage.refresh) throw Error("Сеанс завершён");
  sessionStorage.access = data.access;
  return data.access;
}
export const api = createClient<paths>({
  baseUrl: location.origin,
  fetch: async (request) => {
    if (!sessionStorage.access || request.url.endsWith("/api/token/"))
      return fetch(request);
    request.headers.set("Authorization", "Bearer " + sessionStorage.access);
    const res = await fetch(request.clone());
    if (res.status !== 401) return res;
    try {
      pending ??= refresh().finally(() => {
        pending = undefined;
      });
      request.headers.set("Authorization", "Bearer " + (await pending));
      return fetch(request);
    } catch {
      logout();
      location.assign("/login");
      return res;
    }
  },
});
export class Problem extends Error {
  constructor(public fields: Record<string, string[]>) {
    super(Object.values(fields).flat().join(" ") || "Ошибка запроса");
  }
}
export async function result<T>(p: Promise<{ data?: T; error?: unknown }>) {
  const { data, error } = await p;
  if (data === undefined)
    throw new Problem(
      error && typeof error === "object"
        ? (error as Record<string, string[]>)
        : { detail: ["Не удалось выполнить запрос"] },
    );
  return data;
}
export const me = queryOptions({
  queryKey: ["me"],
  queryFn: () => result(api.GET("/api/people/me/")),
});
export const labels = {
  new: "Новый",
  screen: "Скрининг",
  interview: "Интервью",
  offer: "Оффер",
  hired: "Принят",
  rejected: "Отказ",
};
export type Stage = keyof typeof labels;
export const stages = Object.keys(labels) as Stage[];
export function params(q: URLSearchParams) {
  const stage = stages.find((x) => x === q.get("stage"));
  return {
    search: q.get("search") || undefined,
    page: Math.max(1, parseInt(q.get("page") || "1") || 1),
    ordering: q.get("ordering") || "-id",
    stage,
    vacancy: Number(q.get("vacancy")) || undefined,
  };
}
export const board = (q: URLSearchParams) =>
  queryOptions({
    queryKey: ["hr", "board", params(q)],
    queryFn: () =>
      result(api.GET("/api/applications/", { params: { query: params(q) } })),
  });
export async function guard(role?: string) {
  if (!sessionStorage.access) throw redirect("/login");
  const user = await qc.ensureQueryData(me);
  if (role && role !== user.role) throw redirect("/denied");
  return user;
}

// Номер страницы передаётся типизированному клиенту, без перехода по внешнему URL.
export async function collectPages<
  T extends { results: unknown[]; next?: string | null },
>(fetchPage: (page: number) => Promise<T>) {
  const first = await fetchPage(1);
  const results = [...first.results];
  let current = first;
  for (let page = 2; current.next; page++) {
    current = await fetchPage(page);
    results.push(...current.results);
  }
  return { ...first, results, next: null };
}
