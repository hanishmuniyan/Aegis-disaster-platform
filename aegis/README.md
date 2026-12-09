# AEGIS: AI-Driven Disaster Management Platform

Real-time, explainable risk intelligence for **cyclones, earthquakes and floods**, built with the MERN stack and a Python Random Forest ML service.

## What makes it different

| Feature | What it does |
|---|---|
| **Compound risk index** | Combines the three hazards and models cascades (cyclone rain on saturated soil, quake-damaged embankments), so the headline number reflects combined danger. |
| **Explainable predictions** | Every score shows which inputs pushed it up or down, computed per prediction by swapping each feature for its typical value. |
| **Uncertainty bands** | Spread across the forest's trees gives a likely range and a confidence figure, not just a point estimate. |
| **Alert hysteresis** | An alert opens only after High risk persists for two readings and closes once risk returns to Low, which reduces false alarms. |
| **What-if simulator** | Move sliders to see how the model scores a hypothetical storm or flood. |
| **Graceful degradation** | If the ML service is down, the backend falls back to a heuristic and labels it, so the dashboard keeps working. |
| **Java notification service** | A Spring Boot 3 microservice routes alerts by severity (Moderate: dashboard; High: +email, SMS; Critical: +authority hotline) and suppresses duplicates during a cooldown unless severity escalates. Unit-tested with JUnit 5. |
| **Live push** | Socket.io streams updates with no polling. JWT-protected admin actions. |

> Earthquakes can't be predicted in time. The earthquake module does **seismic risk assessment**, not event prediction.

## Architecture
```
sensor feed (simulated) -> Node/Express + Socket.io -> ML service (FastAPI, scikit-learn RF)
                                  |-> Java Spring Boot notification service (escalation, SMS/email)
                              React dashboard  <-- live riskUpdate / newAlert events
```

## Run it
```bash
# 1. ML service
cd ml-service && pip install -r requirements.txt && uvicorn main:app --port 8000
# 2. Backend
cd server && npm install && npm start
# 3. Java notification service (Java 17 + Maven)
cd notification-service && mvn spring-boot:run     # :8081, run tests with: mvn test
# 4. Frontend
cd client && npm install && npm run dev      # http://localhost:5173
```
Or: `docker-compose up --build` for ML + backend.
Admin password (dev): `admin123`. Set `JWT_SECRET` and `ADMIN_PASSWORD` in production.

## API
| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/login` | Admin JWT |
| GET | `/api/state` | Latest risk per region |
| GET | `/api/alerts` | Alert history |
| POST | `/api/alerts/:id/ack` | Acknowledge alert (admin) |
| POST | `/api/predict/:hazard` | What-if prediction |
| POST | `/api/notify` (Java, :8081) | Route an alert to channels |
| GET | `/api/notifications` | Delivery history |
| POST | `/predict/:hazard` (ML) | Score, level, band, contributions |

## Honest limits
Training data is physics-informed **synthetic** data and the sensor feed is simulated. To go real, replace `make_data` in `ml-service/main.py` (IBTrACS, USGS, GloFAS) and the simulator in `server/index.js`.

## Roadmap
MongoDB persistence (Mongoose), USGS live earthquake feed, LSTM forecasting, real Twilio/SMTP channels in the Java service, GIS heat maps, CI/CD.
