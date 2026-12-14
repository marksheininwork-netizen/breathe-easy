# Breathe Easy 🌿

**When is the air easiest to breathe today?**

**Try it live:** https://marksheininwork-netizen.github.io/breathe-easy/

Breathe Easy is a small web app for students with asthma or pollen allergies. Pick what you need to watch out for, search for your town, and it shows:

- **Right now:** one clear level (Low, Moderate, High or Very high) and what is driving it, such as air quality, cold air or pollen.
- **Best time to be outside:** the longest stretch of today with the lowest level, so you can plan a walk, practice or PE.
- **Your school day:** the level for the walk to school, lunch and recess, and after school, using the start, lunch and end times the student picks.
- **Hour by hour:** a simple bar for every hour left today, with the level written out, not only shown in color.
- **Tips for today:** short, practical advice that changes with the forecast, like taking indoor PE on a bad air day or wearing a scarf in cold air.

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

Everything runs in the browser. There is no account, no server and no tracking. Your choices and place are saved only in your browser's local storage. If you use "Use my location", the coordinates are rounded to about 1 km before they are sent to Open-Meteo.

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

The tests cover the risk bands, the best-window search, the school day periods, the tips, and the data merging with a fake network, so they run offline.

## Limits

- Pollen forecasts from Open-Meteo cover Europe only, so outside Europe the app says pollen isn't counted. The free US pollen sources we found all need an API key, so that is left for later.
- Forecasts are models, not measurements at your school gate.
- Breathe Easy gives general information, not medical advice. Students should follow their own asthma action plan.

## Next ideas

- A pollen source for North America.
- Let students mark their PE days.
- A morning notification with the day's level and best window.
- Languages other than English.

## Data and credits

Weather and air quality data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), with air quality from the Copernicus Atmosphere Monitoring Service (CAMS) ensemble.

Built during Ryze Hacks 2026, December 10 to 17, 2026.
