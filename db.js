// Import the mysql2 promise library
const mysql = require('mysql2/promise');

// MySQL connection configuration for mission_control_db
const DB_CONFIG = {
  host: 'localhost',
  user: 'root',
  password: process.env.DB_PASSWORD || '',
  database: 'mission_control_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};

// Create a shared connection pool
const pool = mysql.createPool(DB_CONFIG);

// Export the pool for use across the application
module.exports = pool;
