// Import the mysql2 promise-based library and built-in crypto
const mysql = require('mysql2/promise');
const crypto = require('crypto');

// Database connection configuration (update credentials if different)
const DB_CONFIG = {
  host: 'localhost',
  user: 'root',
  password: process.env.DB_PASSWORD || ''
};

// Main function to initialize the database, tables, and seed data
async function setupDatabase() {
  console.log('--- Connecting to MySQL Server ---');
  let connection;

  try {
    // Connect to MySQL server
    connection = await mysql.createConnection(DB_CONFIG);
    console.log('Successfully connected to MySQL! \n');

    // 1. Create the database if it doesn't already exist
    await connection.query('CREATE DATABASE IF NOT EXISTS mission_control_db');
    console.log('✔ Database "mission_control_db" created or already exists.');

    // Switch connection context to the newly created database
    await connection.changeUser({ database: 'mission_control_db' });

    // 2. Create the "missions" table
    const createMissionsTable = `
      CREATE TABLE IF NOT EXISTS missions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mission_name VARCHAR(100) NOT NULL,
        spacecraft VARCHAR(100) NOT NULL,
        launch_date DATETIME NOT NULL,
        status ENUM('ACTIVE', 'COMPLETED', 'ABORTED') NOT NULL DEFAULT 'ACTIVE'
      )
    `;
    await connection.query(createMissionsTable);
    console.log('✔ Table "missions" created.');

    // Create the "astronauts" table
    const createAstronautsTable = `
      CREATE TABLE IF NOT EXISTS astronauts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mission_id INT NOT NULL,
        name VARCHAR(100) NOT NULL,
        role ENUM('Commander', 'Pilot', 'Engineer', 'Scientist') NOT NULL
      )
    `;
    await connection.query(createAstronautsTable);
    console.log('✔ Table "astronauts" created.');

    // Create the "telemetry" table
    const createTelemetryTable = `
      CREATE TABLE IF NOT EXISTS telemetry (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mission_id INT NOT NULL,
        orbital_velocity DOUBLE NOT NULL,
        altitude DOUBLE NOT NULL,
        cabin_pressure DOUBLE NOT NULL,
        fuel_level DOUBLE NOT NULL,
        cabin_temperature DOUBLE NOT NULL,
        recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `;
    await connection.query(createTelemetryTable);
    console.log('✔ Table "telemetry" created.');

    // Create the "vitals" table
    const createVitalsTable = `
      CREATE TABLE IF NOT EXISTS vitals (
        id INT AUTO_INCREMENT PRIMARY KEY,
        astronaut_id INT NOT NULL,
        heart_rate DOUBLE NOT NULL,
        oxygen_saturation DOUBLE NOT NULL,
        body_temperature DOUBLE NOT NULL,
        recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `;
    await connection.query(createVitalsTable);
    console.log('✔ Table "vitals" created.');

    // Create the "stages" table
    const createStagesTable = `
      CREATE TABLE IF NOT EXISTS stages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mission_id INT NOT NULL,
        stage_order INT NOT NULL,
        stage_name VARCHAR(100) NOT NULL,
        status ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED') NOT NULL DEFAULT 'PENDING',
        started_at DATETIME NULL,
        completed_at DATETIME NULL
      )
    `;
    await connection.query(createStagesTable);
    console.log('✔ Table "stages" created.');

    // Create the "alerts" table
    const createAlertsTable = `
      CREATE TABLE IF NOT EXISTS alerts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mission_id INT NOT NULL,
        alert_type VARCHAR(100) NOT NULL,
        message TEXT NOT NULL,
        severity ENUM('WARNING', 'CRITICAL') NOT NULL,
        acknowledged BOOLEAN DEFAULT false,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `;
    await connection.query(createAlertsTable);
    console.log('✔ Table "alerts" created.');

    // Create the "debrief_logs" table
    const createLogsTable = `
      CREATE TABLE IF NOT EXISTS debrief_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mission_id INT NOT NULL,
        author VARCHAR(100) NOT NULL,
        category ENUM('GENERAL', 'INCIDENT', 'ENGINEERING', 'MEDICAL') NOT NULL,
        log_text TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `;
    await connection.query(createLogsTable);
    console.log('✔ Table "debrief_logs" created.');

    // Create the "operators" table
    const createOperatorsTable = `
      CREATE TABLE IF NOT EXISTS operators (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) NOT NULL UNIQUE,
        password_hash VARCHAR(128) NOT NULL,
        callsign VARCHAR(100) NOT NULL,
        role VARCHAR(50) NOT NULL,
        clearance_level VARCHAR(30) NOT NULL,
        badge_id VARCHAR(20) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'ON_DUTY',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `;
    await connection.query(createOperatorsTable);
    console.log('✔ Table "operators" created.');

    // 3. Clear existing data so setup can be re-run safely
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    await connection.query('TRUNCATE TABLE missions');
    await connection.query('TRUNCATE TABLE astronauts');
    await connection.query('TRUNCATE TABLE telemetry');
    await connection.query('TRUNCATE TABLE vitals');
    await connection.query('TRUNCATE TABLE stages');
    await connection.query('TRUNCATE TABLE alerts');
    await connection.query('TRUNCATE TABLE debrief_logs');
    await connection.query('TRUNCATE TABLE operators');
    await connection.query('SET FOREIGN_KEY_CHECKS = 1');
    console.log('✔ Tables truncated for clean setup.');

    // 4. Insert Seed Data: 1 active mission
    const insertMissionQuery = `
      INSERT INTO missions (mission_name, spacecraft, launch_date, status)
      VALUES (?, ?, ?, ?)
    `;
    const launchDate = new Date(Date.now() - 3600 * 1000 * 4); // Launched 4 hours ago
    const [missionResult] = await connection.query(insertMissionQuery, [
      'Orion-7',
      'Aegis-IV Deep Space Explorer',
      launchDate,
      'ACTIVE'
    ]);
    const missionId = missionResult.insertId;
    console.log('✔ Mission "Orion-7" inserted.');

    // 5. Insert Seed Data: 4 astronauts
    const insertAstronautQuery = `
      INSERT INTO astronauts (mission_id, name, role)
      VALUES (?, ?, ?)
    `;
    const astronautsList = [
      { name: 'Cmdr. Sarah Vance', role: 'Commander' },
      { name: 'Lt. Marcus Chen', role: 'Pilot' },
      { name: 'Dr. Elena Rostova', role: 'Scientist' },
      { name: 'Eng. Jax Walker', role: 'Engineer' }
    ];

    const astronautIds = [];
    for (const astro of astronautsList) {
      const [res] = await connection.query(insertAstronautQuery, [missionId, astro.name, astro.role]);
      astronautIds.push(res.insertId);
    }
    console.log('✔ 4 Astronauts inserted.');

    // 6. Insert Seed Data: 9 mission stages
    // Stages: Pre-Launch, Liftoff, Max-Q, Stage Separation (COMPLETED), Orbit Insertion (IN_PROGRESS), rest PENDING
    const stagesList = [
      { order: 1, name: 'Pre-Launch', status: 'COMPLETED', startedOffset: 240, completedOffset: 230 },
      { order: 2, name: 'Liftoff', status: 'COMPLETED', startedOffset: 230, completedOffset: 220 },
      { order: 3, name: 'Max-Q', status: 'COMPLETED', startedOffset: 220, completedOffset: 210 },
      { order: 4, name: 'Stage Separation', status: 'COMPLETED', startedOffset: 210, completedOffset: 195 },
      { order: 5, name: 'Orbit Insertion', status: 'IN_PROGRESS', startedOffset: 195, completedOffset: null },
      { order: 6, name: 'Docking', status: 'PENDING', startedOffset: null, completedOffset: null },
      { order: 7, name: 'Deorbit Burn', status: 'PENDING', startedOffset: null, completedOffset: null },
      { order: 8, name: 'Re-entry', status: 'PENDING', startedOffset: null, completedOffset: null },
      { order: 9, name: 'Splashdown', status: 'PENDING', startedOffset: null, completedOffset: null }
    ];

    const insertStageQuery = `
      INSERT INTO stages (mission_id, stage_order, stage_name, status, started_at, completed_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    const now = Date.now();
    for (const stage of stagesList) {
      const startedAt = stage.startedOffset ? new Date(now - stage.startedOffset * 60 * 1000) : null;
      const completedAt = stage.completedOffset ? new Date(now - stage.completedOffset * 60 * 1000) : null;
      await connection.query(insertStageQuery, [
        missionId,
        stage.order,
        stage.name,
        stage.status,
        startedAt,
        completedAt
      ]);
    }
    console.log('✔ 9 Mission stages inserted.');

    // 7. Insert Seed Data: 10 historical telemetry readings
    const insertTelemetryQuery = `
      INSERT INTO telemetry (mission_id, orbital_velocity, altitude, cabin_pressure, fuel_level, cabin_temperature, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    for (let i = 9; i >= 0; i--) {
      const timeOffset = i * 30 * 1000; // 30 seconds apart
      const recordTime = new Date(now - timeOffset);
      const velocity = parseFloat((7.65 + (Math.random() * 0.04 - 0.02)).toFixed(2));
      const altitude = parseFloat((405.0 + (Math.random() * 2 - 1)).toFixed(1));
      const pressure = parseFloat((101.3 + (Math.random() * 0.4 - 0.2)).toFixed(1));
      const fuel = parseFloat((82.0 - (9 - i) * 0.3).toFixed(1));
      const temperature = parseFloat((21.5 + (Math.random() * 0.6 - 0.3)).toFixed(1));

      await connection.query(insertTelemetryQuery, [
        missionId,
        velocity,
        altitude,
        pressure,
        fuel,
        temperature,
        recordTime
      ]);
    }
    console.log('✔ 10 Telemetry records inserted.');

    // 8. Insert Seed Data: Vitals for each astronaut
    const insertVitalQuery = `
      INSERT INTO vitals (astronaut_id, heart_rate, oxygen_saturation, body_temperature, recorded_at)
      VALUES (?, ?, ?, ?, ?)
    `;
    const initialVitals = [
      { hr: 68, spo2: 98.5, temp: 36.6 },
      { hr: 84, spo2: 98.0, temp: 36.8 },
      { hr: 72, spo2: 99.0, temp: 36.5 },
      { hr: 76, spo2: 97.8, temp: 36.7 }
    ];
    for (let i = 0; i < astronautIds.length; i++) {
      const astroId = astronautIds[i];
      const vit = initialVitals[i];
      await connection.query(insertVitalQuery, [
        astroId,
        vit.hr,
        vit.spo2,
        vit.temp,
        new Date()
      ]);
    }
    console.log('✔ Vitals for 4 astronauts inserted.');

    // 9. Insert Seed Data: 3 sample alerts
    const insertAlertQuery = `
      INSERT INTO alerts (mission_id, alert_type, message, severity, acknowledged, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    const sampleAlerts = [
      {
        type: 'PRESSURE_DROP',
        message: 'Cabin pressure transient drop to 99.8 kPa during airlock cycle',
        severity: 'WARNING',
        ack: false,
        offset: 15
      },
      {
        type: 'HIGH_HEART_RATE',
        message: 'Elevated heart rate (124 bpm) observed on Lt. Marcus Chen during stage separation burn',
        severity: 'WARNING',
        ack: true,
        offset: 75
      },
      {
        type: 'VELOCITY_DEVIATION',
        message: 'Orbital velocity dropped slightly below nominal threshold (-0.12 km/s)',
        severity: 'WARNING',
        ack: false,
        offset: 5
      }
    ];
    for (const alert of sampleAlerts) {
      const alertTime = new Date(now - alert.offset * 60 * 1000);
      await connection.query(insertAlertQuery, [
        missionId,
        alert.type,
        alert.message,
        alert.severity,
        alert.ack,
        alertTime
      ]);
    }
    console.log('✔ 3 Sample alerts inserted.');

    // 10. Insert Seed Data: 4 debrief logs
    const insertLogQuery = `
      INSERT INTO debrief_logs (mission_id, author, category, log_text, created_at)
      VALUES (?, ?, ?, ?, ?)
    `;
    const sampleLogs = [
      {
        author: 'Cmdr. Sarah Vance',
        category: 'GENERAL',
        text: 'Pre-launch checklists and onboard avionics synchronization completed with zero discrepancies. Crew spirits high.',
        offset: 210
      },
      {
        author: 'Eng. Jax Walker',
        category: 'ENGINEERING',
        text: 'Stage 1 separation executed smoothly. Booster telemetry verified clean trajectory and fuel line purge.',
        offset: 180
      },
      {
        author: 'Lt. Marcus Chen',
        category: 'INCIDENT',
        text: 'Minor attitude thruster fluctuation observed at T+12:40. Switched to secondary gimbal channel and stabilized.',
        offset: 90
      },
      {
        author: 'Dr. Elena Rostova',
        category: 'MEDICAL',
        text: 'Biometric telemetry baseline stable across all crew members following high-G acceleration phase.',
        offset: 45
      }
    ];
    for (const log of sampleLogs) {
      const logTime = new Date(now - log.offset * 60 * 1000);
      await connection.query(insertLogQuery, [
        missionId,
        log.author,
        log.category,
        log.text,
        logTime
      ]);
    }
    console.log('✔ 4 Debrief logs inserted.');

    // 11. Insert Seed Data: 4 Ground Station Operators
    const insertOperatorQuery = `
      INSERT INTO operators (username, password_hash, callsign, role, clearance_level, badge_id, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const seedOperators = [
      {
        username: 'fsdadmin',
        password: 'fsdadmin',
        callsign: 'Cmdr. FSD Admin',
        role: 'Chief Flight Director',
        clearance: 'LEVEL 5 - UNRESTRICTED',
        badge: 'FSD-001',
        status: 'ON_DUTY'
      },
      {
        username: 'flight.director',
        password: 'orion2026',
        callsign: 'Cmdr. Sarah Vance',
        role: 'Flight Director',
        clearance: 'LEVEL 5 - UNRESTRICTED',
        badge: 'MC-001',
        status: 'ON_DUTY'
      },
      {
        username: 'telemetry.lead',
        password: 'orion2026',
        callsign: 'Lt. Marcus Chen',
        role: 'Telemetry Lead',
        clearance: 'LEVEL 4 - AVIONICS',
        badge: 'MC-007',
        status: 'ON_DUTY'
      },
      {
        username: 'flight.surgeon',
        password: 'orion2026',
        callsign: 'Dr. Elena Rostova',
        role: 'Flight Surgeon',
        clearance: 'LEVEL 3 - BIOMETRICS',
        badge: 'MC-012',
        status: 'ON_DUTY'
      },
      {
        username: 'capcom.lead',
        password: 'orion2026',
        callsign: 'Eng. Jax Walker',
        role: 'Capsule Communicator',
        clearance: 'LEVEL 3 - COMMS',
        badge: 'MC-015',
        status: 'ON_DUTY'
      }
    ];

    for (const op of seedOperators) {
      const passHash = crypto.createHash('sha256').update(op.password).digest('hex');
      await connection.query(insertOperatorQuery, [
        op.username,
        passHash,
        op.callsign,
        op.role,
        op.clearance,
        op.badge,
        op.status
      ]);
    }
    console.log('✔ Ground station operators inserted (including fsdadmin / fsdadmin).');

    console.log('\n✔ All setup steps completed successfully!');

  } catch (error) {
    console.error('Error during setup:', error.message);
  } finally {
    if (connection) {
      await connection.end();
      console.log('Connection closed.');
    }
  }
}

// Execute the database setup script
setupDatabase();
