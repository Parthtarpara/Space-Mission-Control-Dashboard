# Space Mission Control Dashboard

A centralized real-time spaceflight monitoring dashboard built with Node.js, Express, MySQL, Vue.js 2 (CDN), and Tailwind CSS (CDN).

---

## Getting Started

### 1. Install and Start MySQL
Ensure MySQL server is installed and running on your local machine (e.g. running on default port `3306`).

### 2. Update Database Password (If Needed)
Open `db-setup.js` and `db.js`. Set the `DB_PASSWORD` environment variable, or update the `password` field in `DB_CONFIG` (defaults to `''`):
```javascript
const DB_CONFIG = {
  host: 'localhost',
  user: 'root',
  password: process.env.DB_PASSWORD || ''
};
```

### 3. Install Dependencies
```bash
npm install
```

### 4. Setup Database and Seed Data
```bash
npm run setup
```
This script creates `mission_control_db`, generates the schema, and seeds active mission data, astronauts, stages, telemetry history, and debrief logs.

### 5. Start the Application Server
```bash
npm start
```
Starts the Express server on port 3000 with the active background telemetry simulator running every 3 seconds.

### 6. Open the Dashboard
Navigate to:
```
http://localhost:3000
```

---

## API Routes Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/missions` | Returns all missions from the database |
| `GET` | `/api/telemetry/latest` | Returns the latest spacecraft telemetry reading |
| `GET` | `/api/telemetry/history?limit=20` | Returns recent telemetry history (chronological order) for trends |
| `GET` | `/api/vitals/latest` | Returns the latest vital signs for each astronaut crew member |
| `GET` | `/api/stages` | Returns all 9 mission stages ordered by `stage_order` |
| `PUT` | `/api/stages/:id/advance` | Marks current stage as `COMPLETED` and advances next stage to `IN_PROGRESS` |
| `GET` | `/api/alerts` | Returns anomaly alerts (optional query `?status=open` for unacknowledged) |
| `PUT` | `/api/alerts/:id/acknowledge` | Marks the specified anomaly alert as acknowledged |
| `GET` | `/api/logs` | Returns all flight debrief logs sorted newest first |
| `POST` | `/api/logs` | Adds a new flight debrief log entry (`author`, `category`, `log_text`) |
| `DELETE` | `/api/logs/:id` | Deletes a flight debrief log entry by ID |

---

## Architecture & Features

- **No Build Tools**: Pure HTML, CSS, and JavaScript. Loaded directly via CDN without Vite, Webpack, or npm build pipelines.
- **Custom Vue Directives**:
  - `v-format-date`: Formats MySQL datetime strings into readable human timestamps with both `inserted` and `update` lifecycle hooks.
  - `v-status-color`: Dynamically sets green, yellow, or red status text styling based on sensor and flight state.
  - `v-gauge-width`: Sets visual progress bar and gauge widths dynamically as percentages.
  - `v-blink`: Triggers pulsing alert animation (`animate-pulse`) when severity is `CRITICAL`.
- **Live Simulator Engine**: Background service inside `server.js` running every 3 seconds to generate realistic telemetry drift, biometrics, demo anomaly triggers, and automated alert logging with 200-row retention cleanup.
