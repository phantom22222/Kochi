BEGIN TRANSACTION;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT
);

CREATE TABLE IF NOT EXISTS trains (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  train_id TEXT UNIQUE NOT NULL, -- e.g. TS001
  name TEXT,
  status TEXT, -- Service Ready, Maintenance, Standby
  mileage INTEGER,
  certificate_valid_until TEXT, -- ISO date yyyy-mm-dd
  last_service_date TEXT,
  score REAL,
  priority INTEGER,
  cleaning_slot TEXT,
  geometry TEXT
);

CREATE TABLE IF NOT EXISTS maintenance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  train_id TEXT,
  title TEXT,
  bay TEXT,
  scheduled_at TEXT,
  status TEXT
);

CREATE TABLE IF NOT EXISTS workorders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wo_no TEXT UNIQUE,
  train_id TEXT,
  description TEXT,
  priority TEXT,
  status TEXT,
  due_date TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT,
  message TEXT,
  severity TEXT,
  created_at TEXT,
  read INTEGER DEFAULT 0
);

-- seed a default admin user (password: password123)
INSERT OR IGNORE INTO users (email, password_hash, name)
VALUES ('admin@kochimetro.org', '$2a$10$uV1ZpYwJ9xNMb3R8u/1LfeQ9y3Y1h3u9jzvJXn6Xkm8QGfZ9d9/Ja', 'Admin User');

-- sample trains
INSERT OR IGNORE INTO trains (train_id,name,status,mileage,certificate_valid_until,last_service_date,score,priority,cleaning_slot,geometry) VALUES
('TS001','Alpha','Service Ready',125000,'2025-08-01','2024-05-15',94.2,1,'08:00-09:00','Standard'),
('TS002','Beta','Maintenance',180000,'2024-12-15','2024-04-03',78.0,2,NULL,'Narrow'),
('TS003','Gamma','Service Ready',95000,'2025-01-20','2024-04-22',87.5,1,'10:00-11:00','Wide'),
('TS004','Delta','Standby',110000,'2025-03-15','2024-05-10',65.0,3,'',''),
('TS005','Epsilon','Maintenance',155000,'2024-11-30','2024-01-05',72.8,2,'','');

-- sample maintenance
INSERT OR IGNORE INTO maintenance (train_id,title,bay,scheduled_at,status) VALUES
('TS002','Full Inspection','IBL Bay 3','2024-06-16 08:00','Scheduled'),
('TS005','Brake System','IBL Bay 1','2024-06-19 10:00','Scheduled'),
('TS007','HVAC Service','IBL Bay 2','2024-06-24 13:00','Scheduled');

-- sample workorders
INSERT OR IGNORE INTO workorders (wo_no,train_id,description,priority,status,due_date) VALUES
('WO-2024-001','TS002','Full inspection and certification','High','In Progress','2024-06-15'),
('WO-2024-002','TS005','Brake pad replacement','Medium','Overdue','2024-06-10'),
('WO-2024-003','TS007','HVAC system service','Low','Scheduled','2024-06-20');

-- sample notifications
INSERT OR IGNORE INTO notifications (title,message,severity,created_at,read) VALUES
('Certificate Expiring','TS002 certificate expires in 15 days','high',datetime('now','-2 minutes'),0),
('Maintenance Required','TS005 requires IBL inspection','medium',datetime('now','-1 hour'),0),
('Cleaning Completed','TS001 cleaning completed at 08:00','low',datetime('now','-3 hours'),0);

COMMIT;