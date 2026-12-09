import { useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";

const COLORS = ["#2a9d8f", "#e0a526", "#e4572e", "#b3122a"];
const LEVELS = ["Low", "Moderate", "High", "Critical"];
const lvl = (s) => (s < 25 ? 0 : s < 50 ? 1 : s < 75 ? 2 : 3);
const col = (s) => COLORS[lvl(s)];

// The signature element: a barometer-style dial for the compound risk index.
function Dial({ value }) {
  const r = 84, c = Math.PI * r, off = c * (1 - value / 100);
  return (
    <svg viewBox="0 0 200 120" className="dial" role="img" aria-label={`Compound risk ${value} out of 100`}>
      <path d="M16 104 A84 84 0 0 1 184 104" fill="none" stroke="var(--rule)" strokeWidth="14" strokeLinecap="round" />
      <path d="M16 104 A84 84 0 0 1 184 104" fill="none" stroke={col(value)} strokeWidth="14" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off} style={{ transition: "stroke-dashoffset .8s, stroke .8s" }} />
      <text x="100" y="92" textAnchor="middle" className="dial-n">{value}</text>
      <text x="100" y="112" textAnchor="middle" className="dial-l">{LEVELS[lvl(value)]} compound risk</text>
    </svg>
  );
}

function Why({ p }) {
  const rows = Object.entries(p.contributions || {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const max = Math.max(1, ...rows.map((r) => Math.abs(r[1])));
  return (
    <div className="why">
      {rows.length === 0 && <p className="muted">No explanation (fallback model).</p>}
      {rows.map(([k, v]) => (
        <div className="why-row" key={k}><span>{k}</span>
          <div className="bar"><i style={{ width: `${(Math.abs(v) / max) * 100}%`, background: v >= 0 ? "var(--hot)" : "var(--cool)" }} /></div>
          <b>{v > 0 ? "+" : ""}{v}</b></div>
      ))}
    </div>
  );
}

function Hazard({ name, p, reading }) {
  if (p.source === "n/a") return <section className="hz"><h3>{name}</h3><p className="muted">Not applicable inland.</p></section>;
  return (
    <section className="hz" style={{ "--lv": col(p.score) }}>
      <header><h3>{name}</h3><span className="chip">{p.level}</span></header>
      <div className="score">{Math.round(p.score)}<small> / 100</small></div>
      <p className="muted">Likely range {Math.round(p.band[0])}–{Math.round(p.band[1])} · model confidence {Math.round(p.confidence * 100)}%</p>
      <h4>What is driving this score</h4>
      <Why p={p} />
      <p className="muted small">{Object.entries(reading).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(" · ")}</p>
    </section>
  );
}

function WhatIf({ spec }) {
  const [h, setH] = useState("flood");
  const [vals, setVals] = useState({});
  const [out, setOut] = useState(null);
  useEffect(() => { setVals(Object.fromEntries(Object.entries(spec[h]).map(([k, [a, b]]) => [k, (a + b) / 2]))); }, [h, spec]);
  useEffect(() => {
    if (!Object.keys(vals).length) return;
    const t = setTimeout(() => fetch(`/api/predict/${h}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ features: vals }) }).then((r) => r.json()).then(setOut), 150);
    return () => clearTimeout(t);
  }, [vals, h]);
  return (
    <section className="panel">
      <h2>What-if simulator</h2>
      <p className="muted">Move the sliders to see how the model would score a hypothetical situation.</p>
      <div className="tabs">{Object.keys(spec).map((k) => <button key={k} className={k === h ? "on" : ""} onClick={() => setH(k)}>{k}</button>)}</div>
      {Object.entries(spec[h]).map(([k, [a, b]]) => (
        <label key={k} className="slide"><span>{k} <b>{(vals[k] ?? 0).toFixed(1)}</b></span>
          <input type="range" min={a} max={b} step={(b - a) / 200} value={vals[k] ?? a} onChange={(e) => setVals({ ...vals, [k]: +e.target.value })} /></label>
      ))}
      {out && <div className="whatif-out" style={{ borderColor: col(out.score) }}><strong>{Math.round(out.score)}</strong> {out.level} risk<Why p={out} /></div>}
    </section>
  );
}

export default function App() {
  const [regions, setRegions] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [sel, setSel] = useState("chennai");
  const [spec, setSpec] = useState(null);
  const [live, setLive] = useState(false);
  const [token, setToken] = useState(localStorage.getItem("aegis_token"));

  useEffect(() => {
    fetch("/api/state").then((r) => r.json()).then(setRegions);
    fetch("/api/alerts").then((r) => r.json()).then(setAlerts);
    fetch("/api/spec").then((r) => r.json()).then(setSpec);
    const s = io();
    s.on("connect", () => setLive(true)); s.on("disconnect", () => setLive(false));
    s.on("riskUpdate", setRegions);
    s.on("newAlert", (a) => setAlerts((x) => [a, ...x]));
    s.on("alertUpdate", (a) => setAlerts((x) => x.map((y) => (y.id === a.id ? a : y))));
    return () => s.close();
  }, []);

  const cur = useMemo(() => regions.find((r) => r.region.id === sel), [regions, sel]);
  const login = async () => {
    const password = prompt("Admin password");
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
    if (r.ok) { const { token } = await r.json(); localStorage.setItem("aegis_token", token); setToken(token); }
  };
  const ack = (id) => fetch(`/api/alerts/${id}/ack`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });

  return (
    <div className="app">
      <header className="top">
        <h1>AEGIS</h1><span className="tag">Multi-hazard risk intelligence</span>
        <span className={`live ${live ? "on" : ""}`}>{live ? "Live" : "Reconnecting"}</span>
        <button className="ghost" onClick={token ? () => { localStorage.removeItem("aegis_token"); setToken(null); } : login}>{token ? "Sign out" : "Admin sign in"}</button>
      </header>
      <nav className="regions" aria-label="Regions">
        {regions.map((r) => (
          <button key={r.region.id} className={r.region.id === sel ? "on" : ""} onClick={() => setSel(r.region.id)}>
            <span className="dot" style={{ background: col(r.compound) }} />{r.region.name}<b>{r.compound}</b>
          </button>
        ))}
      </nav>
      {cur && (
        <main>
          <section className="hero"><div><h2>{cur.region.name}</h2>
            <p className="muted">One number for how hazards combine. Cyclone rain on wet ground and quake-weakened embankments raise flood risk beyond what each model says alone.</p></div>
            <Dial value={cur.compound} /></section>
          <div className="grid">
            {["cyclone", "flood", "earthquake"].map((h) => <Hazard key={h} name={h} p={cur.predictions[h]} reading={cur.readings[h]} />)}
          </div>
        </main>
      )}
      <aside>
        {spec && <WhatIf spec={spec} />}
        <section className="panel"><h2>Alerts</h2>
          <p className="muted small">An alert opens only after High risk persists for two readings, which cuts false alarms.</p>
          {alerts.length === 0 && <p className="muted">No alerts yet. They appear here as risk rises.</p>}
          {alerts.slice(0, 8).map((a) => (
            <div className={`alert ${a.status}`} key={a.id} style={{ borderLeftColor: COLORS[LEVELS.indexOf(a.severity)] }}>
              <b>{a.severity}</b> {a.message}<div className="muted small">{new Date(a.createdAt).toLocaleTimeString()} · {a.status}</div>
              {token && a.status === "active" && <button className="ghost" onClick={() => ack(a.id)}>Acknowledge</button>}
            </div>
          ))}
        </section>
      </aside>
    </div>
  );
}
