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
import { api, result, qc, guard, logout, board } from "./api";
import { Form } from "./forms";
import "./style.css";

function Login() {
  const nav = useNavigate();
  return (
    <main className="login">
      <header>◈ Контур найма</header>
      <h1>Вход в команду</h1>
      <Form
        fields={[
          ["username", "Логин"],
          ["password", "Пароль", "password"],
        ]}
        label="Войти"
        send={async (v) => {
          const pair = await result(
            api.POST("/api/token/", {
              body: { username: v.username, password: v.password },
            }),
          );
          logout();
          sessionStorage.access = pair.access;
          sessionStorage.refresh = pair.refresh;
          await nav("/");
        }}
      />
    </main>
  );
}
function Shell() {
  const user = useLoaderData<Awaited<ReturnType<typeof guard>>>();
  return (
    <main>
      <header>
        <b>◈ Контур найма</b>
        <span>{user.username}</span>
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
            location.assign("/login");
          }}
        >
          Выйти
        </button>
      </header>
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
