import { useRef } from "react";
import { useLoaderData, useSearchParams } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  collectPages,
  api,
  board,
  labels,
  stages,
  params,
  qc,
  result,
  type Stage,
  type S,
} from "./api";
import { Form } from "./forms";
function Portrait() {
  return (
    <span className="portrait" role="img" aria-label="Фото отсутствует">
      <svg
        viewBox="0 0 32 32"
        width="32"
        height="32"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      >
        <circle cx="16" cy="10" r="5" />
        <path d="M6 27v-1a10 9 0 0 1 20 0v1" />
      </svg>
    </span>
  );
}

export function Component() {
  const searchBox = useRef<HTMLInputElement>(null);
  const role = useLoaderData<string>();
  const recruiter = role === "recruiter",
    audit = role === "admin",
    panel = role === "interviewer";
  const [q, set] = useSearchParams();
  const change = (k: string, v: string) =>
    set(
      (old) => {
        old.delete("page");
        if (v) old.set(k, v);
        else old.delete(k);
        return old;
      },
      { replace: true },
    );
  const key = board(q);
  const apps = useQuery({ ...key, enabled: !audit && !panel });
  const vacancies = useQuery({
    queryKey: ["hr", "vacancies"],
    queryFn: () =>
      collectPages((page) =>
        result(api.GET("/api/vacancies/", { params: { query: { page } } })),
      ),
    enabled: !audit && !panel,
  });
  const candidates = useQuery({
    queryKey: ["hr", "candidates"],
    queryFn: () =>
      collectPages((page) =>
        result(api.GET("/api/candidates/", { params: { query: { page } } })),
      ),
    enabled: !audit,
  });
  const { search, page, ordering } = params(q);
  const events = useQuery({
    queryKey: ["hr", "events", params(q)],
    queryFn: () =>
      result(
        api.GET("/api/audit/", {
          params: { query: { search, page, ordering } },
        }),
      ),
    enabled: audit,
  });
  const cardsByStage = stages
    .map((stage) => ({
      stage,
      cards: apps.data?.results.filter((a) => a.stage === stage) ?? [],
    }))
    .filter((group) => !params(q).stage || group.stage === params(q).stage);
  const rows =
    1 + Math.max(0, ...cardsByStage.map((group) => group.cards.length));
  const primary = audit ? events : panel ? candidates : apps;
  const move = useMutation({
    mutationFn: ({ id, stage }: { id: number; stage: Stage }) =>
      result(
        api.POST("/api/applications/{id}/transition/", {
          params: { path: { id } },
          body: { stage },
        }),
      ),
    onMutate: async ({ id, stage }) => {
      await qc.cancelQueries({ queryKey: key.queryKey });
      const prev = qc.getQueryData(key.queryKey);
      qc.setQueryData(
        key.queryKey,
        (old) =>
          old && {
            ...old,
            results: old.results.map((a) =>
              a.id === id ? { ...a, stage, allowed_transitions: [] } : a,
            ),
          },
      );
      return prev;
    },
    onError: (_e, _v, old) => qc.setQueryData(key.queryKey, old),
    onSettled: () => qc.invalidateQueries({ queryKey: ["hr"] }),
  });
  const file = useMutation({
    mutationFn: async ({ id, f }: { id: number; f: File }) => {
      const body = new FormData();
      body.append("file", f);
      await result(
        api.POST("/api/candidates/{id}/resumes/", {
          params: { path: { id } },
          body: { file: f.name },
          bodySerializer: () => body,
        }),
      );
      await candidates.refetch();
    },
  });
  const download = useMutation({
    mutationFn: async (id: number) => {
      const blob = await result(
        api.GET("/api/resumes/{id}/", {
          params: { path: { id } },
          parseAs: "blob",
        }),
      );
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "resume.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },
  });
  const jobs = vacancies.data?.results || [],
    people = candidates.data?.results || [];
  return (
    <>
      <h1>
        {audit ? "Журнал действий" : panel ? "Мои интервью" : "Доска откликов"}
      </h1>
      {apps.data && !panel && !audit && (
        <nav className="summary" aria-label="Быстрые фильтры">
          <button aria-pressed={!params(q).stage} onClick={() => change("stage", "")}>Все этапы</button>
          {stages.map(stage => (
            <button key={stage} aria-pressed={params(q).stage === stage}
              onClick={() => change("stage", stage)}>{labels[stage]}</button>
          ))}
        </nav>
      )}
      {recruiter && (
        <details>
          <summary>＋ Вакансия, кандидат или отклик</summary>
          <Form
            label="Открыть вакансию"
            fields={[["title", "Вакансия"]]}
            send={(v) =>
              result(api.POST("/api/vacancies/", { body: { title: v.title } }))
            }
          />
          <Form
            label="Добавить кандидата"
            fields={[
              ["name", "Имя"],
              ["email", "Почта", "email"],
            ]}
            send={(v) =>
              result(
                api.POST("/api/candidates/", {
                  body: { name: v.name, email: v.email },
                }),
              )
            }
          />
          <Form
            label="Создать отклик"
            fields={[
              ["vacancy", "Позиция", "", jobs.map((j) => [j.id, j.title])],
              ["candidate", "Кандидат", "", people.map((p) => [p.id, p.name])],
            ]}
            send={(v) =>
              result(
                api.POST("/api/applications/", {
                  body: { vacancy: +v.vacancy, candidate: +v.candidate },
                }),
              )
            }
          />
        </details>
      )}
      {!panel && (
        <section className="filters">
          <input
            ref={searchBox}
            aria-label="Поиск"
            placeholder="Поиск…"
            defaultValue={search}
            onChange={(e) => {
              const el = e.currentTarget;
              clearTimeout(Number(el.dataset.timer));
              el.dataset.timer = String(
                window.setTimeout(() => change("search", el.value), 350),
              );
            }}
          />
          {!audit && (
            <>
              <select
                aria-label="Вакансия"
                value={q.get("vacancy") || ""}
                onChange={(e) => change("vacancy", e.target.value)}
              >
                <option value="">Все вакансии</option>
                {jobs.map((j) => (
                  <option value={j.id} key={j.id}>
                    {j.title}
                  </option>
                ))}
              </select>
            </>
          )}
          <select
            aria-label="Порядок"
            value={ordering}
            onChange={(e) => change("ordering", e.target.value)}
          >
            <option value="-id">Сначала новые</option>
            <option value="id">Сначала ранние</option>
          </select>
          {q.size > 0 && (
            <button
              onClick={() => {
                const field = searchBox.current;
                if (field) {
                  clearTimeout(Number(field.dataset.timer));
                  field.value = "";
                }
                set({});
              }}
            >
              Сбросить всё
            </button>
          )}
        </section>
      )}
      {primary.isPending ? (
        <div className="skeleton">Загрузка…</div>
      ) : primary.error ? (
        <button onClick={() => primary.refetch()}>Ошибка. Повторить</button>
      ) : !primary.data.count ? (
        <p>Нет записей</p>
      ) : null}
      {move.error && <p role="alert">{move.error.message}</p>}
      {apps.data && (
        <div className="board">
          {cardsByStage.map(({ stage: s, cards: list }) => {
            return (
              <section
                key={s}
                data-stage={s}
                style={{
                  gridRow: cardsByStage.length > 1 ? `span ${rows}` : undefined,
                }}
              >
                <h2>
                  {labels[s]} <span>{list.length}</span>
                </h2>
                {list.map((a) => (
                  <article key={a.id}>
                    <div className="person">
                      <Portrait />
                      <div>
                        <strong>{a.name}</strong>
                        <p>{a.title}</p>
                      </div>
                    </div>
                    <div className="card-actions">
                      {!a.allowed_transitions.length && (
                        <span className="stage-note">
                          {s === "hired"
                            ? "Найм завершён"
                            : s === "rejected"
                              ? "Отклик закрыт"
                              : s === "interview"
                                ? "Решение руководителя"
                                : "У рекрутера"}
                        </span>
                      )}
                      {a.allowed_transitions.map((t) => (
                        <button
                          disabled={move.isPending}
                          key={t}
                          data-action={t}
                          onClick={() =>
                            move.mutate({ id: a.id, stage: t as Stage })
                          }
                        >
                          {labels[t as Stage]}
                        </button>
                      ))}
                    </div>
                    <details>
                      <summary>История</summary>
                      {!a.history.length && <p>Переходов пока нет</p>}
                      {a.history.map((h) => (
                        <p key={h.created}>
                          {h.actor} · {labels[h.after]} ·{" "}
                          {new Date(h.created).toLocaleString("ru")}
                        </p>
                      ))}
                    </details>
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      )}
      {events.data?.results.map((e) => (
        <article key={e.id}>
          {new Date(e.created).toLocaleString("ru")} · {e.actor} · {e.target} ·{" "}
          {e.action}
        </article>
      ))}
      {!panel && (
        <nav>
          <button
            disabled={!primary.data?.previous}
            onClick={() => change("page", String(page - 1))}
          >
            Назад
          </button>{" "}
          {page}{" "}
          <button
            disabled={!primary.data?.next}
            onClick={() => change("page", String(page + 1))}
          >
            Вперёд
          </button>
        </nav>
      )}
      {!audit && (
        <>
          <Calendar
            recruiter={recruiter}
            panel={panel}
            apps={apps.data?.results || []}
          />
          <details>
            <summary>Кандидаты и резюме</summary>
            <p role="alert">{file.error?.message || download.error?.message}</p>
            {people.map((p) => (
              <article key={p.id}>
                <div className="person">
                  <Portrait />
                  <div>
                    <strong>{p.name}</strong>
                    <p>{p.email}</p>
                  </div>
                </div>
                {recruiter && (
                  <label>
                    PDF до 5 МБ
                    <input
                      type="file"
                      accept=".pdf"
                      disabled={file.isPending}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) file.mutate({ id: p.id, f });
                      }}
                    />
                  </label>
                )}
                {p.resumes.map((id) => (
                  <button key={id} onClick={() => download.mutate(id)}>
                    Резюме №{id}
                  </button>
                ))}
              </article>
            ))}
          </details>
        </>
      )}
    </>
  );
}
function Calendar({
  recruiter,
  panel,
  apps,
}: {
  recruiter: boolean;
  panel: boolean;
  apps: S["ApplicationData"][];
}) {
  const meetings = useQuery({
    queryKey: ["hr", "meetings"],
    queryFn: () =>
      collectPages((page) =>
        result(api.GET("/api/interviews/", { params: { query: { page } } })),
      ),
  });
  const staff = useQuery({
    queryKey: ["hr", "staff"],
    queryFn: () =>
      collectPages((page) =>
        result(api.GET("/api/people/", { params: { query: { page } } })),
      ),
    enabled: recruiter,
  });
  return (
    <section>
      <h2>Календарь интервью</h2>
      {recruiter && (
        <Form
          label="Назначить интервью"
          fields={[
            [
              "application",
              "На этапе интервью",
              "",
              apps
                .filter((a) => a.stage === "interview")
                .map((a) => [a.id, a.name + " · " + a.title]),
            ],
            [
              "interviewer",
              "Интервьюер",
              "",
              staff.data?.results.map((x) => [x.id, x.username]) || [],
            ],
            ["start", "Начало", "datetime-local"],
            ["end", "Конец", "datetime-local"],
          ]}
          send={(v) =>
            result(
              api.POST("/api/interviews/", {
                body: {
                  application: +v.application,
                  interviewer: +v.interviewer,
                  start: new Date(v.start).toISOString(),
                  end: new Date(v.end).toISOString(),
                },
              }),
            )
          }
        />
      )}
      {meetings.data?.results.map((m) => (
        <article key={m.id}>
          <div className="person">
            <Portrait />
            <div>
              <strong>{m.name}</strong>
              <p>Интервьюер · {m.person}</p>
            </div>
          </div>
          {new Date(m.start).toLocaleString("ru")} —{" "}
          {new Date(m.end).toLocaleString("ru")}
          {m.assessment && (
            <p>
              {m.assessment.score}/5 · {m.assessment.comment}
            </p>
          )}
          {panel && (
            <Form
              label="Сохранить оценку"
              fields={[
                ["score", "Оценка", "number"],
                ["comment", "Комментарий"],
              ]}
              send={(v) =>
                result(
                  api.POST("/api/interviews/{id}/assessment/", {
                    params: { path: { id: m.id } },
                    body: { score: +v.score, comment: v.comment },
                  }),
                )
              }
            />
          )}
        </article>
      ))}
    </section>
  );
}
