import {
  LEVELS,
  hourRisk,
  hourOf,
  dateOf,
  bestWindow,
  periodLevels,
  tips,
  schoolDay,
  DEFAULT_SCHOOL,
} from "./risk.js";
import { searchPlaces, getForecast, localHourIso } from "./api.js";

const $ = (id) => document.getElementById(id);
const STORE = "breathe-easy:v1";

const state = {
  profile: { asthma: true, allergies: true },
  school: { ...DEFAULT_SCHOOL },
  place: null,
  forecast: null,
};

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify({ profile: state.profile, school: state.school, place: state.place }));
  } catch {
    // private mode or storage full: the app still works without saving
  }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved?.profile) state.profile = { ...state.profile, ...saved.profile };
    if (saved?.school) state.school = { ...state.school, ...saved.school };
    if (saved?.place) state.place = saved.place;
  } catch {
    // ignore broken saved data
  }
}

function setStatus(text) {
  $("status").textContent = text;
}

function hourLabel(h) {
  const suffix = h < 12 ? "AM" : "PM";
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve} ${suffix}`;
}

function li(text, className) {
  const el = document.createElement("li");
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

// ----- Searching for a place -----

async function onSearch(event) {
  event.preventDefault();
  const name = $("place").value.trim();
  if (name.length < 2) {
    setStatus("Type at least two letters of a place name.");
    return;
  }
  setStatus("Looking for places…");
  $("places").replaceChildren();
  try {
    const places = await searchPlaces(name);
    if (places.length === 0) {
      setStatus(`I couldn't find "${name}". Try a nearby town or city.`);
      return;
    }
    setStatus(`${places.length} place${places.length > 1 ? "s" : ""} found. Pick yours.`);
    for (const p of places) {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "place";
      button.innerHTML = `<strong></strong> <span></span>`;
      button.querySelector("strong").textContent = p.name;
      button.querySelector("span").textContent = p.region;
      button.addEventListener("click", () => choosePlace(p));
      item.append(button);
      $("places").append(item);
    }
  } catch (err) {
    setStatus(`Search isn't working right now (${err.message}). Please try again.`);
  }
}

function onLocate() {
  if (!navigator.geolocation) {
    setStatus("This browser can't share your location. Search for your town instead.");
    return;
  }
  setStatus("Finding you…");
  navigator.geolocation.getCurrentPosition(
    (pos) =>
      choosePlace({
        name: "Your location",
        region: "",
        latitude: Math.round(pos.coords.latitude * 100) / 100,
        longitude: Math.round(pos.coords.longitude * 100) / 100,
      }),
    () => setStatus("I couldn't get your location. Search for your town instead."),
    { timeout: 10000, maximumAge: 600000 },
  );
}

async function choosePlace(place) {
  state.place = place;
  save();
  $("places").replaceChildren();
  await refresh();
}

// ----- Getting and showing the forecast -----

async function refresh() {
  if (!state.place) return;
  setStatus(`Checking the air in ${state.place.name}…`);
  try {
    state.forecast = await getForecast(state.place);
    render();
    setStatus("");
  } catch (err) {
    setStatus(`I couldn't get the forecast right now (${err.message}). Please try again in a minute.`);
  }
}

function render() {
  const { hours, timezone, hasPollen } = state.forecast;
  if (!hours.length) {
    setStatus("No forecast came back for this place.");
    return;
  }
  const profile = state.profile;
  const nowIso = localHourIso(timezone);
  const today = dateOf(nowIso);
  const risks = hours.map((h) => hourRisk(h, profile));
  const todayRisks = risks.filter((r) => dateOf(r.time) === today);
  const now = risks.find((r) => r.time === nowIso) || todayRisks[0] || risks[0];
  const laterToday = todayRisks.filter((r) => r.time >= now.time);

  $("today").hidden = false;
  $("where").textContent = [state.place.name, state.place.region].filter(Boolean).join(", ");

  // Right now
  const level = LEVELS[now.level];
  $("now").className = `now-card l${now.level}`;
  $("now-level").textContent = level.name;
  const worst = [...now.factors].sort((a, b) => b.level - a.level)[0];
  $("now-summary").textContent =
    now.level === 0
      ? "The air is easy to breathe right now."
      : `${worst.label} is ${LEVELS[worst.level].word} right now.`;
  $("factors").replaceChildren(
    ...now.factors.map((f) => li(`${f.label}: ${LEVELS[f.level].word} (${f.detail})`, `factor l${f.level}`)),
  );

  // Best window for the rest of today, or tomorrow if today is nearly over
  const fromHour = Math.max(7, hourOf(now.time));
  let window = bestWindow(laterToday, fromHour, 21);
  let whenWord = "today";
  if (!window) {
    const tomorrow = risks.filter((r) => dateOf(r.time) > today);
    window = bestWindow(tomorrow, 7, 21);
    whenWord = "tomorrow";
  }
  $("best").textContent = window
    ? `${hourLabel(window.fromHour)} to ${hourLabel(window.toHour)} ${whenWord}, when the level is ${LEVELS[window.level].word}.`
    : "There's no forecast for daytime hours yet.";

  // School day (uses today's whole day so the morning still shows in the afternoon)
  const schoolHours = todayRisks.length ? todayRisks : risks;
  $("school").replaceChildren(
    ...periodLevels(schoolHours, schoolDay(state.school)).map((p) => {
      if (p.level == null) return li(`${p.label}: no data`, "period");
      const why = p.mainFactor ? `, mostly ${p.mainFactor.toLowerCase()}` : "";
      return li(`${p.label} (${hourLabel(p.from)} to ${hourLabel(p.to)}): ${LEVELS[p.level].word}${why}`, `period l${p.level}`);
    }),
  );

  // Hour by hour, rest of today
  $("hours").replaceChildren(
    ...laterToday.map((r) => {
      const item = document.createElement("li");
      item.className = `hour l${r.level}`;
      const time = document.createElement("span");
      time.className = "hour-time";
      time.textContent = hourLabel(hourOf(r.time));
      const bar = document.createElement("span");
      bar.className = "hour-bar";
      bar.style.setProperty("--h", `${25 + r.level * 25}%`);
      const word = document.createElement("span");
      word.className = "hour-word";
      word.textContent = LEVELS[r.level].name;
      item.append(time, bar, word);
      return item;
    }),
  );

  // Tips
  $("tips").replaceChildren(...tips(laterToday.length ? laterToday : todayRisks, profile).map((t) => li(t)));
  $("pollen-note").hidden = !(profile.allergies && !hasPollen);
}

// ----- Start -----

function init() {
  load();
  $("asthma").checked = state.profile.asthma;
  $("allergies").checked = state.profile.allergies;

  for (const key of ["asthma", "allergies"]) {
    $(key).addEventListener("change", () => {
      state.profile[key] = $(key).checked;
      save();
      if (state.forecast) render();
    });
  }
  const hourRanges = { start: [6, 11], lunch: [10, 14], end: [12, 18] };
  for (const [key, [from, to]] of Object.entries(hourRanges)) {
    const select = $(`school-${key}`);
    for (let h = from; h <= to; h++) {
      const option = document.createElement("option");
      option.value = String(h);
      option.textContent = hourLabel(h);
      select.append(option);
    }
    select.value = String(state.school[key]);
    select.addEventListener("change", () => {
      state.school[key] = Number(select.value);
      save();
      if (state.forecast) render();
    });
  }
  $("search").addEventListener("submit", onSearch);
  $("locate").addEventListener("click", onLocate);

  if (state.place) {
    $("place").value = state.place.name === "Your location" ? "" : state.place.name;
    refresh();
  } else {
    setStatus("Search for your town to see today's air.");
  }
}

init();
