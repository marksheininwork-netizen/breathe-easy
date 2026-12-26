import {
  LEVELS, hourRisk, hourOf, dateOf, bestWindow, periodLevels, tips, schoolDay, DEFAULT_SCHOOL, POLLEN,
  ACTIVITIES, bestSlot, levelForEffort, verdict, dailySummaries, breatheScore, diaryInsights,
} from "./risk.js";
import { searchPlaces, getForecast, localHourIso } from "./api.js?v=checkpoint-20261226";
import { POLLUTANTS, pollutantLevel, weatherOf, LEARN, FEELINGS, SYMPTOMS } from "./content.js";
import { drawGauge, drawHourChart } from "./chart.js";
import { coverage, candidateSlots, compareSlots, MAX_AGE_MS } from "./compare.js?v=checkpoint-20261226";

const $ = (id) => document.getElementById(id);
const STORE = "breathe-easy:v2";
const OLD_STORE = "breathe-easy:v1";

const state = {
  profile: { asthma: true, allergies: true },
  school: { ...DEFAULT_SCHOOL },
  place: null,
  saved: [],
  units: "c",
  theme: "system",
  size: 1,
  activity: "walk",
  metric: "level",
  diary: [],
  plan: { green: "", yellow: "", red: "", contact: "" },
  welcomed: false,
  forecast: null,
  computed: null,
  fetchedAt: null,
  draft: { feeling: null, symptoms: [], puffs: 0, note: "" },
};

// ---------- storage ----------
const KEEP = ["profile", "school", "place", "saved", "units", "theme", "size", "activity", "diary", "plan", "welcomed"];
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(KEEP.map((k) => [k, state[k]]))));
  } catch { /* private mode: still works without saving */ }
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || localStorage.getItem(OLD_STORE) || "null");
    if (!saved) return;
    for (const k of KEEP) if (saved[k] != null) state[k] = typeof state[k] === "object" && !Array.isArray(state[k]) && state[k] ? { ...state[k], ...saved[k] } : saved[k];
    if (saved.place && !localStorage.getItem(STORE)) state.welcomed = true; // v1 users skip onboarding
  } catch { /* ignore broken data */ }
}

// ---------- helpers ----------
const hourLabel = (h) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 || h === 24 ? "AM" : "PM"}`;
const temp = (c) => (c == null ? "–" : state.units === "f" ? `${Math.round((c * 9) / 5 + 32)}°F` : `${Math.round(c)}°C`);
const todayKey = () => (state.forecast ? dateOf(localHourIso(state.forecast.timezone)) : new Date().toISOString().slice(0, 10));
function make(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "style") n.style.cssText = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.filter((k) => k != null));
  return n;
}
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 2600);
}
const setStatus = (t) => ($("status").textContent = t);
const dayName = (date, i) => (i === 0 ? "Today" : i === 1 ? "Tomorrow" : new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" }));
const shortDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// ---------- theme / size ----------
function applyLook() {
  const dark = state.theme === "dark" || (state.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.style.setProperty("--scale", state.size);
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0b1215" : "#1f7a5a";
  const mark = (group, attr, val) =>
    $(group).querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset[attr] === String(val))));
  mark("units", "units", state.units);
  mark("theme", "theme", state.theme);
  mark("textsize", "size", state.size);
}

// ---------- routing ----------
const TABS = ["today", "week", "plan", "diary", "learn"];
function route() {
  const tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "today";
  document.querySelectorAll(".view").forEach((v) => (v.hidden = v.dataset.view !== tab));
  document.querySelectorAll(".tabs a").forEach((a) => (a.dataset.tab === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (tab === "diary") renderDiary();
  window.scrollTo({ top: 0 });
}

// ---------- places ----------
function placeLabel(p) {
  return [p.name, p.region].filter(Boolean).join(", ");
}
const isSaved = (p) => state.saved.some((s) => s.latitude === p.latitude && s.longitude === p.longitude);
function toggleSaved(p) {
  state.saved = isSaved(p) ? state.saved.filter((s) => !(s.latitude === p.latitude && s.longitude === p.longitude)) : [...state.saved, p].slice(-8);
  save();
  renderSaved();
  toast(isSaved(p) ? `Saved ${p.name}` : `Removed ${p.name}`);
}
function placeRow(p, onPick) {
  const star = make("button", { type: "button", class: "star", "aria-label": `Save ${p.name}`, text: isSaved(p) ? "★" : "☆" });
  star.addEventListener("click", () => {
    toggleSaved(p);
    star.textContent = isSaved(p) ? "★" : "☆";
  });
  return make("li", {}, make("button", { type: "button", class: "pick", onclick: () => onPick(p) }, p.name, make("span", { text: p.region || "Near you" })), star);
}
function renderSaved() {
  $("saved-places").replaceChildren(...state.saved.map((p) => placeRow(p, choosePlace)));
  $("saved-empty").hidden = state.saved.length > 0;
}
async function onSearch(e) {
  e.preventDefault();
  const name = $("place").value.trim();
  if (name.length < 2) return ($("place-status").textContent = "Type at least two letters.");
  $("place-status").textContent = "Searching…";
  $("places").replaceChildren();
  try {
    const found = await searchPlaces(name);
    $("place-status").textContent = found.length ? "Pick your place:" : `Couldn't find "${name}". Try a nearby city.`;
    $("places").replaceChildren(...found.map((p) => placeRow(p, choosePlace)));
  } catch (err) {
    $("place-status").textContent = `Search isn't working right now (${err.message}).`;
  }
}
function onLocate() {
  if (!navigator.geolocation) return ($("place-status").textContent = "This browser can't share location. Search instead.");
  $("place-status").textContent = "Finding you…";
  navigator.geolocation.getCurrentPosition(
    (pos) => choosePlace({ name: "My location", region: "", latitude: Math.round(pos.coords.latitude * 100) / 100, longitude: Math.round(pos.coords.longitude * 100) / 100 }),
    () => ($("place-status").textContent = "Couldn't get your location. Search for your town instead."),
    { timeout: 10000, maximumAge: 600000 },
  );
}
async function choosePlace(p) {
  state.place = p;
  save();
  $("place-dialog").close();
  $("places").replaceChildren();
  $("place-status").textContent = "";
  await refresh();
}

// ---------- forecast ----------
let refreshSequence = 0;
function clearForecast(message) {
  state.forecast = null; state.computed = null; state.fetchedAt = null;
  $("today-content").hidden = true;
  $("empty").hidden = false;
  $("days").replaceChildren(make("li", {class:"card muted",text:"Forecast unavailable. Refresh before using the weekly outlook."}));
  $("plan-result").replaceChildren(make("p", {class:"muted",text:"No current forecast available. Refresh before planning."}));
  renderCompare();
  setStatus(message);
}
async function refresh() {
  if (!state.place) return renderEmpty();
  $("place-name").textContent = state.place.name;
  $("refresh-forecast-row").hidden = false;
  const sequence = ++refreshSequence;
  clearForecast(`Checking the air in ${state.place.name}…`);
  try {
    const forecast = await getForecast(state.place);
    if (sequence !== refreshSequence) return;
    const fetchedAt = new Date();
    if (coverage(forecast.hours, localHourIso(forecast.timezone), fetchedAt) !== "available") {
      clearForecast("Current air quality is missing. No activity recommendation is available. Try refreshing.");
      return;
    }
    state.forecast = forecast;
    state.fetchedAt = fetchedAt;
    setStatus(`Forecast received ${fetchedAt.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}. Not a live air-quality measurement.`);
    renderAll();
  } catch (err) {
    if (sequence !== refreshSequence) return;
    clearForecast("Forecast unavailable. Check your connection and refresh before planning.");
  }
}
function compute() {
  const { hours, timezone, hasPollen } = state.forecast;
  const risks = hours.map((h) => hourRisk(h, state.profile));
  const nowIso = localHourIso(timezone);
  const today = dateOf(nowIso);
  let nowIdx = risks.findIndex((r) => r.time === nowIso);
  if (nowIdx < 0) nowIdx = Math.max(0, risks.findIndex((r) => dateOf(r.time) === today));
  state.computed = { hours, risks, nowIdx, today, hasPollen, days: dailySummaries(risks, hours) };
}
function renderEmpty() {
  $("empty").hidden = false;
  $("today-content").hidden = true;
  $("place-name").textContent = "Choose a place";
  $("days").replaceChildren(make("li", { class: "card muted", text: "Choose a place to see the week." }));
}
function renderAll() {
  if (!state.forecast?.hours.length) return setStatus("No forecast came back for this place.");
  if (coverage(state.forecast.hours,localHourIso(state.forecast.timezone),state.fetchedAt)!=="available") {
    clearForecast("Current forecast missing or stale. Refresh before planning.");return;
  }
  compute();
  renderToday();
  renderWeek();
  renderPlan();
  renderDiary();
}

function renderToday() {
  const { hours, risks, nowIdx, today, hasPollen } = state.computed;
  const now = risks[nowIdx];
  const h = hours[nowIdx];
  $("empty").hidden = true;
  $("today-content").hidden = false;

  const lvl = LEVELS[now.level];
  const v = verdict(now.level, 1);
  const hero = $("hero");
  hero.style.setProperty("--lvl", `var(--l${now.level})`);
  hero.style.setProperty("--lvl-bg", `var(--l${now.level}-bg)`);
  $("hero-when").textContent = `Right now in ${state.place.name}`;
  $("hero-level").textContent = lvl.name;
  $("verdict-title").textContent = `${v.title}.`;
  $("verdict-text").textContent = v.text;
  drawGauge($("gauge"), breatheScore(h.us_aqi), now.level, `${lvl.name}. ${v.title}.`);
  $("factors").replaceChildren(
    ...[...now.factors].sort((a, b) => b.level - a.level).map((f) => make("li", { class: `l${f.level}`, text: `${f.label}: ${LEVELS[f.level].word}` })),
  );

  const [wIcon, wWord] = weatherOf(h.weather_code);
  $("weather-row").replaceChildren(
    make("div", { class: "wx" }, make("b", { text: `${wIcon} ${temp(h.temperature_2m)}` }), make("span", { text: wWord })),
    make("div", { class: "wx" }, make("b", { text: temp(h.apparent_temperature) }), make("span", { text: "Feels like" })),
    make("div", { class: "wx" }, make("b", { text: h.wind_speed_10m == null ? "–" : `${Math.round(state.units === "f" ? h.wind_speed_10m * 0.621 : h.wind_speed_10m)}` }), make("span", { text: state.units === "f" ? "Wind mph" : "Wind km/h" })),
    make("div", { class: "wx" }, make("b", { text: h.precipitation_probability == null ? "–" : `${h.precipitation_probability}%` }), make("span", { text: "Rain chance" })),
  );

  // Best time
  const validAQI = new Set(hours.filter(h=>Number.isFinite(h.us_aqi)&&h.us_aqi>=0).map(h=>h.time));
  const laterToday = risks.filter((r, i) => i >= nowIdx && dateOf(r.time) === today && validAQI.has(r.time));
  let win = bestWindow(laterToday, Math.max(7, hourOf(now.time)), 21);
  let when = "today";
  if (!win) {
    win = bestWindow(risks.filter((r) => dateOf(r.time) > today).slice(0, 24).filter(r=>validAQI.has(r.time)), 7, 21);
    when = "tomorrow";
  }
  $("best").textContent = win ? `${hourLabel(win.fromHour)} – ${hourLabel(win.toHour)} ${when}` : "No daytime forecast yet";
  $("best-sub").textContent = win ? `The level stays ${LEVELS[win.level].word} for ${win.toHour - win.fromHour} hour${win.toHour - win.fromHour > 1 ? "s" : ""}. This is a forecast, not a guarantee of suitable conditions.` : "";

  // School day
  const todayRisks = risks.filter((r) => dateOf(r.time) === today);
  $("school").replaceChildren(
    ...periodLevels(todayRisks, schoolDay(state.school)).map((p) =>
      make("li", { class: p.level == null ? "" : `l${p.level}` },
        make("div", {}, p.label, make("span", { class: "t-when", text: `${hourLabel(p.from)} – ${hourLabel(p.to)}${p.mainFactor ? ` · ${p.mainFactor}` : ""}` })),
        make("span", { class: "t-lvl", text: p.level == null ? "No data" : LEVELS[p.level].name }),
      ),
    ),
  );

  renderChart();

  // Tips
  $("tips").replaceChildren(...tips(laterToday.length ? laterToday : todayRisks, state.profile).map((t) => make("li", { text: t })));
  $("pollen-note").hidden = !(state.profile.allergies && !hasPollen);

  // Pollutants
  $("pollutants").replaceChildren(
    ...POLLUTANTS.filter((p) => h[p.key] != null).map((p) => {
      const value = h[p.key];
      const l = pollutantLevel(value, p.bands);
      const btn = make("button", { type: "button", class: `pollutant l${l}`, "aria-expanded": "false" },
        make("div", { class: "p-name", text: `${p.name} · ${LEVELS[l].word}` }),
        make("div", { class: "p-val" }, String(Math.round(value)), make("span", { class: "p-unit", text: p.unit })),
        make("div", { class: "p-bar" }, make("i", { style: `--w:${Math.min(100, (value / p.bands[2]) * 100)}%` })),
        make("div", { class: "p-what", text: p.what }),
      );
      btn.addEventListener("click", () => btn.setAttribute("aria-expanded", String(btn.getAttribute("aria-expanded") !== "true")));
      return btn;
    }),
  );

  // Pollen detail
  const pollenItems = Object.entries(POLLEN).filter(([k]) => h[k] != null);
  $("pollen-card").hidden = !(state.profile.allergies && pollenItems.length);
  $("pollen").replaceChildren(
    ...pollenItems.map(([k, info]) => {
      const f = now.factors.find((x) => x.key === k);
      const l = f ? f.level : 0;
      return make("div", { class: `pollutant l${l}` },
        make("div", { class: "p-name", text: `${info.label} · ${LEVELS[l].word}` }),
        make("div", { class: "p-val" }, String(Math.round(h[k])), make("span", { class: "p-unit", text: "grains/m³" })),
      );
    }),
  );

  $("updated").textContent = `Updated ${state.fetchedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · Forecast by Open-Meteo`;
}

const TEMP_OFFSET = 30; // lets the bars show temperatures below zero
function renderChart() {
  const { hours, risks, nowIdx } = state.computed;
  const slice = risks.slice(nowIdx, nowIdx + 24);
  const m = state.metric;
  const points = slice.map((r, i) => {
    const h = hours[nowIdx + i];
    const label = i === 0 ? "Now" : hourLabel(hourOf(r.time));
    const word = LEVELS[r.level].name;
    if (m === "level") return { label, value: r.level + 1, level: r.level, detail: `${word}${r.factors.length ? ` · AQI ${Math.round(h.us_aqi ?? 0)}` : ""}` };
    if (m === "temperature_2m") {
      const t = h.temperature_2m ?? 0;
      const shown = state.units === "f" ? (t * 9) / 5 + 32 : t;
      return { label, value: shown + TEMP_OFFSET, level: r.level, detail: `${temp(t)} · ${word}` };
    }
    return { label, value: h[m] ?? 0, level: r.level, detail: `${m === "us_aqi" ? "AQI" : "UV index"} ${Math.round((h[m] ?? 0) * 10) / 10} · ${word}` };
  });
  const opts = m === "temperature_2m" ? { offset: TEMP_OFFSET } : m === "level" ? { max: 4.4 } : m === "uv_index" ? { max: Math.max(11, ...points.map((p) => p.value)) } : {};
  drawHourChart($("chart"), $("chart-readout"), points, opts);
}

function renderWeek() {
  const { days, today } = state.computed;
  const list = days.filter((d) => d.date >= today).slice(0, 5);
  $("days").replaceChildren(
    ...list.map((d, i) => {
      const effortWord = LEVELS[d.level].name;
      return make("li", { class: `day l${d.level}` },
        make("div", {}, make("div", { class: "d-name", text: dayName(d.date, i) }), make("div", { class: "d-date", text: shortDate(d.date) })),
        make("span", { class: "d-lvl", text: effortWord }),
        make("div", { class: "d-stats" },
        make("div", { class: "d-row" }, make("span", { text: "Peak AQI" }), make("b", { text: d.peakAqi == null ? "–" : String(Math.round(d.peakAqi)) })),
        make("div", { class: "d-row" }, make("span", { text: "Temp" }), make("b", { text: `${temp(d.tempMin)} / ${temp(d.tempMax)}` })),
        make("div", { class: "d-row" }, make("span", { text: "UV max" }), make("b", { text: d.uvMax == null ? "–" : d.uvMax.toFixed(0) })),
        make("div", { class: "d-row" }, make("span", { text: "Rain" }), make("b", { text: d.rainMax == null ? "–" : `${d.rainMax}%` })),
        ),
        d.mainFactor ? make("div", { class: "d-row" }, make("span", { text: "Watch" }), make("b", { text: d.mainFactor })) : null,
        make("div", { class: "d-best", text: d.window ? `Best: ${hourLabel(d.window.fromHour)} – ${hourLabel(d.window.toHour)}` : "Best: no daytime data" }),
      );
    }),
  );
}

// ---------- plan ----------
function renderActivities() {
  $("activities").replaceChildren(
    ...Object.entries(ACTIVITIES).map(([key, a]) =>
      make("button", { type: "button", role: "radio", class: "activity", "aria-checked": String(state.activity === key),
        onclick: () => { state.activity = key; save(); renderActivities(); renderPlan(); } },
        make("span", { class: "a-icon", "aria-hidden": "true", text: a.icon }),
        make("span", { class: "a-name", text: a.label }),
        make("span", { class: "a-meta", text: `${a.hours} hour${a.hours > 1 ? "s" : ""} · ${["easy", "light", "hard"][a.effort]} effort` }),
      ),
    ),
  );
}
function renderCompare() {
  const a = $("compare-a"), b = $("compare-b"), result = $("compare-result");
  const previous = [a.value,b.value];
  const now = state.forecast && localHourIso(state.forecast.timezone);
  const duration = ACTIVITIES[state.activity].hours;
  const days = new Set((state.computed?.days || []).filter(d=>d.date>=dateOf(now||"")).slice(0,3).map(d=>d.date));
  const slots = now && coverage(state.forecast.hours,now,state.fetchedAt) === "available" ?
    candidateSlots(state.forecast.hours,duration,now).filter(s=>days.has(dateOf(s.start))) : [];
  [a,b].forEach((el,index)=>{
    el.replaceChildren(...slots.map(slot=>make("option",{value:slot.start,text:`${shortDate(dateOf(slot.start))}, ${hourLabel(hourOf(slot.start))}`})));
    el.disabled=slots.length<2;
    if (slots.some(s=>s.start===previous[index])) el.value=previous[index];
    else if(slots.length>index) el.selectedIndex=index;
  });
  result.textContent = slots.length<2 ? "Not enough complete future AQI windows. Refresh or choose another place." : "";
  if(slots.length>=2) showComparison();
}
function showComparison() {
  if (!state.forecast || coverage(state.forecast.hours,localHourIso(state.forecast.timezone),state.fetchedAt)!=="available") {
    $("compare-result").textContent="Forecast missing or stale. Refresh before comparing.";return;
  }
  const c=compareSlots(state.forecast.hours,$("compare-a").value,$("compare-b").value,ACTIVITIES[state.activity].hours,localHourIso(state.forecast.timezone));
  const label=(x,name)=>x?`Window ${name}: peak AQI ${Math.round(x.peak)}, average ${x.mean}. `:"";
  $("compare-result").textContent=label(c.first,"A")+label(c.second,"B")+c.reason+" Forecasts are estimates; check local guidance.";
}
function renderPlan() {
  renderCompare();
  const out = $("plan-result");
  if (!state.computed) {
    out.replaceChildren(make("p", { class: "muted", text: "Choose a place first to plan around the air." }));
    return;
  }
  const a = ACTIVITIES[state.activity];
  const { risks, nowIdx, today } = state.computed;
  const nowHour = hourOf(risks[nowIdx].time);
  const validTimes = new Set(state.forecast.hours.filter(h=>Number.isFinite(h.us_aqi)&&h.us_aqi>=0).map(h=>h.time));
  const strict = risks.filter(r=>validTimes.has(r.time)).map((r) => ({ ...r, level: levelForEffort(r.level, a.effort) }));
  const dates = [...new Set(strict.map((r) => dateOf(r.time)))].filter((d) => d >= today).slice(0, 3);
  const slots = dates.map((d, i) => {
    const dayRisks = strict.filter((r) => dateOf(r.time) === d && (d !== today || hourOf(r.time) >= nowHour));
    return { d, i, slot: bestSlot(dayRisks, a.hours, d === today ? Math.max(6, nowHour) : 6, 22) };
  });
  out.replaceChildren(...[
    make("h2", { class: "card-h", text: `${a.icon} Best times: ${a.label}` }),
    ...slots.map(({ d, i, slot }) => {
      if (!slot) return make("div", { class: "slot" }, make("span", { class: "s-badge", style: "background:var(--muted)", text: "–" }), make("div", {}, make("div", { class: "s-when", text: dayName(d, i) }), make("div", { class: "s-why", text: "Not enough daytime hours left." })));
      const vd = verdict(slot.level, 0);
      return make("div", { class: `slot l${slot.level}` },
        make("span", { class: "s-badge", text: LEVELS[slot.level].name }),
        make("div", {},
          make("div", { class: "s-when", text: `${dayName(d, i)}, ${hourLabel(slot.fromHour)} – ${hourLabel(slot.toHour)}` }),
          make("div", { class: "s-why", text: `${vd.title}. ${vd.text}` }),
        ),
      );
    }),
    a.effort >= 2 ? make("p", { class: "muted small", text: "Warm up slowly for 10 minutes and keep your reliever inhaler with you." }) : null,
  ].filter(Boolean));
}
function setupSchoolTimes() {
  const ranges = { start: [6, 11], lunch: [10, 14], end: [12, 18] };
  for (const [key, [from, to]] of Object.entries(ranges)) {
    const sel = $(`school-${key}`);
    for (let hh = from; hh <= to; hh++) sel.append(make("option", { value: String(hh), text: hourLabel(hh) }));
    sel.value = String(state.school[key]);
    sel.addEventListener("change", () => {
      state.school[key] = Number(sel.value);
      save();
      if (state.computed) renderToday();
      toast("School times saved");
    });
  }
}

// ---------- diary ----------
function todaysAirLevel() {
  if (!state.computed) return null;
  const d = state.computed.days.find((x) => x.date === state.computed.today);
  return d ? d.level : null;
}
function setupDiary() {
  $("feelings").replaceChildren(
    ...FEELINGS.map((f, i) => make("button", { type: "button", class: "feeling", "aria-pressed": "false", "data-i": i,
      onclick: () => { state.draft.feeling = i; paintDraft(); } }, make("b", { "aria-hidden": "true", text: f.emoji }), f.word)),
  );
  $("symptoms").replaceChildren(
    ...SYMPTOMS.map((s) => make("button", { type: "button", class: "chip", "aria-pressed": "false", "data-s": s,
      onclick: () => {
        const on = state.draft.symptoms.includes(s);
        state.draft.symptoms = on ? state.draft.symptoms.filter((x) => x !== s) : [...state.draft.symptoms, s];
        paintDraft();
      } }, s)),
  );
  $("puff-minus").addEventListener("click", () => { state.draft.puffs = Math.max(0, state.draft.puffs - 1); paintDraft(); });
  $("puff-plus").addEventListener("click", () => { state.draft.puffs = Math.min(30, state.draft.puffs + 1); paintDraft(); });
  $("diary-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.draft.feeling == null) return ($("diary-saved").textContent = "Pick how you're breathing first.");
    const date = todayKey();
    const entry = { date, feeling: state.draft.feeling, symptoms: state.draft.symptoms, inhaler: state.draft.puffs, note: $("diary-note").value.trim(), level: todaysAirLevel(), place: state.place?.name || "" };
    state.diary = [...state.diary.filter((x) => x.date !== date), entry].sort((a, b) => a.date.localeCompare(b.date)).slice(-366);
    save();
    $("diary-saved").textContent = "Saved. Nice work checking in! 🎉";
    renderDiary();
  });
  $("export-btn").addEventListener("click", exportCsv);
  $("print-diary-btn").addEventListener("click", () => printView("view-diary"));
}
function paintDraft() {
  document.querySelectorAll(".feeling").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.i) === state.draft.feeling)));
  document.querySelectorAll("#symptoms .chip").forEach((b) => b.setAttribute("aria-pressed", String(state.draft.symptoms.includes(b.dataset.s))));
  $("puffs").textContent = state.draft.puffs;
}
function renderDiary() {
  const date = todayKey();
  $("diary-date").textContent = `Check-in · ${new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`;
  const existing = state.diary.find((x) => x.date === date);
  if (existing && state.draft.feeling == null) {
    state.draft = { feeling: existing.feeling, symptoms: [...(existing.symptoms || [])], puffs: existing.inhaler || 0, note: existing.note || "" };
    $("diary-note").value = existing.note || "";
  }
  paintDraft();

  const ins = diaryInsights(state.diary);
  const last7 = state.diary.filter((e) => e.date > shift(date, -7));
  $("stats").replaceChildren(
    make("div", { class: "stat" }, make("b", { text: `${ins.streak}🔥` }), make("span", { text: "Day streak" })),
    make("div", { class: "stat" }, make("b", { text: String(ins.count) }), make("span", { text: "Days logged" })),
    make("div", { class: "stat" }, make("b", { text: String(last7.reduce((s, e) => s + (e.inhaler || 0), 0)) }), make("span", { text: "Puffs, last 7 days" })),
  );
  $("insight").textContent = ins.message;
  $("insight-bars").replaceChildren(
    ...ins.byLevel.map((b) => make("div", { class: `ibar l${b.level}` },
      make("span", { text: `${LEVELS[b.level].name} air` }),
      make("span", { class: "track" }, make("i", { style: `--w:${Math.round(b.badShare * 100)}%` })),
      make("span", { class: "muted", text: `${Math.round(b.badShare * 100)}% rough` }),
    )),
  );
  $("history").replaceChildren(
    ...[...state.diary].reverse().slice(0, 60).map((e) =>
      make("li", {},
        make("span", { class: "h-emoji", "aria-hidden": "true", text: FEELINGS[e.feeling]?.emoji || "•" }),
        make("div", {},
          make("div", { class: "h-date", text: `${shortDate(e.date)} · ${FEELINGS[e.feeling]?.word || ""}` }),
          make("div", { class: "h-meta", text: [e.inhaler ? `${e.inhaler} puff${e.inhaler > 1 ? "s" : ""}` : "No reliever", ...(e.symptoms || []), e.note].filter(Boolean).join(" · ") }),
        ),
        make("span", {},
          e.level != null ? make("span", { class: `h-lvl l${e.level}`, text: LEVELS[e.level].name }) : null,
          make("button", { type: "button", class: "h-del", "aria-label": `Delete ${e.date}`, text: "✕",
            onclick: () => { state.diary = state.diary.filter((x) => x.date !== e.date); save(); renderDiary(); } }),
        ),
      ),
    ),
  );
  if (!state.diary.length) $("history").append(make("li", { class: "muted", text: "Your check-ins will show up here." }));
}
function shift(date, days) {
  const t = new Date(`${date}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}
function exportCsv() {
  const rows = [["date", "feeling", "symptoms", "reliever_puffs", "air_level", "place", "note"]].concat(
    state.diary.map((e) => [e.date, FEELINGS[e.feeling]?.word, (e.symptoms || []).join("; "), e.inhaler || 0, e.level != null ? LEVELS[e.level].name : "", e.place, e.note]),
  );
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = make("a", { href: URL.createObjectURL(new Blob([csv], { type: "text/csv" })), download: "breathe-easy-diary.csv" });
  document.body.append(a);
  a.click();
  a.remove();
  toast("Diary exported");
}
function printView(id) {
  const v = $(id);
  v.classList.add("printing");
  window.print();
  v.classList.remove("printing");
}

// ---------- learn & action plan ----------
function setupLearn() {
  $("learn").replaceChildren(
    ...LEARN.map((c) => make("details", {}, make("summary", {}, make("span", { "aria-hidden": "true", text: c.icon }), c.title), make("p", { text: c.body }))),
  );
  for (const k of ["green", "yellow", "red", "contact"]) {
    const field = $(`plan-${k}`);
    field.value = state.plan[k] || "";
    field.addEventListener("input", () => { state.plan[k] = field.value; save(); });
  }
  $("print-plan-btn").addEventListener("click", () => printView("view-learn"));
}

// ---------- share ----------
async function share() {
  if (!state.computed) return;
  const { risks, nowIdx } = state.computed;
  const now = risks[nowIdx];
  const text = `Air in ${state.place.name} right now: ${LEVELS[now.level].name}. ${$("best").textContent ? `Best time outside: ${$("best").textContent}.` : ""} Checked with Breathe Easy.`;
  const url = location.origin + location.pathname;
  try {
    if (navigator.share) await navigator.share({ title: "Breathe Easy", text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast("Copied to clipboard"); }
  } catch { /* user cancelled */ }
}

// ---------- settings ----------
function setupSettings() {
  for (const key of ["asthma", "allergies"]) {
    $(key).checked = state.profile[key];
    $(key).addEventListener("change", () => { state.profile[key] = $(key).checked; save(); if (state.forecast) renderAll(); });
  }
  $("units").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; state.units = b.dataset.units; save(); applyLook(); if (state.forecast) renderAll(); });
  $("theme").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; state.theme = b.dataset.theme; save(); applyLook(); });
  $("textsize").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; state.size = Number(b.dataset.size); save(); applyLook(); });
  $("reset-btn").addEventListener("click", () => {
    if (!confirm("Delete your diary, action plan, saved places and settings from this device?")) return;
    localStorage.removeItem(STORE);
    localStorage.removeItem(OLD_STORE);
    location.reload();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyLook);
}

// ---------- start ----------
function init() {
  load();
  applyLook();
  setupSettings();
  setupSchoolTimes();
  setupDiary();
  setupLearn();
  renderActivities();
  renderSaved();

  document.querySelectorAll("[data-open='place']").forEach((b) => b.addEventListener("click", () => $("place-dialog").showModal()));
  $("place-btn").addEventListener("click", () => $("place-dialog").showModal());
  $("settings-btn").addEventListener("click", () => $("settings-dialog").showModal());
  for (const d of document.querySelectorAll("dialog")) d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  $("search").addEventListener("submit", onSearch);
  $("locate").addEventListener("click", onLocate);
  $("share-btn").addEventListener("click", share);
  $("refresh-btn").addEventListener("click", refresh);
  $("refresh-forecast").addEventListener("click",refresh);
  ["compare-a","compare-b"].forEach(id=>$(id).addEventListener("change",showComparison));
  setInterval(()=>{if(state.fetchedAt && Date.now()-state.fetchedAt>=MAX_AGE_MS)clearForecast("Forecast is over one hour old. Refresh before planning.");},30000);
  document.querySelector(".seg[aria-label='Chart shows']").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    state.metric = b.dataset.metric;
    b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
    if (state.computed) renderChart();
  });
  addEventListener("hashchange", route);
  route();

  if (!state.welcomed) {
    $("welcome-dialog").showModal();
    $("welcome-go").addEventListener("click", () => {
      state.profile.asthma = $("w-asthma").checked;
      state.profile.allergies = $("w-allergies").checked;
      $("asthma").checked = state.profile.asthma;
      $("allergies").checked = state.profile.allergies;
      state.welcomed = true;
      save();
      $("welcome-dialog").close();
      $("place-dialog").showModal();
    });
  }

  if (state.place) refresh();
  else { renderEmpty(); renderPlan(); }

  // Refresh when coming back to the app after 30 minutes.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.fetchedAt && Date.now() - state.fetchedAt > 30 * 60 * 1000) refresh();
  });

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

init();
