// db.js
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DB_FILE = path.join(__dirname, 'data.db');
const SEED_FILE = path.join(__dirname, 'seed.sql');

const db = new Database(DB_FILE);

// Run seed.sql if database is empty (simple check: trains table exists?)
const row = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='trains'").get();
if (!row) {
  console.log('Initializing DB from seed.sql ...');
  const sql = fs.readFileSync(SEED_FILE, 'utf8');
  db.exec(sql);
  console.log('Database initialized.');
}

module.exports = db;