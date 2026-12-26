// Checkpoint update: compare two future activity windows using actual forecast coverage.
// AQI is a forecast, not a personal safety or medical assessment.
export const MAX_AGE_MS = 60 * 60 * 1000;
export function coverage(hours, nowIso, fetchedAt, nowMs = Date.now()) {
  const stamp = fetchedAt instanceof Date ? +fetchedAt : Number(fetchedAt);
  if (!Number.isFinite(stamp) || stamp <= 0 || nowMs - stamp >= MAX_AGE_MS || stamp > nowMs) return "stale";
  const current = hours.find(h => h.time === nowIso);
  return current && Number.isFinite(current.us_aqi) && current.us_aqi >= 0 ? "available" : "missing";
}
export function slotAQI(hours, start, duration, nowIso) {
  if (!start || start <= nowIso || !Number.isInteger(duration) || duration < 1) return null;
  const date = start.slice(0,10), first = Number(start.slice(11,13));
  if (!Number.isInteger(first) || first < 6 || first + duration > 22) return null;
  const entries = Array.from({length:duration}, (_,i) => hours.find(h => h.time === date+"T"+String(first+i).padStart(2,"0")+":00"));
  if (entries.some(h => !h || !Number.isFinite(h.us_aqi) || h.us_aqi < 0)) return null;
  return {start, duration, peak: Math.max(...entries.map(h => h.us_aqi)),
    mean: Math.round(entries.reduce((s,h) => s+h.us_aqi,0)/duration)};
}
export function candidateSlots(hours, duration, nowIso) {
  return [...new Set(hours.map(h=>h.time))].sort().map(t=>slotAQI(hours,t,duration,nowIso)).filter(Boolean);
}
export function compareSlots(hours, a, b, duration, nowIso) {
  const first = slotAQI(hours,a,duration,nowIso), second = slotAQI(hours,b,duration,nowIso);
  if (!first || !second || a === b) return {first,second,preferred:null,reason:"Choose two distinct future windows with complete AQI data."};
  if (first.peak === second.peak) return {first,second,preferred:null,reason:"Same peak forecast AQI; neither window has a lower peak."};
  const preferred = first.peak < second.peak ? "A" : "B";
  return {first,second,preferred,reason:"Window "+preferred+" has the lower peak forecast AQI. Other factors may differ."};
}
