"use client";
import { useCallback, useState, type CSSProperties } from "react";
import Link from "next/link";
import { CalendarDays, Columns3 } from "lucide-react";
import type { Friend } from "@/lib/types";
import {
  DAYS,
  addDays,
  localParts,
  minutes,
  occursOn,
  placeOverlaps,
} from "@/lib/schedule";
import { fixtureLabel } from "@/lib/display";
import { YEARS, yearBadge, yearLabel } from "@/lib/year";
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

import {
  EVERYONE_WEEKDAYS,
  GROUP_AVAILABILITY_THRESHOLD,
  eveningFreeTime,
  groupAvailability,
  hasSharedSchedule,
} from "@/lib/group-availability";
/**
 * Lengths of shared free time the viewer can pick. Each is its own range, give or take
 * 30 minutes, so 2h means 1:30 to 2:29. All includes shorter windows.
 */
const LENGTHS = [
  { label: "All", min: 1, max: Infinity },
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

/** Thai day colours: Sun red, Mon yellow, Tue pink, Wed green, Thu orange, Fri blue, Sat purple. */
const tone = (d: number) => ({ ["--day" as string]: `var(--day-${d})` });
const availabilityLabel = (s: ReturnType<typeof groupAvailability>[number]) =>
  `${s.available} of ${s.eligible} available · ${Number(s.percent.toFixed(2))}%${s.unknown ? ` · ${s.unknown} unknown` : ""}`;

/** A free block on the week table. Hover, focus or tap lists who is free, like names under a reaction. */
function FreeSlot({
  slot,
  style,
  onEnter,
}: {
  slot: ReturnType<typeof groupAvailability>[number];
  style: CSSProperties;
  onEnter: () => void;
}) {
  const [open, setOpen] = useState(false);
  const time = `${clock(slot.from)}–${clock(slot.to)}`;
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="bar-seg is-free"
          style={style}
          aria-label={`${time}: ${availabilityLabel(slot)}`}
          onMouseEnter={onEnter}
          // Radix closes tooltips on press. Keep this one open so a tap works on touch screens.
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.preventDefault();
            setOpen(true);
          }}
        />
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        sideOffset={4}
        collisionPadding={12}
        className="free-names"
        aria-label={`Free: ${slot.free.map((f) => f.nickname).join(", ")}`}
      >
        <b className="tnum">{time}</b>
        <span className="free-names-count tnum">{availabilityLabel(slot)}</span>
        <ul className={cn(slot.free.length > 10 && "is-long")}>
          {slot.free.map((f) => (
            <li key={f.id}>{f.nickname}</li>
          ))}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}

export function EveryoneBoard({
  friends: everyone,
  sample = false,
}: {
  friends: Friend[];
  sample?: boolean;
}) {
  const { now } = useClock();
  const local = now ? localParts(now) : null;
  const label = sample ? fixtureLabel : (v: string) => v;
  const [year, setYear] = useState<number | "all">("all");
  const friends = everyone.filter((f) => year === "all" || f.year === year);
  // "After class" narrows every view to 16:00–20:00 and drops the length choice.
  const [evening, setEvening] = useState(false);

  const days: readonly number[] = EVERYONE_WEEKDAYS;
  const dateOn = (d: number) => local
    ? addDays(local.date, d - ((local.day + 6) % 7 + 1))
    : null;
  const knownOn = (f: Friend, d: number) => hasSharedSchedule(f, dateOn(d));
  const all = friends.flatMap(f => f.sessions.filter(s => days.includes(s.day) && knownOn(f, s.day)));
  const dayStart = Math.min(
    480,
    ...all.map((s) => Math.floor(minutes(s.start) / 60) * 60),
  );
  // Classes run until 20:00 at the latest, so free time after the last class counts in full.
  const dayEnd = Math.max(
    1200,
    ...all.map((s) => Math.ceil(minutes(s.end) / 60) * 60),
  );
  const start = evening ? 960 : dayStart;
  const end = evening ? 1200 : dayEnd;
  const length = end - start;
  const hours = Array.from({ length: length / 60 }, (_, i) => start + i * 60);
  const pct = (t: number) => `${((t - start) / length) * 100}%`;

  const [view, setView] = useState("overview");
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [lengthPick, setLengthPick] = useState(0);
  const { min, max } = evening ? { min: 60, max: Infinity } : LENGTHS[lengthPick];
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

  const counted = friends.filter((f) => !excluded.has(f.id));
  const today = local && days.includes(local.day) ? local.day : null;
  const nowMinute =
    local && today !== null && friends.some(f => knownOn(f, today)) &&
    local.minute >= start && local.minute < end ? local.minute : null;
  const day = pickedDay ?? today ?? days[0];

  const byDay = new Map(days.map(d => [d, groupAvailability(counted, dateOn(d), d, start, end)]));
  const together = (d: number) => (byDay.get(d) ?? []).filter(s => s.qualifies && fits(s));
  const groups = new Map<string, ReturnType<typeof groupAvailability>[number] & { days: number[] }>();
  const groupKey = (s: ReturnType<typeof groupAvailability>[number]) =>
    `${s.from}-${s.to}-${s.available}-${s.unknown}`;
  for (const d of days) {
    for (const s of together(d)) {
      const key = groupKey(s);
      const group = groups.get(key);
      if (group) group.days.push(d);
      else groups.set(key, { ...s, days: [d] });
    }
  }
  const suggestions = [...groups.values()].sort((a, b) =>
    b.available - a.available || (b.to - b.from) - (a.to - a.from) ||
    b.days.length - a.days.length,
  ).slice(0, 5);
  const dateOf = (d: number) => Number(dateOn(d)?.slice(8));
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

  if (!everyone.length)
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

  const yearFilter = (
    <div className="filters year-filters" role="group" aria-label="Filter by year">
      <button aria-pressed={year === "all"} onClick={() => setYear("all")}>
        All years
      </button>
      {YEARS.map((y) => (
        <button key={y} aria-pressed={year === y} onClick={() => setYear(y)}>
          {yearLabel(y)}
        </button>
      ))}
    </div>
  );

  if (!friends.length)
    return (
      <main id="main" className="main-container everyone">
        <section className="workspace-heading">
          <h1>Everyone</h1>
          <DateDisplay />
        </section>
        {yearFilter}
        <div className="directory-empty">
          <h2>No one in {yearLabel(year as number)} has shared a timetable yet</h2>
          <p>Choose another year, or show all years.</p>
        </div>
      </main>
    );

  const columns = friends;

  return (
    <TooltipProvider delayDuration={100}>
      <main id="main" className="main-container everyone">
        <section className="workspace-heading">
          <h1>Everyone</h1>
          <DateDisplay />
        </section>

        {yearFilter}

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
            <div className="ev-length" role="radiogroup" aria-label="Time window">
              {[
                { label: "All day", value: false },
                { label: "After 16:00", value: true },
              ].map((w) => (
                <button
                  key={w.label}
                  type="button"
                  role="radio"
                  aria-checked={evening === w.value}
                  onClick={() => setEvening(w.value)}
                >
                  {w.label}
                </button>
              ))}
            </div>
            {!evening && (
            <div
              className="ev-length"
              role="radiogroup"
              aria-label="Availability duration"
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
            )}
          </div>

          <TabsContent value="overview">
            <div className="ov">
              {evening && (
                <section className="ov-card" aria-labelledby="evening-title">
                  <h2 id="evening-title">Most free after class</h2>
                  <p className="ov-note">Average free time from 16:00 to 20:00 on weekdays.</p>
                  <ol className="best-list">
                    {eveningFreeTime(counted, days.map((d) => ({ day: d, date: dateOn(d) })))
                      .filter((r) => r.knownDays > 0)
                      .slice(0, 8)
                      .map((r) => (
                        <li key={r.friend.id}>
                          <div className="best-row">
                            <span className="best-who">
                              <span className={`avatar avatar-${r.friend.avatar} face`} aria-hidden="true">{yearBadge(r.friend.year)}</span>
                              <span>{label(r.friend.nickname)} · {yearLabel(r.friend.year)}</span>
                            </span>
                            <span className="best-length tnum">{span(r.freeMinutes)} free</span>
                            <span className="best-days">{r.fullDays} fully free {r.fullDays === 1 ? "evening" : "evenings"}</span>
                          </div>
                        </li>
                      ))}
                  </ol>
                  {eveningFreeTime(counted, days.map((d) => ({ day: d, date: dateOn(d) })))
                    .some((r) => r.knownDays === 0) && (
                    <p className="ov-note">
                      No timetable this week: {eveningFreeTime(counted, days.map((d) => ({ day: d, date: dateOn(d) })))
                        .filter((r) => r.knownDays === 0).map((r) => label(r.friend.nickname)).join(", ")}
                    </p>
                  )}
                </section>
              )}
              <section className="ov-card" aria-labelledby="best-title">
                <h2 id="best-title">{evening ? "Best times after class" : "Best times to meet"}</h2>
                {!suggestions.length && <p>No times with at least {GROUP_AVAILABILITY_THRESHOLD * 100}% available.</p>}
                {suggestions.length > 0 && (
                  <ol className="best-list">
                    {suggestions.map((s) => {
                      return (
                        <li
                          key={groupKey(s)}
                        >
                          <button
                            type="button"
                            className="best-row"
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
                                  Every weekday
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
                            <span className="best-who">{availabilityLabel(s)}</span>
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
                <h2 id="week-title">Group availability by day</h2>
                <div
                  className={cn("week-table", guide && "is-guided")}
                  onMouseLeave={() => setGuide(null)}
                >
                  <div
                    className={cn(
                      "week-scale",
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
                                        `${clock(w.from)} to ${clock(w.to)}: ${availabilityLabel(w)}`,
                                    )
                                    .join(", ")
                                : "no shared time"
                            }`}
                          >
                            <i className="day-dot" aria-hidden="true" />
                            <b>{DAYS[d].slice(0, 3)}</b>
                            {local && (
                              <span className="tnum">{dateOf(d)}</span>
                            )}
                          </button>
                          <div
                            className="week-bar"
                            ref={row === 0 ? measureBar : undefined}
                          >
                            {long.map((s) => (
                              <FreeSlot
                                key={s.from}
                                slot={s}
                                style={{
                                  left: pct(s.from),
                                  width: `calc(${pct(s.to)} - ${pct(s.from)})`,
                                }}
                                onEnter={() =>
                                  setGuide({ d, from: s.from, to: s.to })
                                }
                              />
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
                      {yearBadge(f.year)}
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
                      role="img"
                      aria-label={`${clock(s.from)} to ${clock(s.to)}: ${availabilityLabel(s)}`}
                      className="sbs-window"
                      style={{
                        top: ((s.from - start) / 60) * HOUR_PX,
                        height: ((s.to - s.from) / 60) * HOUR_PX,
                      }}
                    >
                      {s.to - s.from >= 30 && (
                        <span className="tnum" aria-hidden="true">
                          {clock(s.from)}–{clock(s.to)} · {availabilityLabel(s)}
                        </span>
                      )}
                    </div>
                  ))}
                  {columns.map((f) => {
                    const isUnknown = !knownOn(f, day);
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
                          <span className="sbs-empty">Availability unknown</span>
                        )}
                        {!isUnknown &&
                          placeOverlaps(
                            f.sessions.filter((s) => s.day === day && occursOn(s, dateOn(day))),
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

        <section className="ev-who" aria-labelledby="who-title">
          <div className="ev-who-head">
            <h2 id="who-title">Who&apos;s coming</h2>
            <button
              type="button"
              className="link-button"
              onClick={() =>
                setExcluded(
                  excluded.size ? new Set() : new Set(friends.map((f) => f.id)),
                )
              }
            >
              {excluded.size ? "Select all" : "Clear"}
            </button>
          </div>
          <div className="ev-chips">
            {friends.map((f) => (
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
                  {yearBadge(f.year)}
                </span>
                {f.nickname}
              </button>
            ))}
          </div>
        </section>
      </main>
    </TooltipProvider>
  );
}
