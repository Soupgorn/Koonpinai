import assert from "node:assert/strict";
import test from "node:test";
import { EVERYONE_WEEKDAYS, groupAvailability, hasSharedSchedule } from "../src/lib/group-availability";
import { friends, sampleSessions, semester } from "../src/lib/data";

const date = semester.start;
const people = (available: number, busy: number, unknown = 0) =>
  Array.from({ length: available + busy + unknown }, (_, i) => ({
    ...friends[0], id: String(i), semester, published: i < available + busy,
    sessions: i >= available && i < available + busy ? [sampleSessions[0]] : [],
  }));

test("70% threshold rounds required people up and keeps unknown members in denominator", () => {
  for (const [available, busy, unknown, percent, qualifies] of [
    [2, 3, 0, 40, false], [3, 2, 0, 60, false], [4, 1, 0, 80, true],
    [5, 0, 0, 100, true], [7, 2, 1, 70, true], [8, 2, 0, 80, true],
    [0, 0, 0, 0, false],
  ] as const) {
    const [slot] = groupAvailability(people(available, busy, unknown), date, 1, 540, 600);
    assert.deepEqual([slot.available, slot.unknown, slot.percent, slot.qualifies],
      [available, unknown, percent, qualifies]);
  }
  assert.equal(groupAvailability(people(3, 2), date, 1, 540, 600, 0.6)[0].qualifies, true);
});

test("exact minute boundaries; overlapping and consecutive classes count a member once", () => {
  const list = people(3, 1);
  list[3].sessions = [["09:03", "09:30"], ["09:20", "09:45"], ["09:45", "09:47"]]
    .map(([start, end], i) => ({ ...sampleSessions[0], id: String(i), start, end }));
  assert.deepEqual(groupAvailability(list, date, 1, 540, 600)
    .map(s => [s.from, s.to, s.available]), [[540, 543, 4], [543, 587, 3], [587, 600, 4]]);
});

test("equal counts do not merge intervals when different people become busy", () => {
  const list = people(2, 2);
  list[2].sessions = [{ ...sampleSessions[0], start: "09:00", end: "09:30" }];
  list[3].sessions = [{ ...sampleSessions[0], start: "09:30", end: "10:00" }];
  assert.deepEqual(groupAvailability(list, date, 1, 540, 600)
    .map(s => [s.from, s.to, s.available]), [[540, 570, 3], [570, 600, 3]]);
});

test("published empty schedules are known only within term; Everyone displays weekdays", () => {
  const [empty, missing] = people(1, 0, 1);
  assert.equal(hasSharedSchedule(empty, date), true);
  assert.equal(hasSharedSchedule(empty, semester.end), true);
  assert.equal(hasSharedSchedule(empty, "2026-12-14"), false);
  assert.equal(hasSharedSchedule(missing, date), false);
  assert.deepEqual(EVERYONE_WEEKDAYS, [1, 2, 3, 4, 5]);
});
