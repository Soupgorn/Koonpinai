"use client";
import { useCallback, useState } from "react";
import Link from "next/link";
import { CalendarDays, Columns3 } from "lucide-react";
import type { Friend } from "@/lib/types";
import {
  DAYS,
  WEEK_DAYS,
  addDays,
  localParts,
  minutes,
  placeOverlaps,
} from "@/lib/schedule";
import { fixtureLabel } from "@/lib/display";
import { cn } from "@/lib/utils";
import { useClock } from "./clock-provider";
import { DateDisplay } from "./shared";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./ui/tooltip";

const STEP = 5;
/**
 * Lengths of shared free time the viewer can pick. Each is its own range, give or take
 * 30 minutes, so 2h means 1:30 to 2:29. Anything under 1:30 never shows.
 */
const LENGTHS = [
  { label: "All", min: 90, max: Infinity },
  { label: "2h", min: 90, max: 150 },
  { label: "3h", min: 150, max: 210 },
  { label: "4h+", min: 210, max: Infinity },
];
const HOUR_PX = 60;

const clock = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const span = (n: number) =>
  [
    Math.floor(n / 60) ? `${Math.floor(n / 60)}h` : "",
    n % 60 ? `${n % 60}m` : "",
  ]
    .filter(Boolean)
    .join(" ");

/** Mirrors getAvailability: no published timetable means unknown, never free. */
const hasTimetable = (f: Friend) =>
  !!f.semester && f.published && (f.sessions.length > 0 || !!f.timetable);
const inClassAt = (f: Friend, day: number, t: number) =>
  f.sessions.some(
    (s) => s.day === day && minutes(s.start) <= t && t < minutes(s.end),
  );

/** Thai day colours: Sun red, Mon yellow, Tue pink, Wed green, Thu orange, Fri blue, Sat purple. */
const tone = (d: number) => ({ ["--day" as string]: `var(--day-${d})` });

type Stretch = { from: number; to: number; busy: Friend[] };

/** Splits a day into stretches where the same people are in class. */
function stretches(
  people: Friend[],
  day: number,
  from: number,
  to: number,
): Stretch[] {
  const out: Stretch[] = [];
  for (let t = from; t < to; t += STEP) {
    const busy = people.filter((p) => inClassAt(p, day, t));
    const last = out.at(-1);
    const same =
      last &&
      last.busy.length === busy.length &&
      last.busy.every((p, i) => p.id === busy[i].id);
    if (same) last.to = t + STEP;
    else out.push({ from: t, to: t + STEP, busy });
  }
  return out;
}

function Faces({ people, max = 5 }: { people: Friend[]; max?: number }) {
  return (
    <span className="faces" aria-hidden="true">
      {people.slice(0, max).map((f) => (
        <span key={f.id} className={`avatar avatar-${f.avatar} face`}>
          {f.initials}
        </span>
      ))}
      {people.length > max && (
        <span className="face face-more">+{people.length - max}</span>
      )}
    </span>
  );
}

export function EveryoneBoard({
  friends,
  sample = false,
}: {
  friends: Friend[];
  sample?: boolean;
}) {
  const { now } = useClock();
  const local = now ? localParts(now) : null;
  const label = sample ? fixtureLabel : (v: string) => v;

  const known = friends.filter(hasTimetable);
  const unknown = friends.filter((f) => !hasTimetable(f));
  const days: number[] = WEEK_DAYS.filter(
    (d) =>
      (d >= 1 && d <= 5) ||
      known.some((f) => f.sessions.some((s) => s.day === d)),
  );
  const all = known.flatMap((f) => f.sessions);
  const start = Math.min(
    480,
    ...all.map((s) => Math.floor(minutes(s.start) / 60) * 60),
  );
  // Classes run until 20:00 at the latest, so free time after the last class counts in full.
  const end = Math.max(
    1200,
    ...all.map((s) => Math.ceil(minutes(s.end) / 60) * 60),
  );
  const length = end - start;
  const hours = Array.from({ length: length / 60 }, (_, i) => start + i * 60);
  const pct = (t: number) => `${((t - start) / length) * 100}%`;

  const [view, setView] = useState("overview");
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [lengthPick, setLengthPick] = useState(0);
  const { min, max } = LENGTHS[lengthPick];
  const fits = (s: { from: number; to: number }) =>
    s.to - s.from >= min && s.to - s.from < max;
  // Bar width decides how many hour labels fit on the scale.
  const [barWidth, setBarWidth] = useState(0);
  // The free block under the pointer, drawn as guide lines up to the time scale.
  const [guide, setGuide] = useState<{
    d: number;
    from: number;
    to: number;
  } | null>(null);
  const measureBar = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setBarWidth(entry.contentRect.width),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const counted = known.filter((f) => !excluded.has(f.id));
  const inTerm =
    !!local &&
    known.some(
      (f) => f.semester!.start <= local.date && local.date <= f.semester!.end,
    );
  const today = local && days.includes(local.day) ? local.day : null;
  const nowMinute =
    inTerm && today !== null && local!.minute >= start && local!.minute < end
      ? local!.minute
      : null;
  const day = pickedDay ?? today ?? days[0];

  const byDay = new Map(
    days.map((d) => [d, stretches(counted, d, start, end)]),
  );
  const together = (d: number) =>
    (byDay.get(d) ?? []).filter((s) => !s.busy.length && fits(s));

  // Suggestions: everyone free first, then "everyone except one" as a backup.
  // The same time on several days becomes one row.
  const groups = new Map<
    string,
    { from: number; to: number; busy: Friend[]; days: number[] }
  >();
  if (counted.length)
    for (const d of days)
      for (const s of byDay.get(d) ?? []) {
        const wanted =
          fits(s) &&
          (s.busy.length === 0 || (counted.length > 2 && s.busy.length === 1));
        if (!wanted) continue;
        const key = `${s.from}-${s.to}-${s.busy.map((f) => f.id).join()}`;
        const g = groups.get(key);
        if (g) g.days.push(d);
        else
          groups.set(key, { from: s.from, to: s.to, busy: s.busy, days: [d] });
      }
  const suggestions = [...groups.values()]
    .sort(
      (a, b) =>
        a.busy.length - b.busy.length ||
        b.to - b.from - (a.to - a.from) ||
        b.days.length - a.days.length ||
        days.indexOf(a.days[0]) - days.indexOf(b.days[0]),
    )
    .slice(0, 5);
  const dayList = (list: number[]) =>
    list.length === days.length && days.length === 5
      ? "Every weekday"
      : list.length === days.length
        ? "Every day"
        : list.map((d) => DAYS[d].slice(0, 3)).join(", ");

  const dateOf = (d: number) => {
    if (!local) return "";
    const offset = ((d + 6) % 7) - ((local.day + 6) % 7);
    return String(Number(addDays(local.date, offset).slice(8)));
  };
  const toggle = (id: string) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const openDay = (d: number) => {
    setPickedDay(d);
    setView("day");
  };

  if (!friends.length)
    return (
      <main id="main" className="main-container everyone">
        <section className="workspace-heading">
          <h1>Everyone</h1>
          <DateDisplay />
        </section>
        <div className="directory-empty">
          <h2>No shared timetables yet</h2>
          <p>
            When approved friends add their timetables, everyone appears here
            together.
          </p>
        </div>
      </main>
    );

  const columns = [...known, ...unknown];

  return (
    <TooltipProvider delayDuration={100}>
      <main id="main" className="main-container everyone">
        <section className="workspace-heading">
          <h1>Everyone</h1>
          <DateDisplay />
        </section>

        <section className="ev-who" aria-labelledby="who-title">
          <div className="ev-who-head">
            <h2 id="who-title">Who&apos;s coming</h2>
            <button
              type="button"
              className="link-button"
              onClick={() =>
                setExcluded(
                  excluded.size ? new Set() : new Set(known.map((f) => f.id)),
                )
              }
            >
              {excluded.size ? "Select all" : "Clear"}
            </button>
          </div>
          <div className="ev-chips">
            {known.map((f) => (
              <button
                key={f.id}
                type="button"
                className="ev-chip"
                aria-pressed={!excluded.has(f.id)}
                onClick={() => toggle(f.id)}
              >
                <span
                  className={`avatar avatar-${f.avatar} face`}
                  aria-hidden="true"
                >
                  {f.initials}
                </span>
                {f.nickname}
              </button>
            ))}
            {unknown.map((f) => (
              <Tooltip key={f.id}>
                <TooltipTrigger asChild>
                  <span className="ev-chip is-unknown" tabIndex={0}>
                    <span
                      className={`avatar avatar-${f.avatar} face`}
                      aria-hidden="true"
                    >
                      {f.initials}
                    </span>
                    {f.nickname}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top">No timetable</TooltipContent>
              </Tooltip>
            ))}
          </div>
        </section>

        <Tabs value={view} onValueChange={setView} className="ev-tabs">
          <div className="ev-toolbar">
            <TabsList className="ev-tablist">
              <TabsTrigger value="overview" className="ev-tab">
                <CalendarDays /> This week
              </TabsTrigger>
              <TabsTrigger value="day" className="ev-tab">
                <Columns3 /> Side by side
              </TabsTrigger>
            </TabsList>
            <div
              className="ev-length"
              role="radiogroup"
              aria-label="Shortest free time"
            >
              {LENGTHS.map((l, i) => (
                <button
                  key={l.label}
                  type="button"
                  role="radio"
                  aria-checked={lengthPick === i}
                  onClick={() => setLengthPick(i)}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <TabsContent value="overview">
            <div className="ov">
              <section className="ov-card" aria-labelledby="best-title">
                <h2 id="best-title">Best times to meet</h2>
                {suggestions.length > 0 && (
                  <ol className="best-list">
                    {suggestions.map((s) => {
                      return (
                        <li
                          key={`${s.from}-${s.to}-${s.busy.map((f) => f.id).join()}`}
                        >
                          <button
                            type="button"
                            className={cn(
                              "best-row",
                              s.busy.length && "is-backup",
                            )}
                            onClick={() => openDay(s.days[0])}
                          >
                            <span className="best-when tnum">
                              {clock(s.from)}–{clock(s.to)}
                            </span>
                            <span className="best-days">
                              {s.days.length === days.length ? (
                                <span className="day-pill is-all">
                                  <span className="day-dots" aria-hidden="true">
                                    {s.days.map((d) => (
                                      <i key={d} style={tone(d)} />
                                    ))}
                                  </span>
                                  {dayList(s.days)}
                                </span>
                              ) : (
                                s.days.map((d) => (
                                  <span
                                    key={d}
                                    className="day-pill"
                                    style={tone(d)}
                                  >
                                    <i aria-hidden="true" />
                                    {DAYS[d].slice(0, 3)}
                                  </span>
                                ))
                              )}
                            </span>
                            {s.busy.length > 0 && (
                              <span className="best-who">
                                <Faces people={s.busy} />
                                <span>Except {s.busy[0].nickname}</span>
                              </span>
                            )}
                            <span className="best-length">
                              {span(s.to - s.from)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              <section className="ov-card" aria-labelledby="week-title">
                <h2 id="week-title">Free together each day</h2>
                <div
                  className={cn("week-table", guide && "is-guided")}
                  onMouseLeave={() => setGuide(null)}
                >
                  <div
                    className={cn(
                      "week-scale",
                      barWidth > 0 &&
                        barWidth / (length / 60) < 40 &&
                        "is-tight",
                    )}
                    aria-hidden="true"
                  >
                    {[...hours, end].map((t) => (
                      <span
                        key={t}
                        className={cn(
                          "tnum",
                          (t - start) % 120 !== 0 && "is-odd",
                        )}
                        style={{ left: pct(t) }}
                      >
                        {clock(t)}
                      </span>
                    ))}
                    {guide &&
                      [guide.from, guide.to].map((t) => (
                        <b
                          key={t}
                          className="scale-mark tnum"
                          style={{ left: pct(t), ...tone(guide.d) }}
                        >
                          {clock(t)}
                        </b>
                      ))}
                  </div>
                  <ul className="week-list">
                    {days.map((d, row) => {
                      const long = together(d);
                      return (
                        <li
                          key={d}
                          className={cn("week-row", d === today && "is-today")}
                          style={tone(d)}
                        >
                          <button
                            type="button"
                            className="week-day"
                            onClick={() => openDay(d)}
                            aria-label={`${DAYS[d]}: ${
                              long.length
                                ? long
                                    .map(
                                      (w) =>
                                        `${clock(w.from)} to ${clock(w.to)}`,
                                    )
                                    .join(", ")
                                : "no shared time"
                            }`}
                          >
                            <i className="day-dot" aria-hidden="true" />
                            <b>{DAYS[d].slice(0, 3)}</b>
                            {inTerm && (
                              <span className="tnum">{dateOf(d)}</span>
                            )}
                          </button>
                          <div
                            className="week-bar"
                            ref={row === 0 ? measureBar : undefined}
                          >
                            {long.map((s) => (
                              <Tooltip key={s.from}>
                                <TooltipTrigger asChild>
                                  <span
                                    className="bar-seg is-free"
                                    style={{
                                      left: pct(s.from),
                                      width: `calc(${pct(s.to)} - ${pct(s.from)})`,
                                    }}
                                    onMouseEnter={() =>
                                      setGuide({ d, from: s.from, to: s.to })
                                    }
                                  />
                                </TooltipTrigger>
                                <TooltipContent side="top" className="tnum">
                                  {clock(s.from)}–{clock(s.to)}
                                </TooltipContent>
                              </Tooltip>
                            ))}
                            {d === today && nowMinute !== null && (
                              <span
                                className="bar-now"
                                style={{ left: pct(nowMinute) }}
                              />
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="week-lines" aria-hidden="true">
                    {hours.slice(1).map((h) => (
                      <i key={h} style={{ left: pct(h) }} />
                    ))}
                    {guide &&
                      [guide.from, guide.to].map((t) => (
                        <i
                          key={`g${t}`}
                          className="is-guide"
                          style={{ left: pct(t), ...tone(guide.d) }}
                        />
                      ))}
                  </div>
                </div>
              </section>
            </div>
          </TabsContent>

          <TabsContent value="day">
            <div className="sbs-days" role="group" aria-label="Day">
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === day}
                  onClick={() => setPickedDay(d)}
                  style={tone(d)}
                >
                  <i className="day-dot" aria-hidden="true" />
                  {DAYS[d].slice(0, 3)}
                  {d === today && <span className="sbs-today">Today</span>}
                </button>
              ))}
            </div>
            <div className="sbs-scroll" style={tone(day)}>
              <div
                className="sbs"
                style={{
                  ["--cols" as string]: columns.length,
                  ["--grid-h" as string]: `${(length / 60) * HOUR_PX}px`,
                }}
              >
                <div className="sbs-corner" />
                {columns.map((f) => (
                  <Link
                    key={f.id}
                    href={`/friends/${f.id}`}
                    className={cn("sbs-person", excluded.has(f.id) && "is-off")}
                  >
                    <span
                      className={`avatar avatar-${f.avatar} face`}
                      aria-hidden="true"
                    >
                      {f.initials}
                    </span>
                    <b>{f.nickname}</b>
                  </Link>
                ))}

                <div className="sbs-gutter" aria-hidden="true">
                  {hours.map((h) => (
                    <span
                      key={h}
                      className="tnum"
                      style={{ top: ((h - start) / 60) * HOUR_PX }}
                    >
                      {clock(h)}
                    </span>
                  ))}
                </div>
                <div className="sbs-body">
                  {hours.map((h) => (
                    <i
                      key={h}
                      className="sbs-hour"
                      style={{ top: ((h - start) / 60) * HOUR_PX }}
                    />
                  ))}
                  {together(day).map((s) => (
                    <div
                      key={s.from}
                      className="sbs-window"
                      style={{
                        top: ((s.from - start) / 60) * HOUR_PX,
                        height: ((s.to - s.from) / 60) * HOUR_PX,
                      }}
                    >
                      <span className="tnum">
                        {clock(s.from)}–{clock(s.to)}
                      </span>
                    </div>
                  ))}
                  {columns.map((f) => {
                    const isUnknown = !hasTimetable(f);
                    return (
                      <div
                        key={f.id}
                        className={cn(
                          "sbs-col",
                          excluded.has(f.id) && "is-off",
                          isUnknown && "is-unknown",
                        )}
                      >
                        {isUnknown && (
                          <span className="sbs-empty">No timetable shared</span>
                        )}
                        {!isUnknown &&
                          placeOverlaps(
                            f.sessions.filter((s) => s.day === day),
                          ).map(({ session: s, lane, lanes }) => (
                            <Link
                              key={s.id}
                              href={`/friends/${f.id}`}
                              className={`sbs-event course-${s.color}`}
                              style={{
                                top:
                                  ((minutes(s.start) - start) / 60) * HOUR_PX +
                                  2,
                                height:
                                  ((minutes(s.end) - minutes(s.start)) / 60) *
                                    HOUR_PX -
                                  4,
                                left: `calc(${(lane / lanes) * 100}% + 3px)`,
                                width: `calc(${100 / lanes}% - 6px)`,
                              }}
                              aria-label={`${f.nickname}: ${label(s.name)}, ${s.start} to ${s.end}`}
                            >
                              <b>{label(s.name)}</b>
                              <small className="tnum">
                                {s.start}–{s.end}
                              </small>
                              {s.room && <small>{label(s.room)}</small>}
                            </Link>
                          ))}
                      </div>
                    );
                  })}
                  {day === today && nowMinute !== null && (
                    <div
                      className="sbs-now"
                      style={{ top: ((nowMinute - start) / 60) * HOUR_PX }}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </TooltipProvider>
  );
}
