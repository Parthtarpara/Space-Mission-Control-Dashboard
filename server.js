// Import core libraries
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const pool = require('./db');

// Initialize Express application
const app = express();
const PORT = 3000;

// Enable middleware for JSON parsing, CORS, and serving static frontend files
app.use(express.json());
app.use(cors());
app.use(express.static('public'));

// In-memory active operator sessions (token -> operator profile)
const activeSessions = new Map();

// =====================================================
// LIVE TELEMETRY SIMULATOR
// =====================================================

// Helper function to check threshold anomalies and create alerts
async function checkThresholds(telemetry, vitalsList) {
  try {
    const alertsToTrigger = [];

    // Check fuel level thresholds
    if (telemetry.fuel_level < 10) {
      alertsToTrigger.push({
        type: 'LOW_FUEL',
        message: `CRITICAL: Fuel reserves depleted to ${telemetry.fuel_level.toFixed(1)}%! Immediate mission abort or thruster shutdown protocol required.`,
        severity: 'CRITICAL'
      });
    } else if (telemetry.fuel_level < 20) {
      alertsToTrigger.push({
        type: 'LOW_FUEL',
        message: `WARNING: Low fuel level detected (${telemetry.fuel_level.toFixed(1)}%). Monitor burn efficiency.`,
        severity: 'WARNING'
      });
    }

    // Check cabin pressure thresholds
    if (telemetry.cabin_pressure < 98) {
      alertsToTrigger.push({
        type: 'PRESSURE_DROP',
        message: `CRITICAL: Cabin pressure drop detected (${telemetry.cabin_pressure.toFixed(1)} kPa). Check seal integrity.`,
        severity: 'CRITICAL'
      });
    } else if (telemetry.cabin_pressure > 104) {
      alertsToTrigger.push({
        type: 'PRESSURE_SPIKE',
        message: `CRITICAL: Cabin overpressure detected (${telemetry.cabin_pressure.toFixed(1)} kPa). Verify relief valve function.`,
        severity: 'CRITICAL'
      });
    }

    // Check orbital velocity threshold
    if (telemetry.orbital_velocity < 7.5) {
      alertsToTrigger.push({
        type: 'VELOCITY_DEVIATION',
        message: `WARNING: Sub-orbital velocity detected (${telemetry.orbital_velocity.toFixed(2)} km/s). Orbit decay risk.`,
        severity: 'WARNING'
      });
    }

    // Check astronaut vitals thresholds
    for (const vital of vitalsList) {
      if (vital.heart_rate > 120) {
        alertsToTrigger.push({
          type: 'HIGH_HEART_RATE',
          message: `WARNING: Elevated heart rate (${vital.heart_rate} bpm) for ${vital.name || 'astronaut'}.`,
          severity: 'WARNING'
        });
      }
      if (vital.oxygen_saturation < 92) {
        alertsToTrigger.push({
          type: 'LOW_OXYGEN',
          message: `CRITICAL: Hypoxia risk! Low blood SpO2 (${vital.oxygen_saturation}%) for ${vital.name || 'astronaut'}.`,
          severity: 'CRITICAL'
        });
      }
    }

    // Insert alerts only if an unacknowledged alert of the same type does not already exist
    for (const alert of alertsToTrigger) {
      const [existing] = await pool.query(
        'SELECT id FROM alerts WHERE alert_type = ? AND acknowledged = false',
        [alert.type]
      );

      if (existing.length === 0) {
        await pool.query(
          'INSERT INTO alerts (mission_id, alert_type, message, severity, acknowledged, created_at) VALUES (?, ?, ?, ?, false, NOW())',
          [telemetry.mission_id || 1, alert.type, alert.message, alert.severity]
        );
        console.log(`[SIMULATOR ALERT] Generated ${alert.severity} alert: ${alert.type}`);
      }
    }
  } catch (error) {
    console.error('Error during threshold check:', error.message);
  }
}

// Function to simulate telemetry changes every 3 seconds
async function runSimulatorCycle() {
  try {
    // 1. Fetch latest telemetry row
    const [telemetryRows] = await pool.query(
      'SELECT * FROM telemetry ORDER BY recorded_at DESC, id DESC LIMIT 1'
    );

    if (telemetryRows.length === 0) {
      return;
    }

    const prevTelemetry = telemetryRows[0];
    const missionId = prevTelemetry.mission_id || 1;

    // Check for occasional random spike (approx 5% probability) for interactive demo
    const isSpike = Math.random() < 0.05;

    // Calculate small random deltas
    let velocityDelta = (Math.random() * 0.04 - 0.02);
    let altitudeDelta = (Math.random() * 0.4 - 0.2);
    let pressureDelta = (Math.random() * 0.2 - 0.1);
    let tempDelta = (Math.random() * 0.2 - 0.1);
    let fuelBurn = (Math.random() * 0.08 + 0.04); // Fuel slowly decreases

    let newVelocity = parseFloat((prevTelemetry.orbital_velocity + velocityDelta).toFixed(2));
    let newAltitude = parseFloat((prevTelemetry.altitude + altitudeDelta).toFixed(1));
    let newPressure = parseFloat((prevTelemetry.cabin_pressure + pressureDelta).toFixed(1));
    let newFuel = parseFloat((prevTelemetry.fuel_level - fuelBurn).toFixed(1));
    let newTemp = parseFloat((prevTelemetry.cabin_temperature + tempDelta).toFixed(1));

    // Reset fuel if it runs all the way down so simulator can keep going indefinitely
    if (newFuel <= 4.0) {
      newFuel = 85.0;
    }

    // Keep normal values in realistic bounds unless a demo spike occurs
    if (!isSpike) {
      if (newVelocity < 7.62) newVelocity = 7.64;
      if (newVelocity > 7.72) newVelocity = 7.68;
      if (newPressure < 100.8) newPressure = 101.2;
      if (newPressure > 101.8) newPressure = 101.4;
      if (newTemp < 20.8) newTemp = 21.3;
      if (newTemp > 22.4) newTemp = 21.6;
    } else {
      // Demo anomaly spike event
      const spikeType = Math.floor(Math.random() * 3);
      if (spikeType === 0) {
        newPressure = 97.2; // Triggers PRESSURE_DROP alert
        console.log('[SIMULATOR] Triggered demo pressure drop spike');
      } else if (spikeType === 1) {
        newVelocity = 7.44; // Triggers VELOCITY_DEVIATION alert
        console.log('[SIMULATOR] Triggered demo velocity deviation spike');
      }
    }

    // Insert new telemetry record
    await pool.query(
      'INSERT INTO telemetry (mission_id, orbital_velocity, altitude, cabin_pressure, fuel_level, cabin_temperature, recorded_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
      [missionId, newVelocity, newAltitude, newPressure, newFuel, newTemp]
    );

    // 2. Fetch list of astronauts
    const [astronauts] = await pool.query('SELECT id, name FROM astronauts WHERE mission_id = ?', [missionId]);

    const latestVitals = [];
    for (const astro of astronauts) {
      // Retrieve the astronaut's most recent vital signs
      const [lastVitalRows] = await pool.query(
        'SELECT * FROM vitals WHERE astronaut_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1',
        [astro.id]
      );

      let prevHr = lastVitalRows.length > 0 ? lastVitalRows[0].heart_rate : 72;
      let prevSpo2 = lastVitalRows.length > 0 ? lastVitalRows[0].oxygen_saturation : 98.5;
      let prevTemp = lastVitalRows.length > 0 ? lastVitalRows[0].body_temperature : 36.6;

      let nextHr = Math.round(prevHr + (Math.random() * 4 - 2));
      let nextSpo2 = parseFloat((prevSpo2 + (Math.random() * 0.4 - 0.2)).toFixed(1));
      let nextTemp = parseFloat((prevTemp + (Math.random() * 0.1 - 0.05)).toFixed(1));

      // Keep within standard human physiological ranges
      if (nextHr < 60) nextHr = 65;
      if (nextHr > 95) nextHr = 88;
      if (nextSpo2 > 99.5) nextSpo2 = 99.0;
      if (nextSpo2 < 96.0) nextSpo2 = 97.0;

      // 5% spike chance for astronaut biometrics
      if (isSpike && astro.id === astronauts[0].id) {
        nextHr = 126; // Triggers HIGH_HEART_RATE alert
      }

      await pool.query(
        'INSERT INTO vitals (astronaut_id, heart_rate, oxygen_saturation, body_temperature, recorded_at) VALUES (?, ?, ?, ?, NOW())',
        [astro.id, nextHr, nextSpo2, nextTemp]
      );

      latestVitals.push({
        astronaut_id: astro.id,
        name: astro.name,
        heart_rate: nextHr,
        oxygen_saturation: nextSpo2,
        body_temperature: nextTemp
      });
    }

    // 3. Evaluate threshold rules
    const currentTelemetryObj = {
      mission_id: missionId,
      orbital_velocity: newVelocity,
      altitude: newAltitude,
      cabin_pressure: newPressure,
      fuel_level: newFuel,
      cabin_temperature: newTemp
    };
    await checkThresholds(currentTelemetryObj, latestVitals);

    // 4. Cleanup step: Keep tables lightweight by pruning rows older than the newest 200
    await pool.query(`
      DELETE FROM telemetry 
      WHERE id NOT IN (
        SELECT id FROM (
          SELECT id FROM telemetry ORDER BY id DESC LIMIT 200
        ) AS keep_telemetry
      )
    `);

    await pool.query(`
      DELETE FROM vitals 
      WHERE id NOT IN (
        SELECT id FROM (
          SELECT id FROM vitals ORDER BY id DESC LIMIT 200
        ) AS keep_vitals
      )
    `);

  } catch (error) {
    console.error('Simulator error:', error.message);
  }
}

// Start simulator loop running every 3 seconds (3000ms)
setInterval(runSimulatorCycle, 3000);

// =====================================================
// API ROUTES
// =====================================================

// GET /api/missions - Fetch all missions
app.get('/api/missions', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM missions ORDER BY id ASC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/telemetry/latest - Fetch latest telemetry reading
app.get('/api/telemetry/latest', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM telemetry ORDER BY recorded_at DESC, id DESC LIMIT 1'
    );
    res.json(rows[0] || null);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/telemetry/history - Fetch last N telemetry records for trends
app.get('/api/telemetry/history', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 20;
    const [rows] = await pool.query(
      'SELECT * FROM telemetry ORDER BY recorded_at DESC, id DESC LIMIT ?',
      [limit]
    );
    // Reverse array so records are in chronological order (oldest to newest)
    res.json(rows.reverse());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/vitals/latest - Fetch latest vitals per astronaut with names
app.get('/api/vitals/latest', async (req, res) => {
  try {
    const query = `
      SELECT v.*, a.name, a.role
      FROM vitals v
      JOIN astronauts a ON v.astronaut_id = a.id
      INNER JOIN (
        SELECT astronaut_id, MAX(id) AS max_id
        FROM vitals
        GROUP BY astronaut_id
      ) latest ON v.id = latest.max_id
      ORDER BY a.id ASC
    `;
    const [rows] = await pool.query(query);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/stages - Fetch all mission stages in order
app.get('/api/stages', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM stages ORDER BY stage_order ASC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/stages/:id/advance - Mark stage COMPLETED and advance next to IN_PROGRESS
app.put('/api/stages/:id/advance', async (req, res) => {
  try {
    const stageId = req.params.id;

    // Get current stage details
    const [currentRows] = await pool.query('SELECT * FROM stages WHERE id = ?', [stageId]);
    if (currentRows.length === 0) {
      return res.status(404).json({ error: 'Stage not found' });
    }

    const currentStage = currentRows[0];

    // Mark current stage COMPLETED
    await pool.query(
      'UPDATE stages SET status = "COMPLETED", completed_at = NOW() WHERE id = ?',
      [stageId]
    );

    // Look for the next stage in numerical order
    const nextOrder = currentStage.stage_order + 1;
    const [nextRows] = await pool.query(
      'SELECT * FROM stages WHERE mission_id = ? AND stage_order = ?',
      [currentStage.mission_id, nextOrder]
    );

    if (nextRows.length > 0) {
      await pool.query(
        'UPDATE stages SET status = "IN_PROGRESS", started_at = NOW() WHERE id = ?',
        [nextRows[0].id]
      );
    }

    res.json({
      success: true,
      message: `Stage ${currentStage.stage_name} completed, next stage advanced.`
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/alerts - Fetch alerts (optional filter: ?status=open)
app.get('/api/alerts', async (req, res) => {
  try {
    let query = 'SELECT * FROM alerts';
    const params = [];

    if (req.query.status === 'open') {
      query += ' WHERE acknowledged = false';
    }

    query += ' ORDER BY created_at DESC, id DESC';
    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/alerts/:id/acknowledge - Mark alert as acknowledged
app.put('/api/alerts/:id/acknowledge', async (req, res) => {
  try {
    const alertId = req.params.id;
    await pool.query('UPDATE alerts SET acknowledged = true WHERE id = ?', [alertId]);
    res.json({ success: true, message: 'Alert acknowledged successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/logs - Fetch flight debrief logs (newest first)
app.get('/api/logs', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM debrief_logs ORDER BY created_at DESC, id DESC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/logs - Create a new debrief log entry
app.post('/api/logs', async (req, res) => {
  try {
    const { author, category, log_text, mission_id = 1 } = req.body;

    if (!author || !category || !log_text) {
      return res.status(400).json({ error: 'Author, category, and log_text are required fields.' });
    }

    const [result] = await pool.query(
      'INSERT INTO debrief_logs (mission_id, author, category, log_text, created_at) VALUES (?, ?, ?, ?, NOW())',
      [mission_id, author, category, log_text]
    );

    res.status(201).json({
      success: true,
      id: result.insertId,
      message: 'Debrief log added successfully'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/logs/:id - Delete a debrief log entry
app.delete('/api/logs/:id', async (req, res) => {
  try {
    const logId = req.params.id;
    await pool.query('DELETE FROM debrief_logs WHERE id = ?', [logId]);
    res.json({ success: true, message: 'Debrief log deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// =====================================================
// AUTHENTICATION & OPERATOR ENDPOINTS
// =====================================================

// GET /api/auth/operators - Return public list of operators for demo login presets
app.get('/api/auth/operators', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, username, callsign, role, clearance_level, badge_id, status FROM operators ORDER BY id ASC'
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/auth/login - Validate credentials and issue session token
app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required.' });
    }

    const passwordHash = crypto.createHash('sha256').update(password).digest('hex');

    const [rows] = await pool.query(
      'SELECT id, username, callsign, role, clearance_level, badge_id, status FROM operators WHERE username = ? AND password_hash = ?',
      [username.trim().toLowerCase(), passwordHash]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid Operator ID or Mission Security Key.' });
    }

    const operator = rows[0];

    // Generate random 48-char hex session token
    const token = crypto.randomBytes(24).toString('hex');
    activeSessions.set(token, {
      operator,
      loginTime: new Date()
    });

    res.json({
      success: true,
      token,
      operator
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/auth/me - Verify current operator session
app.get('/api/auth/me', (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : req.query.token;

  if (!token || !activeSessions.has(token)) {
    return res.status(401).json({ authenticated: false, error: 'Session expired or invalid.' });
  }

  const session = activeSessions.get(token);
  res.json({
    authenticated: true,
    operator: session.operator,
    loginTime: session.loginTime
  });
});

// POST /api/auth/logout - Invalidate operator session
app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : req.body.token;

  if (token && activeSessions.has(token)) {
    activeSessions.delete(token);
  }

  res.json({ success: true, message: 'Logged out successfully.' });
});

// Start Express web server
app.listen(PORT, () => {
  console.log(`🚀 Space Mission Control Dashboard running on http://localhost:${PORT}`);
});
