// Small SVG charts with no libraries: the breathe-score gauge and the 24-hour chart.

const NS = "http://www.w3.org/2000/svg";
const LEVEL_COLORS = ["var(--l0)", "var(--l1)", "var(--l2)", "var(--l3)"];

function el(name, attrs = {}, text) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text != null) node.textContent = text;
  return node;
}

export function drawGauge(container, score, level, label) {
  const r = 80;
  const c = 2 * Math.PI * r;
  const arc = 0.75; // three-quarter ring
  const filled = ((score ?? 0) / 100) * arc * c;
  const svg = el("svg", { viewBox: "0 0 200 200", "aria-hidden": "true" });
  const rot = "rotate(135 100 100)";
  svg.append(
    el("circle", { cx: 100, cy: 100, r, fill: "none", class: "g-track", "stroke-width": 16, "stroke-linecap": "round", "stroke-dasharray": `${arc * c} ${c}`, transform: rot }),
    el("circle", { cx: 100, cy: 100, r, fill: "none", stroke: LEVEL_COLORS[level], "stroke-width": 16, "stroke-linecap": "round", "stroke-dasharray": `${filled} ${c}`, transform: rot, style: "transition: stroke-dasharray .8s ease" }),
    el("text", { x: 100, y: 108, "text-anchor": "middle", class: "g-num" }, score ?? "–"),
    el("text", { x: 100, y: 132, "text-anchor": "middle", class: "g-sub" }, "BREATHE SCORE"),
  );
  container.replaceChildren(svg);
  container.setAttribute("aria-label", `Breathe score ${score ?? "unknown"} out of 100. ${label}`);
}

// points: [{ label, value, level, detail }]
export function drawHourChart(container, readout, points, { max = null, offset = 0 } = {}) {
  const W = 640, H = 190, padL = 28, padR = 8, padT = 12, padB = 26;
  const values = points.map((p) => p.value ?? 0);
  const top = max ?? Math.max(1, ...values) * 1.15;
  const bw = (W - padL - padR) / Math.max(1, points.length);
  const y = (v) => padT + (H - padT - padB) * (1 - v / top);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", role: "img", "aria-label": "Chart of the next 24 hours" });

  for (const f of [0, 0.5, 1]) {
    const v = top * f;
    svg.append(el("line", { x1: padL, x2: W - padR, y1: y(v), y2: y(v), class: "grid-line" }));
    if (f > 0) svg.append(el("text", { x: padL - 4, y: y(v) + 3, "text-anchor": "end", class: "axis" }, Math.round(v - offset)));
  }

  points.forEach((p, i) => {
    const x = padL + i * bw;
    const v = p.value ?? 0;
    svg.append(el("rect", { x: x + bw * 0.14, y: y(v), width: bw * 0.72, height: Math.max(2, y(0) - y(v)), rx: Math.min(6, bw * 0.3), fill: LEVEL_COLORS[p.level] ?? "var(--muted)", opacity: 0.9 }));
    if (i % 3 === 0) svg.append(el("text", { x: x + bw / 2, y: H - 8, "text-anchor": "middle", class: "axis" }, p.label));
  });

  const cursor = el("line", { y1: padT, y2: H - padB, class: "cursor", visibility: "hidden" });
  svg.append(cursor);
  container.replaceChildren(svg);

  const show = (i) => {
    const p = points[i];
    if (!p) return;
    const x = padL + i * bw + bw / 2;
    cursor.setAttribute("x1", x);
    cursor.setAttribute("x2", x);
    cursor.setAttribute("visibility", "visible");
    readout.textContent = `${p.label}: ${p.detail}`;
  };
  const pick = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const xIn = ((clientX - rect.left) / rect.width) * W;
    return Math.min(points.length - 1, Math.max(0, Math.floor((xIn - padL) / bw)));
  };
  svg.addEventListener("pointermove", (e) => show(pick(e.clientX)));
  svg.addEventListener("pointerdown", (e) => show(pick(e.clientX)));
  svg.tabIndex = 0;
  let idx = 0;
  svg.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") idx = Math.min(points.length - 1, idx + 1);
    else if (e.key === "ArrowLeft") idx = Math.max(0, idx - 1);
    else return;
    e.preventDefault();
    show(idx);
  });
  show(0);
}
