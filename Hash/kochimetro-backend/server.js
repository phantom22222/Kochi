// server.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');
const bodyParser = require('body-parser');

const app = express();
app.use(cors());
app.use(bodyParser.json());

const JWT_SECRET = process.env.JWT_SECRET || 'change_this_secret';

// ---- helper: auth middleware
function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'Missing token' });
  const token = auth.split(' ')[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// ---- AUTH
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });
  const ok = bcrypt.compareSync(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
  const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '8h' });
  res.json({ token, user: { id: user.id, email: user.email, name: user.name } });
});

// ---- TRAINS
app.get('/api/trains', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM trains ORDER BY priority ASC, score DESC').all();
  res.json(rows);
});
app.get('/api/trains/:train_id', authMiddleware, (req, res) => {
  const t = db.prepare('SELECT * FROM trains WHERE train_id = ?').get(req.params.train_id);
  if (!t) return res.status(404).json({ error: 'Not found' });
  res.json(t);
});
app.post('/api/trains', authMiddleware, (req, res) => {
  const { train_id, name, status, mileage, certificate_valid_until, last_service_date, score, priority, cleaning_slot, geometry } = req.body;
  const stmt = db.prepare(`INSERT INTO trains (train_id,name,status,mileage,certificate_valid_until,last_service_date,score,priority,cleaning_slot,geometry)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  try {
    stmt.run(train_id, name, status, mileage || 0, certificate_valid_until || null, last_service_date || null, score || 0, priority || 3, cleaning_slot || null, geometry || null);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
app.put('/api/trains/:train_id', authMiddleware, (req, res) => {
  const fields = req.body;
  const allowed = ['name','status','mileage','certificate_valid_until','last_service_date','score','priority','cleaning_slot','geometry'];
  const updates = [];
  const values = [];
  for (const k of allowed) {
    if (k in fields) {
      updates.push(`${k} = ?`);
      values.push(fields[k]);
    }
  }
  if (!updates.length) return res.status(400).json({ error: 'No updatable fields' });
  values.push(req.params.train_id);
  const sql = `UPDATE trains SET ${updates.join(', ')} WHERE train_id = ?`;
  db.prepare(sql).run(...values);
  res.json({ ok: true });
});
app.delete('/api/trains/:train_id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM trains WHERE train_id = ?').run(req.params.train_id);
  res.json({ ok: true });
});

// ---- MAINTENANCE
app.get('/api/maintenance', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM maintenance ORDER BY scheduled_at').all();
  res.json(rows);
});
app.post('/api/maintenance', authMiddleware, (req, res) => {
  const { train_id, title, bay, scheduled_at, status } = req.body;
  db.prepare('INSERT INTO maintenance (train_id,title,bay,scheduled_at,status) VALUES (?,?,?,?,?)')
    .run(train_id, title, bay, scheduled_at, status || 'Scheduled');
  res.json({ ok: true });
});
app.put('/api/maintenance/:id', authMiddleware, (req, res) => {
  const { title, bay, scheduled_at, status } = req.body;
  db.prepare('UPDATE maintenance SET title=?, bay=?, scheduled_at=?, status=? WHERE id=?')
    .run(title, bay, scheduled_at, status, req.params.id);
  res.json({ ok: true });
});

// ---- WORKORDERS
app.get('/api/workorders', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM workorders ORDER BY due_date DESC').all();
  res.json(rows);
});
app.post('/api/workorders', authMiddleware, (req, res) => {
  const { wo_no, train_id, description, priority, status, due_date } = req.body;
  db.prepare('INSERT INTO workorders (wo_no,train_id,description,priority,status,due_date) VALUES (?,?,?,?,?,?)')
    .run(wo_no, train_id, description, priority || 'Low', status || 'Scheduled', due_date);
  res.json({ ok: true });
});
app.put('/api/workorders/:id', authMiddleware, (req, res) => {
  const { status } = req.body;
  db.prepare('UPDATE workorders SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ ok: true });
});

// ---- NOTIFICATIONS
app.get('/api/notifications', authMiddleware, (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications ORDER BY created_at DESC').all();
  res.json(rows);
});
app.post('/api/notifications', authMiddleware, (req, res) => {
  const { title, message, severity } = req.body;
  db.prepare('INSERT INTO notifications (title,message,severity,created_at,read) VALUES (?,?,?,?,0)')
    .run(title, message, severity || 'low', new Date().toISOString());
  res.json({ ok: true });
});
app.put('/api/notifications/:id/read', authMiddleware, (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ---- SIMULATOR (WHAT-IF)
app.post('/api/simulate', authMiddleware, (req, res) => {
  // Accepts { mileageAdjust: number, priorityOverride: number (1-3), certStatus: 'valid'|'expiring'|'expired', targetTrainIds: [] }
  const { mileageAdjust = 0, priorityOverride, certStatus, targetTrainIds = [] } = req.body;

  // Simple simulation logic:
  // - change score by +0.01 per 100 km added (example)
  // - if certStatus == expiring -> reduce score by 8, expired -> reduce by 15
  // - priorityOverride reduces (improves) priority number for chosen trains
  const results = [];
  const trains = targetTrainIds.length
    ? db.prepare(`SELECT * FROM trains WHERE train_id IN (${targetTrainIds.map(()=>'?').join(',')})`).all(...targetTrainIds)
    : db.prepare('SELECT * FROM trains').all();

  for (const t of trains) {
    let deltaScore = (mileageAdjust / 100) * 0.01;
    if (certStatus === 'expiring') deltaScore -= 8;
    if (certStatus === 'expired') deltaScore -= 15;
    const newScore = Math.max(0, Math.round((t.score + deltaScore) * 10) / 10);
    let newPriority = t.priority;
    if (priorityOverride) newPriority = Math.min(3, Math.max(1, priorityOverride));

    results.push({
      train_id: t.train_id,
      old_score: t.score,
      new_score: newScore,
      old_priority: t.priority,
      new_priority: newPriority
    });
  }

  res.json({
    summary: `${results.length} train(s) simulated`,
    results
  });
});

// ---- simple health
app.get('/api/ping', (req,res) => res.json({ ok: true, time: new Date().toISOString() }));

// ---- start
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Kochi Metro backend running on http://localhost:${PORT}`));