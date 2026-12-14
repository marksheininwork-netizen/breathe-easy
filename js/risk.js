// Breathe Easy risk model.
// Pure functions only, so they can be tested without a browser or network.

export const LEVELS = [
  { id: 0, name: "Low", word: "low" },
  { id: 1, name: "Moderate", word: "moderate" },
  { id: 2, name: "High", word: "high" },
  { id: 3, name: "Very high", word: "very high" },
];

// Bands are [moderate, high, veryHigh] lower bounds.
function band(value, [moderate, high, veryHigh]) {
  if (value == null || Number.isNaN(value)) return null;
  if (value >= veryHigh) return 3;
  if (value >= high) return 2;
  if (value >= moderate) return 1;
  return 0;
}

// US AQI. People with asthma are a "sensitive group", so their bands start lower.
export function aqiLevel(aqi, sensitive) {
  return sensitive ? band(aqi, [51, 101, 151]) : band(aqi, [101, 151, 201]);
}

// WHO UV index scale: 0-2 low, 3-5 moderate, 6-7 high, 8+ very high.
export function uvLevel(uv) {
  return band(uv, [3, 6, 8]);
}

// Pollen counts in grains per cubic metre, banded like the
// National Allergy Bureau scale for trees, grasses and weeds.
export const POLLEN = {
  alder_pollen: { label: "Alder pollen", group: "tree" },
  birch_pollen: { label: "Birch pollen", group: "tree" },
  olive_pollen: { label: "Olive pollen", group: "tree" },
  grass_pollen: { label: "Grass pollen", group: "grass" },
  mugwort_pollen: { label: "Mugwort pollen", group: "weed" },
  ragweed_pollen: { label: "Ragweed pollen", group: "weed" },
};

const POLLEN_BANDS = {
  tree: [15, 90, 1500],
  grass: [5, 20, 200],
  weed: [10, 50, 500],
};

export function pollenLevel(count, group) {
  return band(count, POLLEN_BANDS[group]);
}

// Cold, dry air and hot, humid air are both common asthma triggers.
export function airTempLevel(tempC, humidity) {
  if (tempC == null) return null;
  if (tempC <= -10) return 2;
  if (tempC <= 0) return 1;
  if (tempC >= 30 && humidity != null && humidity >= 70) return 2;
  if (tempC >= 27 && humidity != null && humidity >= 80) return 1;
  return 0;
}

// One hour of data in, a list of factors and an overall level out.
// hour: { time, us_aqi, pm2_5, ozone, uv_index, temperature_2m,
//         relative_humidity_2m, ...pollen }
// profile: { asthma: boolean, allergies: boolean }
export function hourRisk(hour, profile) {
  const factors = [];

  const aqi = aqiLevel(hour.us_aqi, profile.asthma);
  if (aqi != null) {
    factors.push({
      key: "aqi",
      label: "Air quality",
      level: aqi,
      detail: `US AQI ${Math.round(hour.us_aqi)}`,
    });
  }

  if (profile.asthma) {
    const temp = airTempLevel(hour.temperature_2m, hour.relative_humidity_2m);
    if (temp != null) {
      factors.push({
        key: "temp",
        label: hour.temperature_2m <= 0 ? "Cold air" : "Air temperature",
        level: temp,
        detail: `${Math.round(hour.temperature_2m)}°C`,
      });
    }
  }

  if (profile.allergies) {
    for (const [key, info] of Object.entries(POLLEN)) {
      const level = pollenLevel(hour[key], info.group);
      if (level != null && level > 0) {
        factors.push({
          key,
          label: info.label,
          level,
          detail: `${Math.round(hour[key])} grains/m³`,
        });
      }
    }
  }

  const uv = uvLevel(hour.uv_index);
  if (uv != null) {
    factors.push({
      key: "uv",
      label: "UV",
      level: uv,
      detail: `UV index ${hour.uv_index.toFixed(1)}`,
    });
  }

  // UV doesn't affect breathing, so it only raises the overall level
  // to Moderate at most; sun advice still shows in the tips.
  const level = factors.reduce((max, f) => {
    const counted = f.key === "uv" ? Math.min(f.level, 1) : f.level;
    return Math.max(max, counted);
  }, 0);

  return { time: hour.time, level, factors };
}

export function hourOf(isoLocal) {
  // Open-Meteo returns local times like "2026-12-11T14:00" when timezone=auto.
  return Number(isoLocal.slice(11, 13));
}

export function dateOf(isoLocal) {
  return isoLocal.slice(0, 10);
}

// Finds the longest run of hours with the lowest level between fromHour and
// toHour (inclusive start, exclusive end) on one day.
export function bestWindow(risks, fromHour = 7, toHour = 21) {
  const hours = risks.filter((r) => {
    const h = hourOf(r.time);
    return h >= fromHour && h < toHour;
  });
  if (hours.length === 0) return null;

  const lowest = Math.min(...hours.map((r) => r.level));
  let best = null;
  let run = null;

  for (const r of hours) {
    const h = hourOf(r.time);
    if (r.level === lowest) {
      if (run && h === run.toHour) {
        run.toHour = h + 1;
      } else {
        run = { fromHour: h, toHour: h + 1 };
      }
      if (!best || run.toHour - run.fromHour > best.toHour - best.fromHour) {
        best = { ...run };
      }
    } else {
      run = null;
    }
  }

  return { level: lowest, ...best };
}

// The parts of a school day a student is most often outside, built from
// the student's own times (whole hours, 24-hour clock).
export const DEFAULT_SCHOOL = { start: 8, lunch: 12, end: 15 };

export function schoolDay(times = DEFAULT_SCHOOL) {
  const start = clampHour(times.start, DEFAULT_SCHOOL.start);
  const end = Math.max(start + 1, clampHour(times.end, DEFAULT_SCHOOL.end));
  let lunch = clampHour(times.lunch, DEFAULT_SCHOOL.lunch);
  if (lunch < start || lunch >= end) lunch = Math.min(end - 1, Math.max(start, DEFAULT_SCHOOL.lunch));
  return [
    { label: "Walk to school", from: Math.max(0, start - 1), to: start },
    { label: "Lunch and recess", from: lunch, to: lunch + 1 },
    { label: "After school", from: end, to: Math.min(24, end + 2) },
  ];
}

function clampHour(h, fallback) {
  const n = Number(h);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}

export const SCHOOL_DAY = schoolDay();

export function periodLevels(risks, periods = SCHOOL_DAY) {
  return periods.map((p) => {
    const inside = risks.filter((r) => {
      const h = hourOf(r.time);
      return h >= p.from && h < p.to;
    });
    const level = inside.length ? Math.max(...inside.map((r) => r.level)) : null;
    const top = inside
      .flatMap((r) => r.factors)
      .filter((f) => f.key !== "uv" || f.level >= 2)
      .sort((a, b) => b.level - a.level)[0];
    return { ...p, level, mainFactor: level > 0 && top ? top.label : null };
  });
}

// Plain advice. General tips only: never dosing or medical instructions.
export function tips(dayRisks, profile) {
  const maxOf = (key) =>
    Math.max(
      -1,
      ...dayRisks.flatMap((r) => r.factors.filter((f) => f.key === key).map((f) => f.level)),
    );
  const pollenMax = Math.max(
    -1,
    ...dayRisks.flatMap((r) =>
      r.factors.filter((f) => f.key in POLLEN).map((f) => f.level),
    ),
  );

  const out = [];
  const aqi = maxOf("aqi");
  const temp = maxOf("temp");
  const uv = maxOf("uv");

  if (profile.asthma) {
    out.push("Keep your reliever inhaler with you and follow your asthma action plan.");
  }
  if (aqi >= 2) {
    out.push("Air quality gets poor today. Choose indoor PE or sport if you can, and save hard exercise for the best hours.");
  } else if (aqi === 1 && profile.asthma) {
    out.push("Air quality is only fair. Take it easier outside and notice if your chest feels tight.");
  }
  if (temp >= 1 && profile.asthma) {
    out.push("Cold air can set off asthma. A scarf over your nose and mouth warms the air you breathe.");
  }
  if (pollenMax >= 2) {
    out.push("Pollen is high. Keep windows closed, wear sunglasses outside, and wash your face and hands when you get in.");
  } else if (pollenMax === 1) {
    out.push("There's some pollen about. Showering after time outside keeps it off your pillow tonight.");
  }
  if (uv >= 2) {
    out.push("UV is high around midday. Use sunscreen and a hat if you're outside at lunch.");
  } else if (uv === 1) {
    out.push("UV is moderate. Sunscreen helps if you'll be out for long.");
  }
  if (aqi <= 0 && pollenMax <= 0 && temp <= 0) {
    out.push("It's a good day to be outside. Fresh air and a walk can help with stress before exams.");
  }
  return out;
}

// ---------- v2: days, activities, verdicts ----------

// Activities a student might plan. "effort" makes the advice stricter:
// hard exercise means breathing more air, faster, through the mouth.
export const ACTIVITIES = {
  walk: { label: "Walk to school", hours: 1, effort: 1, icon: "🚶" },
  recess: { label: "Recess or lunch outside", hours: 1, effort: 1, icon: "🏀" },
  pe: { label: "PE or sports practice", hours: 2, effort: 2, icon: "⚽" },
  run: { label: "Run or bike ride", hours: 1, effort: 2, icon: "🏃" },
  park: { label: "Time at the park", hours: 3, effort: 1, icon: "🌳" },
  study: { label: "Study outside", hours: 2, effort: 0, icon: "📚" },
};

// Hard exercise counts as one level worse, capped at Very high.
export function levelForEffort(level, effort) {
  if (level == null) return null;
  return effort >= 2 && level >= 1 ? Math.min(3, level + 1) : level;
}

// Best block of `hours` consecutive hours between fromHour and toHour on one
// day: the block whose worst hour is lowest, then the lowest total, then the earliest.
export function bestSlot(dayRisks, hours = 1, fromHour = 7, toHour = 21) {
  const inRange = dayRisks
    .filter((r) => hourOf(r.time) >= fromHour && hourOf(r.time) < toHour)
    .sort((a, b) => a.time.localeCompare(b.time));
  let best = null;
  for (let i = 0; i + hours <= inRange.length; i++) {
    const block = inRange.slice(i, i + hours);
    const contiguous = block.every((r, j) => j === 0 || hourOf(r.time) === hourOf(block[j - 1].time) + 1);
    if (!contiguous) continue;
    const worst = Math.max(...block.map((r) => r.level));
    const total = block.reduce((s, r) => s + r.level, 0);
    if (!best || worst < best.level || (worst === best.level && total < best.total)) {
      best = { fromHour: hourOf(block[0].time), toHour: hourOf(block[0].time) + hours, level: worst, total };
    }
  }
  return best;
}

export const VERDICTS = [
  { title: "Go for it", text: "The air is easy to breathe. Enjoy being outside." },
  { title: "Take it easier", text: "It's fine to go out. Pace yourself and keep your inhaler close." },
  { title: "Keep it short", text: "Short trips are okay. Move hard exercise indoors if you can." },
  { title: "Stay in if you can", text: "Plan indoor activities and follow your action plan if you feel symptoms." },
];

export function verdict(level, effort = 1) {
  return VERDICTS[levelForEffort(level, effort) ?? 0];
}

// One summary per day for the week view (daytime hours only, 7 AM to 9 PM).
export function dailySummaries(risks, hours = []) {
  const byDate = new Map();
  risks.forEach((r, i) => {
    const d = dateOf(r.time);
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d).push({ risk: r, hour: hours[i] || {} });
  });
  return [...byDate.entries()].map(([date, items]) => {
    const day = items.filter(({ risk }) => hourOf(risk.time) >= 7 && hourOf(risk.time) < 21);
    const use = day.length ? day : items;
    const level = Math.max(...use.map(({ risk }) => risk.level));
    const nums = (k) => use.map(({ hour }) => hour[k]).filter((v) => v != null);
    const max = (k) => (nums(k).length ? Math.max(...nums(k)) : null);
    const min = (k) => (nums(k).length ? Math.min(...nums(k)) : null);
    const top = use
      .flatMap(({ risk }) => risk.factors)
      .filter((f) => f.key !== "uv")
      .sort((a, b) => b.level - a.level)[0];
    const window = bestWindow(use.map(({ risk }) => risk), 7, 21);
    return {
      date,
      level,
      peakAqi: max("us_aqi"),
      tempMax: max("temperature_2m"),
      tempMin: min("temperature_2m"),
      uvMax: max("uv_index"),
      rainMax: max("precipitation_probability"),
      mainFactor: level > 0 && top && top.level > 0 ? top.label : null,
      window,
    };
  });
}

// Air quality as a 0-100 "breathe score" (100 = cleanest), for the gauge.
export function breatheScore(aqi) {
  if (aqi == null) return null;
  return Math.max(0, Math.min(100, Math.round(100 - aqi / 2)));
}

// ---------- v2: symptom diary insights ----------

// entries: [{ date, feeling: 0 good | 1 okay | 2 bad, inhaler: number, level }]
export function diaryInsights(entries) {
  const withLevel = entries.filter((e) => e.level != null && e.feeling != null);
  const out = { count: entries.length, streak: diaryStreak(entries), byLevel: [], message: null };
  for (const lvl of [0, 1, 2, 3]) {
    const group = withLevel.filter((e) => e.level === lvl);
    if (group.length) {
      out.byLevel.push({
        level: lvl,
        days: group.length,
        badShare: group.filter((e) => e.feeling === 2).length / group.length,
        avgInhaler: group.reduce((s, e) => s + (e.inhaler || 0), 0) / group.length,
      });
    }
  }
  const low = out.byLevel.find((b) => b.level === 0);
  const higher = out.byLevel.filter((b) => b.level >= 1);
  const hiDays = higher.reduce((s, b) => s + b.days, 0);
  if (withLevel.length < 5) {
    out.message = `Log ${5 - withLevel.length} more day${5 - withLevel.length === 1 ? "" : "s"} to see how the air affects you.`;
  } else if (low && hiDays) {
    const hiBad = higher.reduce((s, b) => s + b.badShare * b.days, 0) / hiDays;
    if (hiBad > low.badShare + 0.15) {
      out.message = "You've felt worse on days with poorer air. Planning around the best hours may really help you.";
    } else {
      out.message = "So far the air level doesn't seem to change how you feel much. Keep logging to be sure.";
    }
  } else {
    out.message = "Keep logging on different kinds of days to spot a pattern.";
  }
  return out;
}

export function diaryStreak(entries, today = null) {
  const dates = new Set(entries.map((e) => e.date));
  let d = today || [...dates].sort().pop();
  if (!d) return 0;
  let n = 0;
  while (dates.has(d)) {
    n++;
    const t = new Date(`${d}T12:00:00Z`);
    if (Number.isNaN(t.getTime())) break;
    t.setUTCDate(t.getUTCDate() - 1);
    d = t.toISOString().slice(0, 10);
  }
  return n;
}
