# Breathe Easy 🌿

**When is the air easiest to breathe today?**

**Try it live:** https://marksheininwork-netizen.github.io/breathe-easy/

Breathe Easy is a daily air and asthma companion for students with asthma or pollen allergies. It turns air quality, weather and pollen forecasts into plain answers a student can act on, helps them plan activities around the cleanest air, and lets them track how they feel.

### What it does

- **Today:** a 0 to 100 breathe score, one clear level (Low, Moderate, High or Very high), a plain verdict ("Take it easier"), what's driving it, weather now, the best time to be outside, a school-day timeline, a 24-hour chart (level, AQI, temperature or UV), tips, seven pollutants explained, and pollen by type.
- **Week:** a 5-day outlook with peak AQI, temperatures, UV, rain and the best window each day.
- **Plan:** pick an activity (walk, recess, PE, run or bike, park, study outside) and get the best time slot today and the next two days. Hard exercise counts one level stricter.
- **Diary:** a 10-second daily check-in (feeling, symptoms, reliever puffs, note) saved with that day's air level. It shows streaks and finds patterns, like feeling worse on poorer air days. Export to CSV or print.
- **Learn:** 9 short explainers and your own asthma action plan (green, yellow and red zones), saved on your device and printable.
- **Everywhere:** light and dark themes, three text sizes, °C or °F, saved places, a welcome setup, installable as an app, works offline, keyboard and screen-reader friendly.

See the full list and what's next on the [roadmap](https://marksheininwork-netizen.github.io/breathe-easy/roadmap.html).

Built for **Ryze Hacks 2026**, track: **Student Wellbeing and Productivity**.

## Why

Asthma is one of the most common long-term conditions in school-age children, and air quality, cold air and pollen all affect how it feels day to day. The data to plan around this exists, but it lives in separate apps, uses numbers like "AQI 87" or "62 grains/m³", and is written for adults. Breathe Easy turns it into one answer a student can act on before they leave the house.

## How it works

1. The app asks Open-Meteo for an hourly forecast for the chosen place: US AQI, PM2.5, ozone, UV index and pollen from the air quality API, plus temperature and humidity from the weather API.
2. Each hour is scored by a small, tested risk model in [`js/risk.js`](js/risk.js):
   - **Air quality:** US AQI bands. Students with asthma count as a sensitive group, so the bands start lower for them (51+ is Moderate instead of 101+).
   - **Cold or hot, humid air:** a known asthma trigger, counted only when Asthma is selected.
   - **Pollen:** alder, birch, olive, grass, mugwort and ragweed, banded like the US National Allergy Bureau scale and counted only when Pollen allergy is selected.
   - **UV:** WHO UV index scale. UV doesn't affect breathing, so it can raise the overall level to Moderate at most, but sun tips still show.
3. The overall level for an hour is the highest of its factors. The page then finds the best window, the school day periods and the tips from those hourly scores.

Everything runs in the browser. There is no account, no server and no tracking. Your settings, places, diary and action plan are saved only in your browser's local storage. If you use "Use my location", the coordinates are rounded to about 1 km before they are sent to Open-Meteo.

## Run it

It's a static site with no build step and no dependencies.

```bash
npm start          # serves the folder at http://localhost:3000
# or: python3 -m http.server 8000
```

Then open the address in a browser. Opening `index.html` straight from disk won't work, because browsers block ES modules on `file://` pages.

## Test it

```bash
npm test
```

The tests (22) cover the risk bands, the best-window and activity-slot search, the school day periods, the tips, the daily summaries, the diary insights and streaks, and the data merging with a fake network, so they run offline.

## Limits

- Pollen forecasts from Open-Meteo cover Europe only, so outside Europe the app says pollen isn't counted. The free US pollen sources we found all need an API key, so that is left for later.
- Forecasts are models, not measurements at your school gate.
- Breathe Easy gives general information, not medical advice. Students should follow their own asthma action plan.

## Next ideas

- A pollen source for North America.
- See the [roadmap](roadmap.html) for everything planned.
- Languages other than English.

## Data and credits

Weather and air quality data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), with air quality from the Copernicus Atmosphere Monitoring Service (CAMS) ensemble.

Built during Ryze Hacks 2026, December 10 to 17, 2026.

## Use of AI

Claude (by Anthropic) was used as an AI coding assistant to write the code, tests and text. The idea, features and design choices were reviewed and directed by the student.

## Checkpoint × Lineage update (26 December 2026)

Starting point: [229405dc](https://github.com/marksheininwork-netizen/breathe-easy/commit/229405dc4b998b28b37f03b03b7e54c7ded6a50d), the existing December 14 build. This update is newly generated with ChatGPT coding assistance on December 26. The entrant should review and test before submitting; no previous work is claimed as new.

- Plan now compares two future windows of equal duration with the selected activity's duration. It reports peak and average forecast US AQI, explains when the lower peak differs, and does not declare a winner on a tie.
- Incomplete or past windows cannot be selected. If the current forecast AQI is missing, if retrieval fails, or if it was received at least an hour ago, the app clears current recommendations and presents an explicit refresh instead.
- Forecast requests use the network without browser-cache reuse; the service worker no longer provides cached external forecast data as current. The app shell remains available offline.
- Seven new deterministic comparison and freshness tests run offline in addition to the existing test suite.

Limit: AQI is a modeled forecast and is not an individual safety or medical determination. The comparison is limited to forecast AQI and does not account for every trigger or real-time local conditions.
