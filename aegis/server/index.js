import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import { createServer } from "http";
import { Server } from "socket.io";

const { ML_URL = "http://localhost:8000", JWT_SECRET = "dev-secret", ADMIN_PASSWORD = "admin123", PORT = 4000, NOTIFY_URL = "http://localhost:8081" } = process.env;
const app = express(); app.use(cors(), express.json());
const http = createServer(app);
const io = new Server(http, { cors: { origin: "*" } });

const SPEC = {
  cyclone: { wind: [0, 150], pressure: [950, 1015], sst: [24, 33], humidity: [40, 100] },
  flood: { rainfall: [0, 300], river: [0, 10], soil: [0, 100] },
  earthquake: { magnitude: [0, 8], depth: [5, 300], activity: [0, 60] },
};
const REGIONS = [
  { id: "chennai", name: "Chennai", coast: true }, { id: "kolkata", name: "Kolkata", coast: true },
  { id: "guwahati", name: "Guwahati", coast: false }, { id: "mumbai", name: "Mumbai", coast: true },
];
const LEVELS = ["Low", "Moderate", "High", "Critical"];
const lvl = (s) => (s < 25 ? 0 : s < 50 ? 1 : s < 75 ? 2 : 3);

// --- simulated sensor feed: a bounded random walk per reading (replace with real ingestion) ---
const readings = {};
for (const r of REGIONS) {
  readings[r.id] = {};
  for (const [h, f] of Object.entries(SPEC)) {
    readings[r.id][h] = Object.fromEntries(Object.entries(f).map(([k, [a, b]]) => [k, a + (b - a) * (0.2 + Math.random() * 0.3)]));
  }
}
const walk = (v, [a, b]) => Math.min(b, Math.max(a, v + (Math.random() - 0.48) * (b - a) * 0.06));

// --- ML call with graceful fallback so the dashboard never goes dark ---
async function predict(h, features) {
  try {
    const res = await fetch(`${ML_URL}/predict/${h}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ features }) });
    if (!res.ok) throw new Error(res.status);
    return { ...(await res.json()), source: "random-forest" };
  } catch {
    const n = Object.entries(features).map(([k, v]) => (v - SPEC[h][k][0]) / (SPEC[h][k][1] - SPEC[h][k][0]));
    const score = (n.reduce((a, b) => a + b, 0) / n.length) * 100;
    return { hazard: h, score: +score.toFixed(1), level: LEVELS[lvl(score)], confidence: 0.4, band: [score - 15, score + 15], contributions: {}, source: "heuristic-fallback" };
  }
}

// Compound index: hazards amplify each other (cyclone rain on saturated ground, quake-weakened embankments).
function compound(p) {
  const s = (h) => p[h].score / 100;
  const base = 1 - (1 - s("cyclone")) * (1 - s("flood")) * (1 - s("earthquake"));
  const cascade = 0.35 * s("cyclone") * s("flood") + 0.15 * s("earthquake") * s("flood");
  return Math.min(100, Math.round((base + cascade) * 100));
}

const state = {}, streak = {}, alerts = [];
async function tick() {
  for (const r of REGIONS) {
    const preds = {};
    for (const h of Object.keys(SPEC)) {
      for (const k of Object.keys(readings[r.id][h])) readings[r.id][h][k] = walk(readings[r.id][h][k], SPEC[h][k]);
      if (h === "cyclone" && !r.coast) { preds[h] = { hazard: h, score: 0, level: "Low", confidence: 1, band: [0, 0], contributions: {}, source: "n/a" }; continue; }
      preds[h] = await predict(h, readings[r.id][h]);
      // Alert hysteresis: escalate only after 2 consecutive ticks at High+ (fewer false alarms).
      const key = `${r.id}:${h}`, hi = lvl(preds[h].score) >= 2;
      streak[key] = hi ? (streak[key] || 0) + 1 : 0;
      const open = alerts.find((a) => a.key === key && a.status === "active");
      if (streak[key] === 2 && !open) {
        const a = { id: Date.now() + Math.random(), key, region: r.name, hazard: h, severity: LEVELS[lvl(preds[h].score)], score: preds[h].score, status: "active", createdAt: new Date().toISOString(),
          message: `${LEVELS[lvl(preds[h].score)]} ${h} risk in ${r.name}. Top driver: ${Object.entries(preds[h].contributions).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "n/a"}.` };
        alerts.unshift(a); io.emit("newAlert", a);
        // Hand off to the Java notification service (fire-and-forget; the dashboard never waits on it).
        fetch(`${NOTIFY_URL}/api/notify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ region: a.region, hazard: a.hazard, severity: a.severity, score: a.score, message: a.message }) }).catch(() => {});
      } else if (!hi && open && lvl(preds[h].score) === 0) { open.status = "resolved"; io.emit("alertUpdate", open); }
    }
    state[r.id] = { region: r, readings: readings[r.id], predictions: preds, compound: compound(preds), at: Date.now() };
  }
  io.emit("riskUpdate", Object.values(state));
}
setInterval(tick, 4000); tick();

// --- REST ---
const auth = (req, res, next) => { try { jwt.verify((req.headers.authorization || "").replace("Bearer ", ""), JWT_SECRET); next(); } catch { res.status(401).json({ error: "admin login required" }); } };
app.post("/api/auth/login", (req, res) => req.body.password === ADMIN_PASSWORD ? res.json({ token: jwt.sign({ role: "admin" }, JWT_SECRET, { expiresIn: "8h" }) }) : res.status(401).json({ error: "wrong password" }));
app.get("/api/state", (_, res) => res.json(Object.values(state)));
app.get("/api/alerts", (_, res) => res.json(alerts.slice(0, 50)));
app.post("/api/alerts/:id/ack", auth, (req, res) => { const a = alerts.find((x) => String(x.id) === req.params.id); if (!a) return res.sendStatus(404); a.status = "acknowledged"; io.emit("alertUpdate", a); res.json(a); });
// What-if simulator: run any feature set through the model without touching live data.
app.post("/api/predict/:hazard", async (req, res) => SPEC[req.params.hazard] ? res.json(await predict(req.params.hazard, req.body.features)) : res.sendStatus(404));
app.get("/api/notifications", async (_, res) => { try { res.json(await (await fetch(`${NOTIFY_URL}/api/notifications`)).json()); } catch { res.json([]); } });
app.get("/api/spec", (_, res) => res.json(SPEC));
http.listen(PORT, () => console.log(`AEGIS server on :${PORT}`));
