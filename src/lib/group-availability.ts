import { minutes } from "./schedule";
import type { Friend } from "./types";

export const GROUP_AVAILABILITY_THRESHOLD = 0.7;
export const EVERYONE_WEEKDAYS = [1, 2, 3, 4, 5] as const;

export function hasSharedSchedule(friend: Friend, date: string | null) {
  const { semester, published, timetable } = friend;
  return !!date && published && !!semester && timetable?.storageReady !== false &&
    semester.start <= date && date <= semester.end;
}

export function groupAvailability(
  people: Friend[], date: string | null, day: number, from: number, to: number,
  threshold = GROUP_AVAILABILITY_THRESHOLD,
) {
  const known = people.filter(friend => hasSharedSchedule(friend, date));
  const unknown = people.length - known.length;
  const classes = known.flatMap(friend => friend.sessions
    .filter(session => session.day === day)
    .map(session => ({ start: minutes(session.start), end: minutes(session.end), id: friend.id })))
    .filter(session => session.start < to && session.end > from);
  const boundaries = [...new Set([from, to, ...classes.flatMap(session => [
    Math.max(from, session.start), Math.min(to, session.end),
  ])])].sort((a, b) => a - b);
  const stretches: {
    from: number; to: number; available: number; eligible: number;
    unknown: number; percent: number; qualifies: boolean;
  }[] = [];
  let previousBusy: Set<string> | undefined;
  for (let i = 1; i < boundaries.length; i++) {
    const start = boundaries[i - 1], end = boundaries[i];
    const busy = new Set(classes.filter(s => s.start < end && s.end > start).map(s => s.id));
    const available = known.length - busy.size;
    const last = stretches.at(-1);
    if (last && previousBusy?.size === busy.size && [...busy].every(id => previousBusy?.has(id))) last.to = end;
    else stretches.push({
      from: start, to: end, available, eligible: people.length, unknown,
      percent: people.length ? available / people.length * 100 : 0,
      qualifies: people.length > 0 && available >= Math.ceil(people.length * threshold),
    });
    previousBusy = busy;
  }
  return stretches;
}
