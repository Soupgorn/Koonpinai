import { minutes, occursOn } from "./schedule";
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
    .filter(session => session.day === day && occursOn(session, date))
    .map(session => ({ start: minutes(session.start), end: minutes(session.end), id: friend.id })))
    .filter(session => session.start < to && session.end > from);
  const boundaries = [...new Set([from, to, ...classes.flatMap(session => [
    Math.max(from, session.start), Math.min(to, session.end),
  ])])].sort((a, b) => a - b);
  const stretches: {
    from: number; to: number; available: number; eligible: number;
    unknown: number; percent: number; qualifies: boolean;
    /** The people counted in `available`. */
    free: Friend[];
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
      free: known.filter(friend => !busy.has(friend.id)),
    });
    previousBusy = busy;
  }
  return stretches;
}

/** Free time inside a window (default 16:00–20:00), per person, averaged over the days they have a
 * known schedule. Overlapping classes count once. `fullDays` counts days with no class in the window. */
export function eveningFreeTime(
  people: Friend[], days: { day: number; date: string | null }[], from = 960, to = 1200,
) {
  const rows = people.map(friend => {
    let knownDays = 0, freeTotal = 0, fullDays = 0;
    for (const { day, date } of days) {
      if (!hasSharedSchedule(friend, date)) continue;
      knownDays++;
      const spans = friend.sessions
        .filter(s => s.day === day && occursOn(s, date))
        .map(s => [Math.max(from, minutes(s.start)), Math.min(to, minutes(s.end))] as const)
        .filter(([a, b]) => b > a)
        .sort((x, y) => x[0] - y[0]);
      let busy = 0, cursor = from;
      for (const [a, b] of spans) {
        busy += Math.max(0, b - Math.max(a, cursor));
        cursor = Math.max(cursor, b);
      }
      const free = to - from - busy;
      freeTotal += free;
      if (free === to - from) fullDays++;
    }
    return {
      friend, knownDays, fullDays,
      freeMinutes: knownDays ? Math.round(freeTotal / knownDays) : 0,
    };
  });
  return rows.sort((a, b) =>
    (b.knownDays > 0 ? 1 : 0) - (a.knownDays > 0 ? 1 : 0) ||
    b.freeMinutes - a.freeMinutes || b.fullDays - a.fullDays ||
    a.friend.nickname.localeCompare(b.friend.nickname));
}
