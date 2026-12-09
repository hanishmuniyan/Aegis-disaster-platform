"""AEGIS ML service: Random Forest risk models with explainability + uncertainty."""
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import cross_val_score

# feature: (min, max). Training data is physics-informed synthetic data; swap in real
# datasets (IBTrACS, USGS, GloFAS) by replacing `make_data`.
SPEC = {
    "cyclone": {"wind": (0, 150), "pressure": (950, 1015), "sst": (24, 33), "humidity": (40, 100)},
    "flood": {"rainfall": (0, 300), "river": (0, 10), "soil": (0, 100)},
    "earthquake": {"magnitude": (0, 8), "depth": (5, 300), "activity": (0, 60)},
}

def truth(h, X):
    n = (X - np.array([v[0] for v in SPEC[h].values()])) / np.array([v[1] - v[0] for v in SPEC[h].values()])
    if h == "cyclone":
        r = .5 * n[:, 0] + .25 * (1 - n[:, 1]) + .15 * n[:, 2] + .1 * n[:, 3]
    elif h == "flood":
        r = .4 * n[:, 0] + .4 * n[:, 1] + .2 * n[:, 2] + .3 * n[:, 0] * n[:, 2]
    else:
        r = .55 * n[:, 0] + .25 * (1 - n[:, 1]) + .2 * n[:, 2]
    return np.clip(r * 100, 0, 100)

def make_data(h, n=4000, seed=7):
    rng = np.random.default_rng(seed)
    lo = np.array([v[0] for v in SPEC[h].values()]); hi = np.array([v[1] for v in SPEC[h].values()])
    X = rng.uniform(lo, hi, (n, len(lo)))
    return X, truth(h, X) + rng.normal(0, 3, n)

MODELS, META = {}, {}
for h in SPEC:
    X, y = make_data(h)
    m = RandomForestRegressor(n_estimators=120, min_samples_leaf=3, n_jobs=-1, random_state=1).fit(X, y)
    MODELS[h] = m
    META[h] = {"mean": X.mean(0), "r2_cv": float(cross_val_score(m, X, y, cv=5, scoring="r2").mean()),
               "importance": dict(zip(SPEC[h], map(float, m.feature_importances_)))}

def level(s): return "Low" if s < 25 else "Moderate" if s < 50 else "High" if s < 75 else "Critical"

class Req(BaseModel):
    features: dict[str, float]

app = FastAPI(title="AEGIS ML Service")

@app.get("/health")
def health(): return {"ok": True, "models": {h: round(m["r2_cv"], 3) for h, m in META.items()}}

@app.post("/predict/{hazard}")
def predict(hazard: str, req: Req):
    if hazard not in SPEC: raise HTTPException(404, "unknown hazard")
    names = list(SPEC[hazard])
    if set(names) - set(req.features): raise HTTPException(422, f"need {names}")
    x = np.array([[req.features[k] for k in names]])
    m = MODELS[hazard]
    tree_preds = np.array([t.predict(x)[0] for t in m.estimators_])
    score = float(np.clip(tree_preds.mean(), 0, 100)); sd = float(tree_preds.std())
    # Per-prediction explanation: how much does each feature push this score vs. a typical reading?
    contrib = {}
    for i, k in enumerate(names):
        xb = x.copy(); xb[0, i] = META[hazard]["mean"][i]
        contrib[k] = round(score - float(m.predict(xb)[0]), 2)
    return {"hazard": hazard, "score": round(score, 1), "level": level(score),
            "confidence": round(float(np.clip(1 - sd / 25, 0, 1)), 2),
            "band": [round(max(0, score - 1.64 * sd), 1), round(min(100, score + 1.64 * sd), 1)],
            "contributions": contrib, "model_r2_cv": round(META[hazard]["r2_cv"], 3)}
