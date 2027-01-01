// The date picker's days (app/utils/calendar.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, addMonths, monthWeeks, today } from "../app/utils/calendar.ts";

test("a month on keeps the date, or takes the month's last day", () => {
  assert.equal(addMonths("2027-01-15", 1), "2027-02-15");
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2027-11-30", 3), "2028-02-29");
  assert.equal(addMonths("2027-03-31", -1), "2027-02-28");
  assert.equal(addDays("2027-12-31", 1), "2028-01-01");
});

test("every month is whole weeks from a Monday, holding all its days once", () => {
  for (let m = "2027-01-10", i = 0; i < 24; i++, m = addMonths(m, 1)) {
    const weeks = monthWeeks(m);
    assert.ok(
      weeks.every((w) => w.length === 7 && new Date(w[0]).getUTCDay() === 1),
      m,
    );
    const own = weeks.flat().filter((d) => d.startsWith(m.slice(0, 7)));
    const last = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
    assert.equal(own.length, last, m);
  }
  // Begins on a Monday and is exactly four weeks: no empty row before or after it.
  assert.equal(monthWeeks("2027-02-01").length, 4);
});

test("today is the reader's own day", () => {
  assert.equal(today(new Date(2027, 2, 1, 23, 30)), "2027-03-01");
});
