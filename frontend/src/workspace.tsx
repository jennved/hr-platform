import Dashboard, { Icon } from "./Dashboard";
import Agenda from "./Agenda";
import { useRef, useState, useEffect } from "react";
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
  const [resume, preview] = useState<S["CandidateData"]>();
  const [term, find] = useState("");
  const menus = audit
    ? [
        ["audit", "Журнал действий"],
        ["stats", "Сводка по сотрудникам"],
      ]
    : [
        ...(panel
          ? []
          : [
              ["board", "Доска откликов"],
              ["jobs", "Вакансии"],
            ]),
        ["calendar", panel ? "Мои интервью" : "Календарь интервью"],
        ...(panel
          ? [
              ["pending", "Без оценки"],
              ["reviewed", "Оценённые"],
            ]
          : []),
        ["people", "Кандидаты и резюме"],
      ];
  menus.unshift(["overview", "Обзор"]);
  const [view, title] = menus.find(([id]) => id === q.get("view")) ?? menus[0];
  const boardView = view === "board";
  const calendar = ["calendar", "pending", "reviewed"].includes(view);
  const related = useQuery({
    queryKey: ["hr", "applications", "all"],
    enabled: !panel && !audit && !boardView,
    queryFn: () =>
      collectPages((page) =>
        result(api.GET("/api/applications/", { params: { query: { page } } })),
      ),
  });
  const allEvents = useQuery({
    queryKey: ["hr", "audit", "all"],
    enabled: audit && (view === "stats" || view === "overview"),
    queryFn: () =>
      collectPages((page) =>
        result(api.GET("/api/audit/", { params: { query: { page } } })),
      ),
  });
  const records = related.data?.results ?? [];
  const stats = new Map<string, number>();
  for (const e of allEvents.data?.results ?? [])
    stats.set(e.actor, (stats.get(e.actor) ?? 0) + 1);
  const open = (id: string) => {
    find("");
    set({ view: id });
  };
  const jobs = vacancies.data?.results || [],
    people = candidates.data?.results || [];
  const matches = people.filter((p) =>
    (p.name + " " + p.email).toLowerCase().includes(term.trim().toLowerCase()),
  );
  return (
    <div className="desk">
      <nav className="rail" aria-label="Рабочее место">
        <small>
          {audit ? "Контроль" : panel ? "Собеседования" : "Подбор персонала"}
        </small>
        {menus.map(([id, text]) => (
          <button
            key={id}
            className={["pending", "reviewed"].includes(id) ? "child" : ""}
            aria-current={view === id ? "page" : undefined}
            onClick={() => open(id)}
          >
            <Icon id={id} />
            {text}
          </button>
        ))}
        {!panel && !audit && (
          <>
            <small>{recruiter ? "Мои вакансии" : "Вакансии команды"}</small>
            {jobs.slice(0, 5).map((j) => (
              <button
                key={j.id}
                className="child"
                aria-current={
                  boardView && Number(q.get("vacancy")) === j.id
                    ? "true"
                    : undefined
                }
                onClick={() => set({ view: "board", vacancy: String(j.id) })}
              >
                {j.title}
              </button>
            ))}
          </>
        )}
      </nav>
      <div className="content">
        <div className="sectionTitle">
          <h1>{title}</h1>
          {view === "overview" && (
            <span>
              {new Date().toLocaleDateString("ru", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </span>
          )}
        </div>
        {view === "overview" &&
          ((
            audit
              ? allEvents.isPending
              : candidates.isPending || (!panel && related.isPending)
          ) ? (
            <p>Загрузка показателей…</p>
          ) : (
            <Dashboard
              role={role}
              records={records}
              jobs={jobs.filter((j) => j.active).length}
              people={people.length}
              events={allEvents.data?.results ?? []}
            />
          ))}
        {(view === "overview" || view === "calendar") && <Agenda role={role} />}
        {view === "jobs" && (
          <div className="directory">
            {jobs.map((j) => (
              <article key={j.id}>
                <span
                  className="chip"
                  data-stage={j.active ? "hired" : "rejected"}
                >
                  {j.active ? "Открыта" : "Закрыта"}
                </span>
                <h2>{j.title}</h2>
                <p>
                  Откликов · {records.filter((a) => a.vacancy === j.id).length}
                </p>
                <button
                  onClick={() => set({ view: "board", vacancy: String(j.id) })}
                >
                  К откликам
                </button>
              </article>
            ))}
            {!jobs.length && !vacancies.isPending && <p>Нет вакансий</p>}
          </div>
        )}
        {view === "stats" && (
          <div className="directory">
            {Array.from(stats, ([actor, n]) => (
              <article key={actor}>
                <strong>{actor}</strong>
                <p>Действий · {n}</p>
                <button onClick={() => set({ view: "audit", search: actor })}>
                  Открыть журнал
                </button>
              </article>
            ))}
            {allEvents.data && !stats.size && <p>Нет событий</p>}
          </div>
        )}
        {((view === "stats" && allEvents.isPending) ||
          (view === "jobs" && vacancies.isPending) ||
          related.isFetching) && <p>Загрузка…</p>}
        {(related.error ||
          vacancies.error ||
          candidates.error ||
          allEvents.error) && (
          <p role="alert">
            Часть данных недоступна.{" "}
            <button onClick={() => qc.invalidateQueries({ queryKey: ["hr"] })}>
              Повторить
            </button>
          </p>
        )}
        {boardView && (
          <>
            {apps.data && !panel && !audit && (
              <nav className="summary" aria-label="Быстрые фильтры">
                <button
                  aria-pressed={!params(q).stage}
                  onClick={() => change("stage", "")}
                >
                  Все этапы
                </button>
                {stages.map((stage) => (
                  <button
                    key={stage}
                    aria-pressed={params(q).stage === stage}
                    onClick={() => change("stage", stage)}
                  >
                    {labels[stage]}
                  </button>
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
                    result(
                      api.POST("/api/vacancies/", { body: { title: v.title } }),
                    )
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
                    [
                      "vacancy",
                      "Позиция",
                      "",
                      jobs.map((j) => [j.id, j.title]),
                    ],
                    [
                      "candidate",
                      "Кандидат",
                      "",
                      people.map((p) => [p.id, p.name]),
                    ],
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
          </>
        )}
        {(boardView || view === "audit") && (
          <>
            <section className="filters" key={view}>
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
              {q.size > Number(q.has("view")) && (
                <button
                  onClick={() => {
                    const field = searchBox.current;
                    if (field) {
                      clearTimeout(Number(field.dataset.timer));
                      field.value = "";
                    }
                    set({ view });
                  }}
                >
                  Сбросить всё
                </button>
              )}
            </section>
            {primary.isPending ? (
              <div className="skeleton">Загрузка…</div>
            ) : primary.error ? (
              <button onClick={() => primary.refetch()}>
                Ошибка. Повторить
              </button>
            ) : !primary.data.count ? (
              <p>Нет записей</p>
            ) : null}
            {move.error && <p role="alert">{move.error.message}</p>}
            {boardView && apps.data && (
              <div className="board">
                {cardsByStage.map(({ stage: s, cards: list }) => {
                  return (
                    <section
                      key={s}
                      data-stage={s}
                      style={{
                        gridRow:
                          cardsByStage.length > 1 ? `span ${rows}` : undefined,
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
                          <button
                            className="resume"
                            disabled={!people.some((p) => p.id === a.candidate)}
                            onClick={() =>
                              preview(people.find((p) => p.id === a.candidate))
                            }
                          >
                            Просмотреть резюме
                          </button>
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
                {new Date(e.created).toLocaleString("ru")} · {e.actor} ·{" "}
                {e.target} · {e.action}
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
          </>
        )}
        {calendar && (
          <Calendar
            mode={view}
            recruiter={recruiter}
            panel={panel}
            apps={records}
          />
        )}
        {view === "people" && (
          <>
            <div className="filters">
              <input
                type="search"
                placeholder="Имя или почта"
                aria-label="Поиск кандидатов"
                value={term}
                onChange={(e) => find(e.target.value)}
              />
              <strong>Найдено · {matches.length}</strong>
            </div>
            {candidates.isPending && <p>Загрузка…</p>}
            {file.error && <p role="alert">{file.error.message}</p>}
            <div className="directory">
              {matches.map((p) => (
                <article key={p.id}>
                  <div className="person">
                    <Portrait />
                    <div>
                      <strong>{p.name}</strong>
                      <p>{p.email}</p>
                    </div>
                  </div>
                  {records
                    .filter((a) => a.candidate === p.id)
                    .map((a) => (
                      <p key={a.id}>
                        <span className="chip" data-stage={a.stage}>
                          {labels[a.stage]}
                        </span>{" "}
                        {a.title}
                      </p>
                    ))}
                  <button className="resume" onClick={() => preview(p)}>
                    Просмотреть резюме
                  </button>
                </article>
              ))}
            </div>
          </>
        )}
        {resume && (
          <Resume
            person={people.find((p) => p.id === resume.id) ?? resume}
            close={() => preview(undefined)}
            upload={
              recruiter && import.meta.env.MODE !== "demo"
                ? (f) => file.mutate({ id: resume.id, f })
                : undefined
            }
            busy={file.isPending}
            error={
              file.variables?.id === resume.id ? file.error?.message : undefined
            }
          />
        )}
      </div>
    </div>
  );
}

function Resume({
  person,
  close,
  upload,
  busy,
  error,
}: {
  person: S["CandidateData"];
  close: () => void;
  upload?: (file: File) => void;
  busy: boolean;
  error?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<number>();
  const id = selected ?? person.resumes.at(-1);
  const [url, setUrl] = useState("");
  const pdf = useQuery({
    queryKey: ["hr", "resume", id],
    enabled: !!id,
    gcTime: 0,
    queryFn: () =>
      result(
        api.GET("/api/resumes/{id}/", {
          params: { path: { id: id! } },
          parseAs: "blob",
        }),
      ),
  });
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    if (!pdf.data) {
      setUrl("");
      return;
    }
    const link = URL.createObjectURL(
      new Blob([pdf.data], { type: "application/pdf" }),
    );
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [pdf.data]);
  const mock = import.meta.env.MODE === "demo" && person.id <= 8;
  return (
    <dialog ref={ref} aria-label="Резюме" onClose={close}>
      <header>
        <b>Резюме</b>
        <button onClick={() => ref.current?.close()}>Закрыть</button>
      </header>
      <div className="person">
        <Portrait />
        <div>
          <strong>{person.name}</strong>
          <p>{person.email}</p>
        </div>
      </div>
      {mock ? (
        <>
          <h2>{person.id <= 6 ? "UX-дизайнер" : "Системный аналитик"}</h2>
          <p>Опыт работы · {2 + (person.id % 3)} года</p>
          <h3>Навыки</h3>
          <p>
            {person.id <= 6
              ? "Figma, прототипирование, дизайн-системы"
              : "SQL, BPMN, OpenAPI"}
          </p>
          <h3>Последний проект</h3>
          <p>
            {person.id <= 6
              ? "Разработка интерфейса личного кабинета и тестирование прототипов."
              : "Описание требований и проектирование API для сервиса заказов."}
          </p>
          <small>Демонстрационное резюме · вымышленные данные</small>
        </>
      ) : !id ? (
        <p>PDF пока не загружен.</p>
      ) : (
        <>
          {person.resumes.map((n) => (
            <button key={n} aria-pressed={id === n} onClick={() => select(n)}>
              PDF №{n}
            </button>
          ))}
          {pdf.isPending ? (
            <p>Загрузка документа…</p>
          ) : pdf.error ? (
            <p role="alert">
              Не удалось открыть PDF.{" "}
              <button onClick={() => pdf.refetch()}>Повторить</button>
            </p>
          ) : (
            url && (
              <>
                <iframe title="Просмотр PDF" src={url} />
                <a href={url} download="resume.pdf">
                  Скачать PDF
                </a>
              </>
            )
          )}
        </>
      )}
      {upload && (
        <label>
          Загрузить PDF до 5 МБ
          <input
            type="file"
            accept=".pdf"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                select(undefined);
                upload(f);
              }
              e.target.value = "";
            }}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
function Calendar({
  mode,
  recruiter,
  panel,
  apps,
}: {
  mode: string;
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
  const list = meetings.data?.results.filter(
    (m) =>
      mode === "calendar" || Boolean(m.assessment) === (mode === "reviewed"),
  );
  return (
    <section>
      {meetings.isPending && <p>Загрузка…</p>}
      {meetings.error && (
        <button onClick={() => meetings.refetch()}>Ошибка. Повторить</button>
      )}
      {list?.length === 0 && <p>Нет интервью</p>}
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
      {list?.map((m) => (
        <article key={m.id}>
          <div className="person">
            <Portrait />
            <div>
              <strong>{m.name}</strong>
              <span
                className="chip"
                data-stage={m.assessment ? "hired" : "interview"}
              >
                {m.assessment ? "Оценено" : "Без оценки"}
              </span>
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
