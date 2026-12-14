import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aqiLevel,
  uvLevel,
  pollenLevel,
  airTempLevel,
  hourRisk,
  bestWindow,
  periodLevels,
  tips,
  schoolDay,
} from "../js/risk.js";
import { mergeHourly, getForecast, searchPlaces, localHourIso } from "../js/api.js";

const asthmaOnly = { asthma: true, allergies: false };
const both = { asthma: true, allergies: true };
const neither = { asthma: false, allergies: false };

test("AQI bands are stricter for people with asthma", () => {
  assert.equal(aqiLevel(40, true), 0);
  assert.equal(aqiLevel(75, true), 1);
  assert.equal(aqiLevel(75, false), 0);
  assert.equal(aqiLevel(120, true), 2);
  assert.equal(aqiLevel(160, true), 3);
  assert.equal(aqiLevel(null, true), null);
});

test("UV follows the WHO scale", () => {
  assert.deepEqual([1, 3, 6, 8, 11].map(uvLevel), [0, 1, 2, 3, 3]);
});

test("pollen bands differ by plant group", () => {
  assert.equal(pollenLevel(10, "grass"), 1);
  assert.equal(pollenLevel(10, "tree"), 0);
  assert.equal(pollenLevel(60, "weed"), 2);
  assert.equal(pollenLevel(2000, "tree"), 3);
});

test("cold and hot humid air raise the asthma level", () => {
  assert.equal(airTempLevel(10, 50), 0);
  assert.equal(airTempLevel(-2, 50), 1);
  assert.equal(airTempLevel(-12, 50), 2);
  assert.equal(airTempLevel(31, 75), 2);
});

test("UV alone never makes breathing risk High", () => {
  const r = hourRisk({ time: "2026-12-11T12:00", us_aqi: 20, uv_index: 9 }, neither);
  assert.equal(r.level, 1);
  assert.ok(r.factors.some((f) => f.key === "uv" && f.level === 3));
});

test("pollen only counts when the student has allergies", () => {
  const hour = { time: "2026-12-11T12:00", us_aqi: 20, grass_pollen: 50, temperature_2m: 15 };
  assert.equal(hourRisk(hour, asthmaOnly).level, 0);
  assert.equal(hourRisk(hour, both).level, 2);
});

test("best window finds the longest run of the lowest level", () => {
  const levels = { 7: 2, 8: 2, 9: 0, 10: 0, 11: 1, 12: 0, 13: 0, 14: 0, 15: 1 };
  const risks = Object.entries(levels).map(([h, level]) => ({
    time: `2026-12-11T${String(h).padStart(2, "0")}:00`,
    level,
    factors: [],
  }));
  assert.deepEqual(bestWindow(risks, 7, 21), { level: 0, fromHour: 12, toHour: 15 });
  assert.equal(bestWindow(risks, 22, 23), null);
});

test("school day periods take the worst hour in each period", () => {
  const risks = [7, 8, 11, 12, 13, 15, 16, 17].map((h) => ({
    time: `2026-12-11T${String(h).padStart(2, "0")}:00`,
    level: h === 8 ? 2 : 0,
    factors: h === 8 ? [{ key: "aqi", label: "Air quality", level: 2 }] : [],
  }));
  const [walk, lunch, after] = periodLevels(risks, schoolDay({ start: 9, lunch: 12, end: 15 }));
  assert.equal(walk.level, 2);
  assert.equal(walk.mainFactor, "Air quality");
  assert.equal(lunch.level, 0);
  assert.equal(after.level, 0);
});

test("tips always include the asthma plan reminder and never dosing", () => {
  const day = [hourRisk({ time: "2026-12-11T12:00", us_aqi: 130, temperature_2m: -3 }, asthmaOnly)];
  const out = tips(day, asthmaOnly);
  assert.ok(out[0].includes("asthma action plan"));
  assert.ok(out.some((t) => t.includes("indoor PE")));
  assert.ok(out.some((t) => t.includes("Cold air")));
  assert.ok(out.every((t) => !/\b(puffs?|mg|dose)\b/i.test(t)));
});

test("mergeHourly joins air and weather by time", () => {
  const air = { hourly: { time: ["2026-12-11T00:00", "2026-12-11T01:00"], us_aqi: [30, 40], uv_index: [0, 0] } };
  const weather = { hourly: { time: ["2026-12-11T00:00", "2026-12-11T01:00"], temperature_2m: [2, 1] } };
  assert.deepEqual(mergeHourly(air, weather), [
    { time: "2026-12-11T00:00", us_aqi: 30, uv_index: 0, temperature_2m: 2 },
    { time: "2026-12-11T01:00", us_aqi: 40, uv_index: 0, temperature_2m: 1 },
  ]);
});

function fakeFetch(routes) {
  return async (url) => {
    const host = new URL(url).host;
    const body = routes[host];
    return { ok: body !== undefined, status: body ? 200 : 404, json: async () => body ?? {} };
  };
}

test("getForecast asks both feeds and reports when pollen is missing", async () => {
  const f = fakeFetch({
    "air-quality-api.open-meteo.com": {
      timezone: "America/New_York",
      hourly: { time: ["2026-12-11T09:00"], us_aqi: [55], grass_pollen: [null] },
    },
    "api.open-meteo.com": { hourly: { time: ["2026-12-11T09:00"], temperature_2m: [3] } },
  });
  const result = await getForecast({ latitude: 40.78, longitude: -73.97 }, f);
  assert.equal(result.timezone, "America/New_York");
  assert.equal(result.hasPollen, false);
  assert.equal(result.hours[0].us_aqi, 55);
});

test("searchPlaces maps geocoding results", async () => {
  const f = fakeFetch({
    "geocoding-api.open-meteo.com": {
      results: [{ name: "Brooklyn", admin1: "New York", country: "United States", latitude: 40.65, longitude: -73.95 }],
    },
  });
  assert.deepEqual(await searchPlaces("Brooklyn", f), [
    { name: "Brooklyn", region: "New York, United States", latitude: 40.65, longitude: -73.95 },
  ]);
});

test("localHourIso gives the place's local hour", () => {
  const now = new Date("2026-12-11T15:30:00Z");
  assert.equal(localHourIso("America/New_York", now), "2026-12-11T10:00");
  assert.equal(localHourIso("Europe/Riga", now), "2026-12-11T17:00");
});

test("school day follows the student's own times", () => {
  assert.deepEqual(
    schoolDay({ start: 8, lunch: 12, end: 15 }).map((p) => [p.from, p.to]),
    [[7, 8], [12, 13], [15, 17]],
  );
  assert.deepEqual(
    schoolDay({ start: 9, lunch: 13, end: 16 }).map((p) => [p.from, p.to]),
    [[8, 9], [13, 14], [16, 18]],
  );
});

test("school day fixes impossible times instead of breaking", () => {
  const [walk, lunch, after] = schoolDay({ start: 10, lunch: 7, end: 9 });
  assert.equal(walk.to, 10);
  assert.ok(after.from > walk.to);
  assert.ok(lunch.from >= 10 && lunch.from < after.from);
  assert.deepEqual(schoolDay({ start: "x" }).map((p) => p.from), [7, 12, 15]);
});

// ---------- v2 tests ----------
import { bestSlot, levelForEffort, verdict, dailySummaries, breatheScore, diaryInsights, diaryStreak } from "../js/risk.js";

const mk = (h, level, day = "2026-12-14") => ({ time: `${day}T${String(h).padStart(2, "0")}:00`, level, factors: [] });

test("bestSlot picks the block with the lowest worst hour", () => {
  const risks = [mk(7, 2), mk(8, 1), mk(9, 0), mk(10, 0), mk(11, 1)];
  assert.deepEqual(bestSlot(risks, 2), { fromHour: 9, toHour: 11, level: 0, total: 0 });
});

test("bestSlot skips blocks with a gap in the hours", () => {
  const risks = [mk(7, 0), mk(9, 0), mk(10, 1)];
  assert.deepEqual(bestSlot(risks, 2), { fromHour: 9, toHour: 11, level: 1, total: 1 });
});

test("hard exercise makes the level one step stricter", () => {
  assert.equal(levelForEffort(0, 2), 0);
  assert.equal(levelForEffort(1, 2), 2);
  assert.equal(levelForEffort(3, 2), 3);
  assert.equal(levelForEffort(1, 1), 1);
  assert.equal(verdict(1, 2).title, "Keep it short");
});

test("dailySummaries groups by day and uses daytime hours", () => {
  const hours = [
    { time: "2026-12-14T03:00", us_aqi: 160, temperature_2m: 2 },
    { time: "2026-12-14T10:00", us_aqi: 40, temperature_2m: 8 },
    { time: "2026-12-15T10:00", us_aqi: 70, temperature_2m: 5 },
  ];
  const risks = [mk(3, 3), mk(10, 0), mk(10, 1, "2026-12-15")];
  const days = dailySummaries(risks, hours);
  assert.equal(days.length, 2);
  assert.equal(days[0].level, 0);
  assert.equal(days[0].peakAqi, 40);
  assert.equal(days[1].level, 1);
});

test("breatheScore turns AQI into 0-100", () => {
  assert.equal(breatheScore(0), 100);
  assert.equal(breatheScore(100), 50);
  assert.equal(breatheScore(300), 0);
  assert.equal(breatheScore(null), null);
});

test("diaryStreak counts back from the latest day", () => {
  const e = ["2026-12-10", "2026-12-12", "2026-12-13", "2026-12-14"].map((date) => ({ date }));
  assert.equal(diaryStreak(e), 3);
  assert.equal(diaryStreak([]), 0);
});

test("diaryInsights spots worse days with poorer air", () => {
  const e = [
    { date: "2026-12-10", feeling: 0, level: 0 }, { date: "2026-12-11", feeling: 0, level: 0 }, { date: "2026-12-12", feeling: 0, level: 0 },
    { date: "2026-12-13", feeling: 2, level: 2 }, { date: "2026-12-14", feeling: 2, level: 2 }, { date: "2026-12-15", feeling: 1, level: 1 },
  ];
  assert.match(diaryInsights(e).message, /felt worse/);
  assert.match(diaryInsights(e.slice(0, 2)).message, /Log 3 more days/);
});
