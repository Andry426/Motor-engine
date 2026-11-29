-- Schéma SQLite du moteur de règles métier événementiel
-- Les dates sont stockées en ISO-8601 UTC (suffixe Z).

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL UNIQUE,
    phone       TEXT,
    segment     TEXT NOT NULL DEFAULT 'standard',
    city        TEXT,
    created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    reference   TEXT NOT NULL UNIQUE,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    amount      REAL NOT NULL,
    currency    TEXT NOT NULL DEFAULT 'MGA',
    status      TEXT NOT NULL DEFAULT 'creee',
    priority    TEXT NOT NULL DEFAULT 'normale',
    items_count INTEGER NOT NULL DEFAULT 1,
    channel     TEXT NOT NULL DEFAULT 'web',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
    id           TEXT PRIMARY KEY,
    type         TEXT NOT NULL,
    source       TEXT NOT NULL,
    payload      TEXT NOT NULL,
    order_id     INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    status       TEXT NOT NULL DEFAULT 'pending',
    received_at  TEXT NOT NULL,
    processed_at TEXT,
    duration_ms  REAL,
    error        TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
CREATE INDEX IF NOT EXISTS idx_events_order ON events(order_id);
CREATE INDEX IF NOT EXISTS idx_events_received ON events(received_at DESC);

CREATE TABLE IF NOT EXISTS rules (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    code         TEXT NOT NULL UNIQUE,
    name         TEXT NOT NULL,
    summary      TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    event_type   TEXT NOT NULL,
    condition    TEXT NOT NULL,
    actions      TEXT NOT NULL,
    color        TEXT NOT NULL DEFAULT '#d64545',
    delay_ms     INTEGER NOT NULL DEFAULT 600,
    popup_title  TEXT NOT NULL,
    popup_status TEXT NOT NULL,
    priority     INTEGER NOT NULL DEFAULT 100,
    enabled      INTEGER NOT NULL DEFAULT 1,
    version      INTEGER NOT NULL DEFAULT 1,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS executions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id       TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    rule_id        INTEGER REFERENCES rules(id) ON DELETE SET NULL,
    rule_code      TEXT NOT NULL,
    rule_name      TEXT NOT NULL,
    rule_version   INTEGER NOT NULL DEFAULT 1,
    matched        INTEGER NOT NULL,
    trace          TEXT NOT NULL,
    action_results TEXT NOT NULL DEFAULT '[]',
    action_count   INTEGER NOT NULL DEFAULT 0,
    success_count  INTEGER NOT NULL DEFAULT 0,
    status         TEXT NOT NULL,
    duration_ms    REAL NOT NULL DEFAULT 0,
    error          TEXT,
    created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_exec_event ON executions(event_id);
CREATE INDEX IF NOT EXISTS idx_exec_rule ON executions(rule_id);
CREATE INDEX IF NOT EXISTS idx_exec_created ON executions(created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    execution_id INTEGER NOT NULL REFERENCES executions(id) ON DELETE CASCADE,
    channel      TEXT NOT NULL,
    recipient    TEXT NOT NULL,
    subject      TEXT NOT NULL,
    message      TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'envoyee',
    detail       TEXT,
    created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_exec ON notifications(execution_id);

CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings(key, value) VALUES
    ('watchdog_enabled', '0'),
    ('demo_seeded', '0');
