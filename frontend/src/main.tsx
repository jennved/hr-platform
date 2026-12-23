import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  RouterProvider,
  redirect,
  Link,
  Outlet,
  useNavigate,
  useLoaderData,
} from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { api, Problem, qc, guard, logout, board } from "./api";
import { Form } from "./forms";
import "./style.css";

const profiles: Record<string, [string, string]> = {
  recruiter: ["Рекрутер", "Вакансии, кандидаты и встречи"],
  lead: ["Руководитель", "Решения по итогам интервью"],
  interviewer: ["Интервьюер", "Расписание и оценка кандидатов"],
  admin: ["Администратор", "Журнал действий команды"],
};
function Login() {
  const nav = useNavigate();
  return (
    <main className="entry">
      <aside className="intro">
        <b>◈ Контур найма</b>
        <h1>Команда подбора</h1>
        {Object.entries(profiles).map(([id, [title, task]], index) => (
          <div className="profile" key={id}>
            <span>0{index + 1}</span><div><strong>{title}</strong><br />{task}</div>
          </div>
        ))}
      </aside>
      <div className="login">
      
      <h2>Вход в команду</h2>
      <p>Права доступа определяются учётной записью сотрудника.</p>
      <Form
        fields={[
          ["username", "Логин"],
          ["password", "Пароль", "password"],
        ]}
        label="Войти"
        send={async (v) => {
          const { data: pair, response } = await (
            api.POST("/api/token/", {
              body: { username: v.username, password: v.password },
            })
          );
          if (!pair) throw new Problem({detail: [
            response.status === 401 ? "Неверный логин или пароль" : "Не удалось войти. Повторите позже."
          ]});
          logout();
          sessionStorage.access = pair.access;
          sessionStorage.refresh = pair.refresh;
          try {
            const user = await guard();
            await nav("/" + user.role, { replace: true });
          } catch {
            logout();
            throw new Problem({detail: ["Не удалось открыть профиль. Проверьте подключение и назначение роли."]});
          }
        }}
      />
      </div>
    </main>
  );
}
function Shell() {
  const user = useLoaderData<Awaited<ReturnType<typeof guard>>>();
  return (
    <main>
      <header>
        <b>◈ Контур найма</b>
        <div className="identity"><strong>{profiles[user.role]?.[0]}</strong> · {user.username}</div>
        <button
          onClick={() => {
            localStorage.theme = document.documentElement.dataset.theme =
              (matchMedia("(prefers-color-scheme:dark)").matches &&
                !localStorage.theme) ||
              localStorage.theme === "dark"
                ? "light"
                : "dark";
          }}
        >
          Сменить тему
        </button>
        <button
          onClick={() => {
            logout();
            location.replace("/login");
          }}
        >
          Выйти
        </button>
      </header>
      <p className="mission">{profiles[user.role]?.[1]}</p>
      <Outlet />
    </main>
  );
}
function Failure() {
  return (
    <main>
      Не удалось открыть раздел. <a href="/">Повторить</a> ·{" "}
      <a href="/login">Войти</a>
    </main>
  );
}
const router = createBrowserRouter([
  { path: "/login", Component: Login },
  {
    path: "/denied",
    element: (
      <main>
        Нет доступа · <Link to="/">К своей роли</Link>
      </main>
    ),
  },
  {
    path: "/",
    loader: () => guard(),
    Component: Shell,
    ErrorBoundary: Failure,
    children: [
      { index: true, loader: async () => redirect("/" + (await guard()).role) },
      ...["recruiter", "lead", "interviewer", "admin"].map((role) => ({
        path: role,
        loader: async ({ request }: { request: Request }) => {
          await guard(role);
          if (["lead", "recruiter"].includes(role))
            await qc.prefetchQuery(board(new URL(request.url).searchParams));
          return role;
        },
        lazy: () => import("./workspace"),
      })),
    ],
  },
]);
document.documentElement.dataset.theme = localStorage.theme || "";
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={qc}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
