"use client";
import { useRef, useState, useSyncExternalStore } from "react";
import { BookOpen, Coffee, Columns3, MapPin, Rows3 } from "lucide-react";
import type { ClassSession, Friend } from "@/lib/types";
import {
  DAYS,
  WEEK_DAYS,
  daySessions,
  dateOfWeekday,
  getAvailability,
  localParts,
  minutes,
  placeOverlaps,
} from "@/lib/schedule";
import { useClock } from "./clock-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "./ui/dialog";
export type TimetableOrientation = "vertical" | "horizontal";

const ORIENTATION_STORAGE_KEY = "koonpinai-timetable-orientation";

const orientationListeners = new Set<() => void>();

function subscribeOrientation(listener: () => void) {
  orientationListeners.add(listener);
  if (typeof window === "undefined") {
    return () => {
      orientationListeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === ORIENTATION_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    orientationListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getServerOrientation(): TimetableOrientation {
  return "vertical";
}


export function WeeklyTimetable({
  friend,
  personal = false,
  onEdit,
}: {
  friend: Friend;
  personal?: boolean;
  onEdit?: (session: ClassSession, opener: HTMLButtonElement) => void;
}) {
  const { now } = useClock();
  const local = now ? localParts(now) : null;
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const day = selectedDay ?? local?.day ?? 1;
  const [selected, setSelected] = useState<ClassSession | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const orientation = useSyncExternalStore(
    subscribeOrientation,
    () => {
      try {
        const value = window.localStorage.getItem(ORIENTATION_STORAGE_KEY);
        return value === "horizontal" ? "horizontal" : "vertical";
      } catch {
        return "vertical";
      }
    },
    getServerOrientation,
  );
  const opener = useRef<HTMLButtonElement | null>(null);

  const changeOrientation = (next: TimetableOrientation) => {
    try {
      window.localStorage.setItem(ORIENTATION_STORAGE_KEY, next);
    } catch {
      // Ignore unavailable storage
    }
    orientationListeners.forEach((listener) => listener());
  };
  const openClass = (session: ClassSession, button: HTMLButtonElement) => {
    if (onEdit) onEdit(session, button);
    else { opener.current = button; setSelected(session); setDetailsOpen(true); }
  };
  const currentIds = now
    ? getAvailability(friend, now).current.map((s) => s.id)
    : [];
  const start = Math.min(
    480,
    ...friend.sessions.map((s) => Math.floor(minutes(s.start) / 60) * 60),
  );
  const end = Math.max(
    1080,
    ...friend.sessions.map((s) => Math.ceil(minutes(s.end) / 60) * 60),
  );
  const totalMinutes = Math.max(60, end - start);
  const hours = totalMinutes / 60;
  const height = hours * 76;
  const timeLabel = (n: number) =>
    `${Math.floor(n / 60)
      .toString()
      .padStart(2, "0")}:00`;
  if (!friend.sessions.length)
    return (
      <div className="empty-state timetable-empty">
        <BookOpen size={32} strokeWidth={1.4} />
        <h3>No timetable yet</h3>
        {personal && <p>{friend.semester ? "Add your first class." : "Set a semester to add classes."}</p>}
      </div>
    );
  const agenda = daySessions(friend, day, now ? dateOfWeekday(now, day) : null);
  return (
    <>
      <div className="timetable-toolbar">
        <div
          className="timetable-orientation-control"
          role="group"
          aria-label="Timetable orientation"
        >
          <button
            type="button"
            className={`timetable-orientation-btn ${orientation === "vertical" ? "active" : ""}`}
            aria-pressed={orientation === "vertical"}
            disabled={!now}
            onClick={() => changeOrientation("vertical")}
          >
            <Columns3 size={15} />
            <span>Vertical</span>
          </button>
          <button
            type="button"
            className={`timetable-orientation-btn ${orientation === "horizontal" ? "active" : ""}`}
            aria-pressed={orientation === "horizontal"}
            disabled={!now}
            onClick={() => changeOrientation("horizontal")}
          >
            <Rows3 size={15} />
            <span>Horizontal</span>
          </button>
        </div>
      </div>
      {orientation === "vertical" ? (
      <div className="desktop-timetable timetable-view">
        <div className="timetable-day-head">
          <span>Time</span>
          {WEEK_DAYS.map((d) => (
            <div className={d === local?.day ? "today" : ""} key={d}>
              {DAYS[d].slice(0, 3)}
              {d === local?.day && <span>Today</span>}
            </div>
          ))}
        </div>
        <div className="timetable-grid" style={{ height }}>
          <div className="time-axis">
            {Array.from({ length: (end - start) / 60 + 1 }, (_, i) => (
              <span
                style={{ top: `${(i / ((end - start) / 60)) * 100}%` }}
                key={i}
              >
                {timeLabel(start + i * 60)}
              </span>
            ))}
          </div>
          {WEEK_DAYS.map((d) => (
            <div
              key={d}
              className={`day-column ${d === local?.day ? "today-column" : ""}`}
            >
              {Array.from({ length: (end - start) / 60 }, (_, i) => (
                <div
                  className="hour-rule"
                  key={i}
                  style={{ top: `${(i / ((end - start) / 60)) * 100}%` }}
                />
              ))}
              {placeOverlaps(daySessions(friend, d, now ? dateOfWeekday(now, d) : null)).map(
                ({ session: s, lane, lanes }) => (
                  <button
                    key={s.id}
                    aria-label={`${s.name}, ${DAYS[d]} ${s.start} to ${s.end}, ${s.room}${currentIds.includes(s.id) ? ", ongoing" : ""}`}
                    className={`timetable-event course-${s.color} ${minutes(s.end) - minutes(s.start) < 120 ? "short-event" : ""} ${currentIds.includes(s.id) ? "event-ongoing" : ""}`}
                    style={{
                      top: `${((minutes(s.start) - start) / (end - start)) * 100}%`,
                      height: `${((minutes(s.end) - minutes(s.start)) / (end - start)) * 100}%`,
                      left: `calc(${(lane / lanes) * 100}% + 3px)`,
                      width: `calc(${100 / lanes}% - 6px)`,
                    }}
                    onClick={(event) => openClass(s, event.currentTarget)}
                  >
                    <span className="event-time">
                      {s.start}–{s.end}
                    </span>
                    <strong>{s.name}</strong>
                    <span>{s.room || "Location not set"}</span>
                    <small>
                      {currentIds.includes(s.id)
                        ? "In class now"
                        : `${s.code}${s.section ? ` / Sec ${s.section}` : ""}`}
                    </small>
                  </button>
                ),
              )}
              {d === local?.day &&
                local.minute >= start &&
                local.minute <= end && (
                  <div
                    className="now-line"
                    aria-hidden="true"
                    style={{
                      top: `${((local.minute - start) / (end - start)) * 100}%`,
                    }}
                  />
                )}
            </div>
          ))}
        </div>
      </div>
      ) : (
      <div className="horizontal-timetable-scroll timetable-view">
        <div className="horizontal-timetable" style={{ minWidth: `${Math.max(760, hours * 120 + 88)}px` }}>
          <div className="horizontal-time-head">
            <span className="horizontal-corner">Day</span>
            <div className="horizontal-time-axis">
              {Array.from({ length: hours + 1 }, (_, i) => (
                <span
                  key={i}
                  style={{ left: `${(i / hours) * 100}%` }}
                >
                  {timeLabel(start + i * 60)}
                </span>
              ))}
            </div>
          </div>
          <div className="horizontal-grid">
            {WEEK_DAYS.map((d) => {
              const placed = placeOverlaps(daySessions(friend, d, now ? dateOfWeekday(now, d) : null));
              const maxLanes = placed.reduce((m, item) => Math.max(m, item.lanes), 1);
              const rowHeight = Math.max(1, maxLanes) * 118 + 16;
              return (
                <div
                  key={d}
                  className={`horizontal-day-row ${d === local?.day ? "today-row" : ""}`}
                  style={{ height: `${rowHeight}px` }}
                >
                  <div className={`horizontal-day-label ${d === local?.day ? "today" : ""}`}>
                    <span>{DAYS[d].slice(0, 3)}</span>
                    {d === local?.day && <small>Today</small>}
                  </div>
                  <div className="horizontal-day-track">
                    {Array.from({ length: hours }, (_, i) => (
                      <div
                        className="horizontal-hour-rule"
                        key={i}
                        style={{ left: `${(i / hours) * 100}%` }}
                      />
                    ))}
                    {placed.map(({ session: s, lane, lanes }) => {
                      const duration = Math.max(0, minutes(s.end) - minutes(s.start));
                      const offsetPercent = ((minutes(s.start) - start) / totalMinutes) * 100;
                      const widthPercent = (duration / totalMinutes) * 100;
                      return (
                        <button
                          key={s.id}
                          aria-label={`${s.name}, ${DAYS[d]} ${s.start} to ${s.end}, ${s.room}${currentIds.includes(s.id) ? ", ongoing" : ""}`}
                          className={`timetable-event horizontal-event course-${s.color} ${duration < 120 ? "short-event" : ""} ${currentIds.includes(s.id) ? "event-ongoing" : ""}`}
                          style={{
                            left: `calc(${offsetPercent}% + 4px)`,
                            width: `calc(${widthPercent}% - 8px)`,
                            top: `calc(8px + 3px + ${lane} * ((100% - 16px) / ${lanes}))`,
                            height: `calc((100% - 16px) / ${lanes} - 6px)`,
                          }}
                          onClick={(event) => openClass(s, event.currentTarget)}
                        >
                          <span className="event-time">
                            {s.start}–{s.end}
                          </span>
                          <strong>{s.name}</strong>
                          <span>{s.room || "Location not set"}</span>
                          <small>
                            {currentIds.includes(s.id)
                              ? "In class now"
                              : `${s.code}${s.section ? ` / Sec ${s.section}` : ""}`}
                          </small>
                        </button>
                      );
                    })}
                    {d === local?.day &&
                      local.minute >= start &&
                      local.minute <= end && (
                        <div
                          className="horizontal-now-line"
                          aria-hidden="true"
                          style={{
                            left: `${((local.minute - start) / totalMinutes) * 100}%`,
                          }}
                        />
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      )}
      <div className="mobile-timetable">
        <div
          className="day-selector"
          role="group"
          aria-label="Select timetable day"
        >
          {WEEK_DAYS.map((d) => (
            <button
              key={d}
              onClick={() => setSelectedDay(d)}
              aria-pressed={day === d}
            >
              <span>{DAYS[d].slice(0, 3)}</span>
              <i className={d === local?.day ? "day-today-dot" : ""} />
            </button>
          ))}
        </div>
        <div className="agenda-heading">
          <h3>{DAYS[day]}</h3>
          <span>
            {agenda.length} {agenda.length === 1 ? "class" : "classes"}
            {day === local?.day ? " today" : ""}
          </span>
        </div>
        {agenda.length ? (
          <div className="agenda-list">
            {agenda.map((s) => (
              <button
                className={`agenda-event course-${s.color} ${currentIds.includes(s.id) ? "event-ongoing" : ""}`}
                key={s.id}
                onClick={(event) => openClass(s, event.currentTarget)}
              >
                <span className="agenda-time">
                  {s.start}
                  <span>{s.end}</span>
                </span>
                <div>
                  <span className="agenda-status">
                    {currentIds.includes(s.id)
                      ? "In class now"
                      : `${s.code}${s.section ? ` / Section ${s.section}` : ""}`}
                  </span>
                  <h4>{s.name}</h4>
                  <span className="room">
                    <MapPin size={13} />
                    {s.room || "Location not set"}
                  </span>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="agenda-empty">
            <Coffee size={26} strokeWidth={1.4} />
            <h3>No classes on {DAYS[day]}.</h3>
          </div>
        )}
      </div>
      <Dialog
        open={detailsOpen}
        onOpenChange={(open) => {
          if (!open) setDetailsOpen(false);
        }}
      >
        <DialogContent onCloseAutoFocus={(event) => {
          if (opener.current?.isConnected) { event.preventDefault(); opener.current.focus(); }
        }}>
          {selected && (
            <>
              <div className="dialog-heading-icon">
                <BookOpen size={22} />
              </div>
              <DialogTitle className="dialog-title">
                {selected.name}
              </DialogTitle>
              <DialogDescription className="dialog-description">
                {friend.nickname}’s weekly class
              </DialogDescription>
              <dl className="class-details">
                <div>
                  <dt>Day</dt>
                  <dd>{DAYS[selected.day]}</dd>
                </div>
                <div>
                  <dt>Time</dt>
                  <dd>
                    {selected.start}–{selected.end}
                  </dd>
                </div>
                <div>
                  <dt>Classroom</dt>
                  <dd>{selected.room || "Not set"}</dd>
                </div>
                <div>
                  <dt>Course code</dt>
                  <dd>{selected.code || "Not set"}</dd>
                </div>
                <div>
                  <dt>Section</dt>
                  <dd>{selected.section || "Not set"}</dd>
                </div>
              </dl>
              <p className="dialog-footnote">
                Bangkok time · Weekly during{" "}
                {friend.semester?.name ?? "Academic semester unavailable"}.
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
