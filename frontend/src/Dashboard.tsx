import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { api, collectPages, result, labels, stages, type S } from "./api";
import "./dashboard.css";

const paths: Record<string, string> = {
  overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  board: "M3 4h18v16H3z M9 4v16 M15 4v16",
  jobs: "M3 7h18v13H3z M8 7V4h8v3 M3 12q9 4 18 0 M12 12v4",
  people:
    "M15 21v-2a6 6 0 0 0-12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 4 0 8 M17 15q5 1 4 6",
  calendar: "M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4 M7 14h2 M12 14h2 M7 17h2",
  audit: "M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4",
  stats: "M3 3v18h18 M8 16v-5 M13 16V6 M18 16V9",
  reviewed: "M4 13l5 5L20 6",
  pending: "M12 3a9 9 0 1 1-.01 0 M12 7v5l3 2",
};
export function Icon({ id }: { id: string }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[id]} />
    </svg>
  );
}
type Point = [string, number, string, string?];
const palette = ["#6861de", "#3caa98", "#e9aa4a", "#dc738a"];
export default function Dashboard({
  role,
  records,
  people,
  jobs,
  events,
}: {
  role: string;
  records: S["ApplicationData"][];
  people: number;
  jobs: number;
  events: { actor: string; created: string; action: string }[];
}) {
  const [, set] = useSearchParams();
  const admin = role === "admin",
    panel = role === "interviewer";
  const meetings = useQuery({
    queryKey: ["hr", "meetings"],
    enabled: !admin,
    queryFn: () =>
      collectPages((page) =>
        result(api.GET("/api/interviews/", { params: { query: { page } } })),
      ),
  });
  const list = meetings.data?.results ?? [];
  const scored = list.filter((m) => m.assessment).length;
  const counts = stages.map((s) => records.filter((a) => a.stage === s).length);
  const actors = new Set(events.map((e) => e.actor));
  const today = new Date();
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(today.getDate() + i - (admin ? 6 : 0));
    return d;
  });
  const active = records.length - counts[4] - counts[5];
  const points: Point[] = admin
    ? [
        ["Всего событий", events.length, "audit"],
        ["Сотрудники", actors.size, "stats"],
        ["Виды действий", new Set(events.map((e) => e.action)).size, "audit"],
        [
          "Сегодня",
          events.filter(
            (e) => new Date(e.created).toDateString() === today.toDateString(),
          ).length,
          "audit",
        ],
      ]
    : panel
      ? [
          ["Мои интервью", list.length, "calendar"],
          ["Без оценки", list.length - scored, "pending"],
          ["Оценённые", scored, "reviewed"],
          ["Кандидаты", people, "people"],
        ]
      : [
          ["Открытые вакансии", jobs, "jobs"],
          ["Кандидаты", people, "people"],
          ["Отклики", records.length, "board"],
          [
            "Назначено встреч",
            list.filter((m) => Date.parse(m.end) >= Date.now()).length,
            "calendar",
          ],
        ];
  const bars: Point[] =
    panel || admin
      ? dates.map((d) => [
          d.toLocaleDateString("ru", { day: "numeric", month: "numeric" }),
          (admin
            ? events.map((e) => e.created)
            : list.map((m) => m.start)
          ).filter((date) => new Date(date).toDateString() === d.toDateString())
            .length,
          admin ? "audit" : "calendar",
        ])
      : stages.map((s, i) => [labels[s], counts[i], "board", s]);
  const slices: Point[] = admin
    ? [...actors]
        .map(
          (actor): Point => [
            actor,
            events.filter((e) => e.actor === actor).length,
            "audit",
            actor,
          ],
        )
        .sort((a, b) => b[1] - a[1])
    : panel
      ? [
          ["Без оценки", list.length - scored, "pending"],
          ["Оценены", scored, "reviewed"],
        ]
      : [
          ["В работе", active, "board"],
          ["Приняты", counts[4], "board", "hired"],
          ["Отказы", counts[5], "board", "rejected"],
        ];
  if (slices.length > 4)
    slices.push([
      "Остальные",
      slices.splice(3).reduce((n, s) => n + s[1], 0),
      "stats",
    ]);
  const total = slices.reduce((n, s) => n + s[1], 0);
  let angle = 0;
  const gradient = slices
    .map(([, n], i) => {
      const from = angle;
      angle += (360 * n) / (total || 1);
      return palette[i] + " " + from + "deg " + angle + "deg";
    })
    .join(",");
  const max = Math.max(1, ...bars.map((b) => b[1]));
  function go([, , view, filter]: Point) {
    set({ view, ...(filter ? { [admin ? "search" : "stage"]: filter } : {}) });
  }
  return (
    <>
      <div className="metrics">
        {points.map((p) => (
          <button key={p[0]} onClick={() => go(p)}>
            <span>{p[0]}</span>
            <Icon id={p[2]} />
            <b>{p[1]}</b>
          </button>
        ))}
      </div>
      <div className="charts">
        <section>
          <h2>
            {admin
              ? "События за 7 дней"
              : panel
                ? "Интервью на 7 дней"
                : "Отклики по этапам"}
          </h2>
          <div className="bars">
            {bars.map((p, i) => (
              <button key={p[0]} onClick={() => go(p)}>
                <b>{p[1]}</b>
                <span
                  style={{
                    height: Math.max(3, (78 * p[1]) / max),
                    background:
                      i === bars.findIndex((b) => b[1] === max)
                        ? "var(--accent)"
                        : undefined,
                  }}
                />
                <small>{p[0]}</small>
              </button>
            ))}
          </div>
        </section>
        <section>
          <h2>
            {admin
              ? "Активность сотрудников"
              : panel
                ? "Оценки интервью"
                : "Статус откликов"}
          </h2>
          <div className="split">
            <div
              className="ring"
              style={{
                background: total
                  ? "conic-gradient(" + gradient + ")"
                  : "var(--soft)",
              }}
            >
              <b>
                {total}
                <small>Всего</small>
              </b>
            </div>
            <div>
              {slices.map((p, i) => (
                <button key={i} onClick={() => go(p)}>
                  <i style={{ background: palette[i] }} />
                  {p[0]}
                  <b>{p[1]}</b>
                </button>
              ))}
              {!total && <small>Нет данных</small>}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
