// Data from Open-Meteo (free, no API key). Air quality comes from the
// Copernicus Atmosphere Monitoring Service (CAMS) through Open-Meteo.

import { POLLEN } from "./risk.js";

const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
const AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
const WEATHER_URL = "https://api.open-meteo.com/v1/forecast";

export const AIR_VARS = [
  "us_aqi", "pm2_5", "pm10", "ozone", "nitrogen_dioxide", "sulphur_dioxide", "carbon_monoxide", "dust", "uv_index",
  ...Object.keys(POLLEN),
];
export const WEATHER_VARS = [
  "temperature_2m", "relative_humidity_2m", "apparent_temperature", "precipitation_probability", "wind_speed_10m", "weather_code",
];

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, {cache:"no-store"});
  if (!res.ok) {
    let reason = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body && body.reason) reason = body.reason;
    } catch {
      // keep the status text
    }
    throw new Error(reason);
  }
  return res.json();
}

export async function searchPlaces(name, fetchImpl = fetch) {
  const url = `${GEO_URL}?${new URLSearchParams({ name, count: "6", language: "en", format: "json" })}`;
  const data = await getJson(url, fetchImpl);
  return (data.results || []).map((p) => ({
    name: p.name,
    region: [p.admin1, p.country].filter(Boolean).join(", "),
    latitude: p.latitude,
    longitude: p.longitude,
  }));
}

// Joins the two hourly feeds into one list of hour objects.
export function mergeHourly(air, weather) {
  const byTime = new Map();
  const add = (source, vars) => {
    const times = source?.hourly?.time || [];
    times.forEach((time, i) => {
      const hour = byTime.get(time) || { time };
      for (const v of vars) {
        const value = source.hourly[v]?.[i];
        if (value != null) hour[v] = value;
      }
      byTime.set(time, hour);
    });
  };
  add(air, AIR_VARS);
  add(weather, WEATHER_VARS);
  return [...byTime.values()].sort((a, b) => a.time.localeCompare(b.time));
}

export async function getForecast({ latitude, longitude }, fetchImpl = fetch) {
  const common = {
    latitude: String(latitude),
    longitude: String(longitude),
    timezone: "auto",
    forecast_days: "5",
  };
  const [air, weather] = await Promise.all([
    getJson(`${AIR_URL}?${new URLSearchParams({ ...common, hourly: AIR_VARS.join(",") })}`, fetchImpl),
    getJson(`${WEATHER_URL}?${new URLSearchParams({ ...common, hourly: WEATHER_VARS.join(",") })}`, fetchImpl),
  ]);
  const hours = mergeHourly(air, weather);
  const hasPollen = hours.some((h) => Object.keys(POLLEN).some((k) => h[k] != null));
  return { hours, timezone: air.timezone || weather.timezone, hasPollen };
}

// The local "now" at the place, as "YYYY-MM-DDTHH:00", so we can pick the
// current hour even when the student's device is in another time zone.
export function localHourIso(timezone, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:00`;
}
