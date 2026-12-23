import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, result, collectPages, me } from "./api";
import "./agenda.css";

type Task = { day: string; time: string; text: string; done: boolean };
function shift(day: Date, n: number) {
  const d = new Date(day);
  d.setDate(day.getDate() + n);
  return d;
}
const key = (d: Date) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
const time = (s: string) =>
  new Date(s).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" });
const sample: Record<string, string[]> = {
  recruiter: ["Разобрать новые отклики", "Согласовать время интервью"],
  lead: ["Проверить результаты интервью", "Обсудить условия оффера"],
  admin: ["Проверить журнал действий", "Подготовить сводку"],
  interviewer: ["Подготовить вопросы", "Проверить оценки"],
};

export default function Agenda({ role }: { role: string }) {
  const { data: user } = useQuery(me);
  const meetings = useQuery({
    queryKey: ["hr", "meetings"],
    enabled: role !== "admin",
    queryFn: () =>
      collectPages((page) =>
        result(api.GET("/api/interviews/", { params: { query: { page } } })),
      ),
  });
  const now = new Date();
  const [selected, pick] = useState(now);
  const [hover, inspect] = useState<Date>();
  const [editing, edit] = useState(false);
  const day = hover ?? selected;
  const start = shift(selected, -((selected.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => shift(start, i));
  const storage = "agenda." + role + "." + user?.id;
  const [tasks, setTasks] = useState<Task[]>(() => {
    const saved = sessionStorage.getItem(storage);
    if (saved) return JSON.parse(saved);
    return import.meta.env.MODE === "demo"
      ? sample[role].map((text, i) => ({
          text,
          day: key(shift(now, i * 2)),
          time: i ? "10:30" : "14:00",
          done: false,
        }))
      : [];
  });
  function save(next: Task[]) {
    sessionStorage.setItem(storage, JSON.stringify(next));
    setTasks(next);
  }
  const entries = (d: Date) =>
    role === "admin"
      ? []
      : (meetings.data?.results ?? [])
          .filter((m) => key(new Date(m.start)) === key(d))
          .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const todo = (d: Date) =>
    tasks
      .filter((t) => t.day === key(d))
      .sort((a, b) => a.time.localeCompare(b.time));
  const label = (d: Date) =>
    d.toLocaleDateString("ru", { day: "numeric", month: "long" });
  const choose = (date: Date) => {
    pick(date);
    inspect(undefined);
    edit(false);
  };
  const weekMeetings = days.reduce((n, d) => n + entries(d).length, 0);
  const left = days.reduce(
    (n, d) => n + todo(d).filter((t) => !t.done).length,
    0,
  );
  const upcoming = [
    ...(role === "admin" ? [] : (meetings.data?.results ?? [])).map((m) => ({
      when: new Date(m.start),
      text: m.name,
      meeting: true,
    })),
    ...tasks
      .filter((t) => !t.done)
      .map((t) => {
        const [y, m, d] = t.day.split("-").map(Number);
        const [h, min] = t.time.split(":").map(Number);
        return {
          when: new Date(y, m - 1, d, h, min),
          text: t.text,
          meeting: false,
        };
      }),
  ]
    .filter((item) => item.when >= now)
    .sort((a, b) => a.when.getTime() - b.when.getTime())
    .slice(0, 3);
  return (
    <>
      <section className="agenda" aria-label="План недели">
        <div className="agHead">
          <h2>План недели</h2>
          <strong>
            {label(start)} — {label(days[6])} · {days[6].getFullYear()}
          </strong>
          <small>
            {role !== "admin" && <>Встреч · {weekMeetings}　</>}Открытых задач ·{" "}
            {left}
          </small>
          <div>
            <button
              aria-label="Предыдущая неделя"
              onClick={() => choose(shift(selected, -7))}
            >
              ‹
            </button>
            <button onClick={() => choose(now)}>Сегодня</button>
            <button
              aria-label="Следующая неделя"
              onClick={() => choose(shift(selected, 7))}
            >
              ›
            </button>
          </div>
        </div>
        <div className="week" onMouseLeave={() => inspect(undefined)}>
          {days.map((d) => {
            const list = entries(d),
              plan = todo(d);
            return (
              <button
                key={key(d)}
                aria-label={
                  label(d) +
                  ", встреч " +
                  list.length +
                  ", задач " +
                  plan.length
                }
                aria-pressed={key(selected) === key(d)}
                aria-current={key(now) === key(d) ? "date" : undefined}
                onMouseEnter={() => !editing && inspect(d)}
                onFocus={() => !editing && inspect(d)}
                onBlur={() => inspect(undefined)}
                onClick={() => choose(d)}
              >
                <span>{d.toLocaleDateString("ru", { weekday: "short" })}</span>{" "}
                <b>{d.getDate()}</b>
                <div>
                  {list.length > 0 && (
                    <em className="meeting">{list.length}</em>
                  )}
                  {plan.length > 0 && <em>{plan.length}</em>}
                </div>
                <aside className="slots">
                  {list.slice(0, 2).map((m) => (
                    <span className="slotMeet" key={m.id}>
                      {time(m.start)} · {m.name}
                    </span>
                  ))}
                  {plan.slice(0, Math.max(0, 2 - list.length)).map((t, i) => (
                    <span key={i} className={t.done ? "slotDone" : ""}>
                      {t.time} · {t.text}
                    </span>
                  ))}
                  {list.length + plan.length > 2 && (
                    <small>+{list.length + plan.length - 2}</small>
                  )}
                </aside>
              </button>
            );
          })}
        </div>
        <div className="agHead">
          <strong>{label(day)}</strong>
          <small>
            <i className="meeting" /> Встречи　
            <i /> Задачи
          </small>
          <button
            onClick={() => {
              choose(day);
              edit(!editing);
            }}
          >
            {editing ? "Отмена" : "＋ Задача"}
          </button>
        </div>
        {editing && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const text = String(fd.get("task")).trim();
              if (!text) return;
              save([
                ...tasks,
                {
                  day: key(selected),
                  time: String(fd.get("time")),
                  text,
                  done: false,
                },
              ]);
              edit(false);
            }}
          >
            <input
              aria-label="Время задачи"
              required
              type="time"
              name="time"
              defaultValue="10:00"
            />
            <input
              required
              name="task"
              placeholder="Название задачи"
              aria-label="Название задачи"
              maxLength={100}
            />
            <button>Добавить задачу</button>
            <small>Личные задачи сохраняются в этой вкладке.</small>
          </form>
        )}
        <div className="schedule" aria-live="polite">
          {role !== "admin" && meetings.isPending && (
            <small>Загрузка встреч…</small>
          )}
          {meetings.error && (
            <button onClick={() => meetings.refetch()}>
              Повторить загрузку встреч
            </button>
          )}
          {entries(day).map((m) => (
            <div key={m.id}>
              <i className="meeting" />
              <b>
                {time(m.start)}–{time(m.end)}
              </b>{" "}
              {m.name} · {m.person}
            </div>
          ))}
          {todo(day).map((t) => (
            <div key={tasks.indexOf(t)}>
              <i />
              <b>{t.time}</b>
              <label>
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() =>
                    save(
                      tasks.map((v) => (v === t ? { ...v, done: !v.done } : v)),
                    )
                  }
                />
                {t.done ? <s>{t.text}</s> : t.text}
              </label>
              <button
                aria-label={"Удалить задачу " + t.text}
                onClick={() => save(tasks.filter((v) => v !== t))}
              >
                ×
              </button>
            </div>
          ))}
          {!entries(day).length && !todo(day).length && (
            <small>На этот день ничего не запланировано</small>
          )}
        </div>
      </section>
      {!!upcoming.length && (
        <section className="nextUp">
          <h2>Ближайшие события</h2>
          <div>
            {upcoming.map((item, i) => (
              <button key={i} onClick={() => choose(item.when)}>
                <span className={item.meeting ? "nextMeeting" : ""}>
                  {item.meeting ? "Интервью" : "Задача"}
                </span>
                <strong>{item.text}</strong>
                <small>
                  {label(item.when)} · {time(item.when.toISOString())}
                </small>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
