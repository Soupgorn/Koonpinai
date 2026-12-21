"use client";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Grid3X3,
  LayoutGrid,
  List,
  SearchX,
} from "lucide-react";
import type { Availability, Friend } from "@/lib/types";
import { getAvailability, localParts, nextLabel } from "@/lib/schedule";
import { fixtureLabel } from "@/lib/display";
import { YEARS, yearLabel } from "@/lib/year";
import { useClock } from "./clock-provider";
import { useMotionAllowed } from "@/hooks/use-motion-allowed";


import {
  Avatar,
  DateDisplay,
  Room,
  StatusBadge,
} from "./shared";
import { Button } from "./ui/button";
import { SearchInput } from "./ui/search-input";
import { BrandMark } from "./brand";

const DIRECTORY_VIEW_KEY = "koonpinai-directory-view";
const DIRECTORY_VIEW_CHANGE = "koonpinai-directory-view-change";
const directoryViews = [
  { value: "grid", label: "Grid view", Icon: LayoutGrid },
  { value: "compact", label: "Compact grid view", Icon: Grid3X3 },
  { value: "list", label: "List view", Icon: List },
] as const;
type DirectoryView = (typeof directoryViews)[number]["value"];

function getStoredView(): DirectoryView {
  try {
    const value = window.localStorage.getItem(DIRECTORY_VIEW_KEY);
    if (value === "compact" || value === "list") return value;
  } catch {
    // The selected view still works without storage.
  }
  return "grid";
}

function subscribeView(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(DIRECTORY_VIEW_CHANGE, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(DIRECTORY_VIEW_CHANGE, listener);
  };
}

type Entry = { friend: Friend; status: Availability };
function CompactFriendCard({ friend, status, sample }: Entry & { sample: boolean }) {
  const current = status.current[0];
  const label = sample ? fixtureLabel : (value: string) => value;
  return (
    <Link href={`/friends/${friend.id}`} className="friend-card compact-friend-card">
      <Avatar friend={friend} transition />
      <strong className="compact-friend-name">{friend.nickname}</strong>
      <StatusBadge kind={status.kind} />
      {current && <span className="compact-current-class">{label(current.name)}</span>}
    </Link>
  );
}
function FreePerson({ friend, status, now }: Entry & { now: Date }) {
  const sameDay = status.next?.date === localParts(now).date;
  const remaining = status.next
    ? Math.max(0, Math.ceil((status.next.startsAt - now.getTime()) / 60_000))
    : 0;
  const duration = sameDay
    ? `${Math.floor(remaining / 60) ? `${Math.floor(remaining / 60)}h ` : ""}${remaining % 60 ? `${remaining % 60}m` : ""}`.trim()
    : "Rest of today";
  return (
    <Link href={`/friends/${friend.id}`} className="friend-card free-person">
      <Avatar friend={friend} transition />
      <div className="person-name">
        <strong>
          {friend.nickname}
          <span lang="th">{friend.thaiName}</span>
        </strong>
        <span>
          {sameDay
            ? `Free until ${status.next!.session.start}`
            : "No more classes today"}
        </span>
      </div>
      <div className="window">
        <strong>{duration}</strong>
        <StatusBadge kind={status.kind} />
      </div>
      <ChevronRight size={17} />
    </Link>
  );
}
function ClassRow({
  friend,
  status,
  now,
  sample,
}: Entry & { now: Date; sample: boolean }) {
  const current = status.current[0];
  const label = sample ? fixtureLabel : (value: string) => value;
  return (
    <Link href={`/friends/${friend.id}`} className="friend-card class-row">
      <div className="identity">
        <Avatar friend={friend} transition />
        <div>
          <strong>
            {friend.nickname}
            <span lang="th">{friend.thaiName}</span>
          </strong>
          <span className="mobile-status">
            {current
              ? `In class until ${status.freeAt}`
              : status.kind === "no-schedule"
                ? "No schedule"
                : "Outside semester"}
          </span>
        </div>
      </div>
      <div className="row-course">
        <strong>
          {current
            ? label(current.name)
            : status.kind === "no-schedule"
              ? friend.timetable
                ? "Availability unknown"
                : "No timetable added yet"
              : "Between semesters"}
          {status.current.length > 1 && (
            <small> +{status.current.length - 1} overlapping</small>
          )}
        </strong>
        {current && <Room>{label(current.room) || "Location not set"}</Room>}
      </div>
      <span className="row-status">
        <StatusBadge kind={status.kind} />
        {current && <small>Until {status.freeAt}</small>}
      </span>
      <span className="row-next">
        <strong>
          {status.next && <span className="mobile-next-label">Next </span>}
          {status.next
            ? status.next.date === localParts(now).date
              ? status.next.session.start
              : nextLabel(status.next, now)
            : friend.timetable && status.kind === "no-schedule"
              ? "No class data available"
              : "No upcoming classes"}
        </strong>
        {status.next && <small>{label(status.next.session.name)}</small>}
      </span>
      <ChevronRight size={17} />
    </Link>
  );
}
export function FriendsDirectory({
  friends,
  personalFriend,
  sample = false,
}: {
  friends: Friend[];
  personalFriend?: Friend;
  sample?: boolean;
}) {
  const { now } = useClock();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [year, setYear] = useState<number | "all">("all");
  const storedView = useSyncExternalStore<DirectoryView>(subscribeView, getStoredView, () => "grid");
  const [selectedView, setSelectedView] = useState<DirectoryView | null>(null);
  const view = selectedView ?? storedView;
  const groups = useRef<HTMLDivElement>(null);
  const motionAllowed = useMotionAllowed();
  const previousCards = useRef<Map<string, DOMRect> | null>(null);
  const activeAnimations = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const element = groups.current;
    const previous = previousCards.current;
    previousCards.current = null;
    if (!element || !previous || !motionAllowed) return;

    const style = getComputedStyle(element);
    const duration = Number.parseFloat(style.getPropertyValue("--motion-layout"));
    const easing = style.getPropertyValue("--motion-ease-out").trim();
    const cards = Array.from(element.querySelectorAll<HTMLAnchorElement>(".friend-card"));
    const positions = cards.map((card) => card.getBoundingClientRect());
    activeAnimations.current = cards.flatMap((card, index) => {
      const start = previous.get(card.href);
      const end = positions[index];
      if (!start || !end.width || !end.height) return [];

      const x = start.left - end.left;
      const y = start.top - end.top;
      const scaleX = start.width / end.width;
      const scaleY = start.height / end.height;
      if (!x && !y && scaleX === 1 && scaleY === 1) return [];
      return [card.animate(
        [
          { transformOrigin: "top left", transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` },
          { transformOrigin: "top left", transform: "none" },
        ],
        { duration, easing },
      )];
    });
    return () => activeAnimations.current.forEach((animation) => animation.cancel());
  }, [view, motionAllowed]);

  function changeView(next: DirectoryView) {
    if (next === view) return;
    if (groups.current && motionAllowed) {
      previousCards.current = new Map(
        Array.from(groups.current.querySelectorAll<HTMLAnchorElement>(".friend-card"), (card) => [
          card.href, card.getBoundingClientRect(),
        ]),
      );
    }
    try {
      window.localStorage.setItem(DIRECTORY_VIEW_KEY, next);
      setSelectedView(null);
      window.dispatchEvent(new Event(DIRECTORY_VIEW_CHANGE));
    } catch {
      setSelectedView(next);
    }
  }

  const entries = useMemo(
    () =>
      now
        ? friends.map((friend) => ({
            friend,
            status: getAvailability(friend, now),
          }))
        : [],
    [friends, now],
  );
  const isFree = (entry: Entry) =>
    entry.status.kind === "free" || entry.status.kind === "upcoming";
  const inYear = (friend: Friend) => year === "all" || friend.year === year;
  const yearEntries = entries.filter((e) => inYear(e.friend));
  const free = yearEntries.filter(isFree).length;
  const inClass = yearEntries.filter((e) => e.status.kind === "in-class").length;
  const shown = entries.filter(
    (entry) =>
      inYear(entry.friend) &&
      (filter === "all" ||
        (filter === "free"
          ? isFree(entry)
          : entry.status.kind === "in-class")) &&
      `${entry.friend.nickname} ${entry.friend.thaiName}`
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  const available = shown.filter(isFree);
  const studying = shown.filter((e) => e.status.kind === "in-class");
  const other = shown.filter((e) =>
    ["no-schedule", "out-of-term"].includes(e.status.kind),
  );
  const personal =
    now && personalFriend ? getAvailability(personalFriend, now) : null;
  return (
    <main id="main" className="main-container dashboard">
      <section className="workspace-heading">
        <h1>Friends</h1>
        <DateDisplay />
      </section>
      {personal?.next && (
        <aside className="own-strip">
          <CalendarDays className="own-icon" size={24} />
          <div>
            <span className="small-label">
              Your next class{sample ? " · preview" : ""}
            </span>
            <strong>
              {sample
                ? fixtureLabel(personal.next.session.name)
                : personal.next.session.name}
            </strong>
          </div>
          <div className="own-time">
            <strong>
              {personal.next.session.start}–{personal.next.session.end}
            </strong>
            <span>
              {sample
                ? fixtureLabel(personal.next.session.room)
                : personal.next.session.room}{" "}
              ·{" "}
              {personal.next.date === localParts(now!).date
                ? "Today"
                : nextLabel(personal.next, now!).split(",")[0]}
            </span>
          </div>
          <Link href="/my-timetable" aria-label="View My Timetable">
            My Timetable <ArrowRight size={18} />
          </Link>
        </aside>
      )}
      <section aria-label="Friends directory">
        <div className="toolbar">
          <SearchInput
            aria-label="Search friends by nickname"
            name="friend-search"
            autoComplete="off"
            spellCheck={false}
            placeholder="Search nicknames"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={query ? () => setQuery("") : undefined}
          />
          <div
            className="filters"
            role="group"
            aria-label="Filter by availability"
          >
            {[
              ["all", "Everyone", friends.filter(inYear).length],
              ["free", "Free now", free],
              ["class", "In class", inClass],
            ].map(([value, label, count]) => (
              <button
                key={value}
                aria-pressed={filter === value}
                onClick={() => setFilter(String(value))}
              >
                {label}
                <span>{now ? count : "–"}</span>
              </button>
            ))}
          </div>
          <div
            className="filters year-filters"
            role="group"
            aria-label="Filter by year"
          >
            <button
              aria-pressed={year === "all"}
              onClick={() => setYear("all")}
            >
              All years
            </button>
            {YEARS.map((y) => (
              <button
                key={y}
                aria-pressed={year === y}
                onClick={() => setYear(y)}
              >
                {yearLabel(y)}
              </button>
            ))}
          </div>
          <div
            className="view-toggle"
            role="group"
            aria-label="Directory layout"
          >
            {directoryViews.map(({ value, label, Icon }) => (
              <button
                key={value}
                aria-label={label}
                title={label}
                aria-pressed={view === value}
                onClick={() => changeView(value)}
              >
                <Icon size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
        {!now ? (
          <div className="friend-grid directory-skeleton" aria-label="Loading availability" aria-busy="true">
            {Array.from({ length: 6 }, (_, i) => (
              <div className="friend-skeleton" key={i}>
                <div />
                <div />
                <div />
              </div>
            ))}
          </div>
        ) : !friends.length ? (
          <div className="directory-empty">
            <BrandMark />
            <h2>No shared timetables yet</h2>
          </div>
        ) : !shown.length ? (
          <div className="empty-state">
            <SearchX size={32} />
            <h2>
              {query
                ? `No friends matching “${query}”`
                : filter === "class"
                  ? "No confirmed classes right now."
                  : filter === "all" && year !== "all"
                    ? `No friends in ${yearLabel(year)} yet.`
                    : !friends.length
                    ? "No friends yet."
                    : "No confirmed free time right now."}
            </h2>
            <Button
              variant="outline"
              onClick={() => {
                setQuery("");
                setFilter("all");
                setYear("all");
              }}
            >
              Show everyone
            </Button>
          </div>
        ) : (
          <div ref={groups} className={view === "list" ? "friend-list" : view === "compact" ? "directory-groups friend-compact" : "directory-groups"}>
            {available.length > 0 && (
              <section aria-labelledby="free-heading">
                <div className="section-title">
                  <h2 id="free-heading">
                    Free now
                  </h2>
                </div>
                <div className="free-people">
                  {available.map((e) => view === "compact"
                    ? <CompactFriendCard key={e.friend.id} {...e} sample={sample} />
                    : <FreePerson key={e.friend.id} {...e} now={now} />)}
                </div>
              </section>
            )}
            {studying.length > 0 && (
              <section
                className="class-section"
                aria-labelledby="class-heading"
              >
                <div className="section-title">
                  <h2 id="class-heading">
                    In class
                  </h2>
                </div>
                <div className="roster-head" aria-hidden="true">
                  <span>Friend</span>
                  <span>Current class</span>
                  <span>Availability</span>
                  <span>Next class</span>
                  <span />
                </div>
                <div className="class-roster">
                  {studying.map((e) => view === "compact"
                    ? <CompactFriendCard key={e.friend.id} {...e} sample={sample} />
                    : <ClassRow key={e.friend.id} {...e} now={now} sample={sample} />)}
                </div>
              </section>
            )}
            {other.length > 0 && (
              <section
                className="class-section"
                aria-labelledby="other-heading"
              >
                <div className="section-title">
                  <h2 id="other-heading">
                    No current schedule
                  </h2>
                </div>
                <div className="class-roster">
                  {other.map((e) => (
                    view === "compact" ? <CompactFriendCard key={e.friend.id} {...e} sample={sample} /> : <ClassRow key={e.friend.id} {...e} now={now} sample={sample} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
