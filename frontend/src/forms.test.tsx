import { it, expect, vi, beforeAll, afterAll, afterEach } from "vitest";
import {
  render,
  fireEvent,
  screen,
  cleanup,
  waitFor,
  renderHook,
} from "@testing-library/react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { setupServer } from "msw/node";
import { http, HttpResponse } from "msw";
import { Form, rules } from "./forms";
import { guard, params, Problem, qc, me, logout, api, result } from "./api";
import type { ReactNode } from "react";
const server = setupServer(
  http.get("*/api/people/me/", () =>
    HttpResponse.json({ role: "lead", username: "lead", id: 1 }),
  ),
);
beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  logout();
  server.resetHandlers();
});
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={qc}>{children}</QueryClientProvider>
);
it("валидная почта", () =>
  expect(rules.email.safeParse("test@example.org").success).toBe(true));
it("ошибка почты", () =>
  expect(rules.email.safeParse("x").success).toBe(false));
it("нижняя оценка", () =>
  expect(rules.score.safeParse("1").success).toBe(true));
it("высшая оценка", () =>
  expect(rules.score.safeParse("5").success).toBe(true));
it("выход за шкалу", () =>
  expect(rules.score.safeParse("6").success).toBe(false));
it("некорректная страница", () =>
  expect(params(new URLSearchParams("page=-2")).page).toBe(1));
it("фильтр", () =>
  expect(params(new URLSearchParams("stage=offer")).stage).toBe("offer"));
it("неизвестный этап", () =>
  expect(params(new URLSearchParams("stage=x")).stage).toBeUndefined());
it("защита входа", async () =>
  expect(guard()).rejects.toMatchObject({ status: 302 }));
it("чужая роль", async () => {
  sessionStorage.access = "token";
  qc.setQueryData(me.queryKey, { role: "lead", id: 1, username: "lead" });
  await expect(guard("admin")).rejects.toMatchObject({ status: 302 });
});
it("своя роль", async () => {
  sessionStorage.access = "token";
  qc.setQueryData(me.queryKey, { role: "lead", id: 1, username: "lead" });
  expect((await guard("lead")).role).toBe("lead");
});
it("очистка", () => {
  sessionStorage.access = "token";
  logout();
  expect(sessionStorage.access).toBeUndefined();
});
it("хук профиля", async () => {
  const hook = renderHook(() => useQuery(me), { wrapper });
  await waitFor(() => expect(hook.result.current.data?.role).toBe("lead"));
});
function form(send = vi.fn().mockResolvedValue(null)) {
  render(<Form label="Отправить" fields={[["name", "Имя"]]} send={send} />, {
    wrapper,
  });
  return send;
}
it("пустая форма", async () => {
  form();
  fireEvent.click(screen.getByText("Отправить"));
  await screen.findByText("Заполните поле");
});
it("отправка", async () => {
  const fn = form();
  fireEvent.change(screen.getByLabelText("Имя"), { target: { value: "Оля" } });
  fireEvent.click(screen.getByText("Отправить"));
  await waitFor(() => expect(fn).toHaveBeenCalled());
});
it("ошибка DRF", async () => {
  server.use(
    http.post("*/api/vacancies/", () =>
      HttpResponse.json({ name: ["Занято"] }, { status: 400 }),
    ),
  );
  form(
    vi.fn(() => result(api.POST("/api/vacancies/", { body: { title: "X" } }))),
  );
  fireEvent.change(screen.getByLabelText("Имя"), { target: { value: "Оля" } });
  fireEvent.click(screen.getByText("Отправить"));
  await screen.findByText("Занято");
});
it("общая ошибка", () =>
  expect(new Problem({ detail: ["Запрещено"] }).message).toBe("Запрещено"));

it("видны записи со второй страницы", async () => {
  const { collectPages } = await import("./api");
  const data = await collectPages(async (page) => ({
    results: [page],
    next: page === 1 ? "/?page=2" : null,
  }));
  expect(data.results).toEqual([1, 2]);
});
