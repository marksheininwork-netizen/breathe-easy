// Words and explanations shown in the app. Plain language for students.

export const POLLUTANTS = [
  { key: "pm2_5", name: "PM2.5", unit: "µg/m³", bands: [12, 35, 55],
    what: "Tiny particles from traffic, smoke and fires. Small enough to reach deep into your lungs." },
  { key: "pm10", name: "PM10", unit: "µg/m³", bands: [54, 154, 254],
    what: "Bigger dust and pollen-sized particles. They irritate your nose and throat." },
  { key: "ozone", name: "Ozone", unit: "µg/m³", bands: [100, 140, 180],
    what: "Forms on sunny afternoons from car exhaust. It can make airways tight during exercise." },
  { key: "nitrogen_dioxide", name: "Nitrogen dioxide", unit: "µg/m³", bands: [40, 100, 200],
    what: "A gas from car and bus engines, highest near busy roads at rush hour." },
  { key: "sulphur_dioxide", name: "Sulfur dioxide", unit: "µg/m³", bands: [40, 125, 350],
    what: "A gas from burning coal and oil. People with asthma react to even small amounts." },
  { key: "carbon_monoxide", name: "Carbon monoxide", unit: "µg/m³", bands: [4000, 10000, 30000],
    what: "An invisible gas from engines and heaters. Outdoors it's usually low." },
  { key: "dust", name: "Dust", unit: "µg/m³", bands: [50, 150, 300],
    what: "Desert and construction dust carried by the wind." },
];

export function pollutantLevel(value, bands) {
  if (value == null) return null;
  if (value >= bands[2]) return 3;
  if (value >= bands[1]) return 2;
  if (value >= bands[0]) return 1;
  return 0;
}

export const WEATHER = {
  0: ["☀️", "Clear"], 1: ["🌤️", "Mostly clear"], 2: ["⛅", "Partly cloudy"], 3: ["☁️", "Cloudy"],
  45: ["🌫️", "Fog"], 48: ["🌫️", "Fog"], 51: ["🌦️", "Drizzle"], 53: ["🌦️", "Drizzle"], 55: ["🌧️", "Drizzle"],
  61: ["🌧️", "Rain"], 63: ["🌧️", "Rain"], 65: ["🌧️", "Heavy rain"], 66: ["🌧️", "Freezing rain"], 67: ["🌧️", "Freezing rain"],
  71: ["🌨️", "Snow"], 73: ["🌨️", "Snow"], 75: ["❄️", "Heavy snow"], 77: ["🌨️", "Snow"],
  80: ["🌦️", "Showers"], 81: ["🌧️", "Showers"], 82: ["⛈️", "Heavy showers"], 85: ["🌨️", "Snow showers"], 86: ["🌨️", "Snow showers"],
  95: ["⛈️", "Thunderstorm"], 96: ["⛈️", "Thunderstorm"], 99: ["⛈️", "Thunderstorm"],
};

export function weatherOf(code) {
  return WEATHER[code] || ["🌡️", "—"];
}

export const LEARN = [
  { icon: "🫁", title: "What happens in an asthma flare?",
    body: "The tubes that carry air into your lungs get swollen and tight, and make extra mucus. That's why you might cough, wheeze or feel your chest squeeze. Triggers are things that start this, like smoke, pollen, cold air or exercise in dirty air." },
  { icon: "📊", title: "What does AQI mean?",
    body: "AQI (Air Quality Index) turns several pollutants into one number from 0 to 500. Under 50 is good. 51 to 100 is moderate, which can already bother people with asthma. Over 100 is unhealthy for sensitive groups, and over 150 is unhealthy for everyone." },
  { icon: "☀️", title: "Why is ozone worse in the afternoon?",
    body: "Ozone isn't sent out by cars directly. Sunlight cooks car exhaust into ozone during the day, so it usually peaks mid to late afternoon in summer. Morning practice is often easier on your lungs." },
  { icon: "🥶", title: "Why does cold air make me cough?",
    body: "Cold, dry air dries out and irritates your airways. Breathing through your nose, or through a scarf, warms and wets the air before it reaches your lungs." },
  { icon: "🌼", title: "Pollen seasons",
    body: "Trees release pollen in early spring, grasses in late spring and summer, and weeds like ragweed in late summer and fall. Pollen is often highest on warm, dry, windy days, and lower after rain." },
  { icon: "🏃", title: "Exercising with asthma",
    body: "Exercise is great for your lungs. Warm up slowly for 10 minutes, pick the hours with the cleanest air, and keep your reliever inhaler with you. Tell your coach or PE teacher about your asthma." },
  { icon: "🏠", title: "Cleaner air at home",
    body: "Keep windows closed on high pollen or bad air days, don't let anyone smoke indoors, use the kitchen fan when cooking, and wash bedding weekly in hot water to cut dust mites." },
  { icon: "📝", title: "Your asthma action plan",
    body: "An action plan is a sheet from your doctor that says what to do in the green, yellow and red zones. Keep a copy in your bag and one with the school nurse. Breathe Easy can store your own plan on your device." },
  { icon: "🚑", title: "When to get help right away",
    body: "Call your local emergency number if you are struggling to breathe or talk, your lips or nails look blue or gray, or your reliever isn't helping. Tell an adult straight away." },
];

export const FEELINGS = [
  { emoji: "😊", word: "Good" },
  { emoji: "😐", word: "Okay" },
  { emoji: "😮‍💨", word: "Rough" },
];

export const SYMPTOMS = ["Cough", "Wheeze", "Tight chest", "Short of breath", "Itchy eyes", "Sneezing", "Runny nose", "Woke up at night"];
