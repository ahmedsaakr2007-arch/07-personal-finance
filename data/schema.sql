-- Envelope: personal finance with envelope budgeting. 21 tables.
PRAGMA foreign_keys = ON;
DROP TABLE IF EXISTS meta;
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

DROP TABLE IF EXISTS accounts;
CREATE TABLE accounts (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('checking','savings','cash','credit','loan','investment','asset')),
  on_budget INTEGER NOT NULL DEFAULT 1, closed INTEGER NOT NULL DEFAULT 0, opening REAL NOT NULL DEFAULT 0, institution TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '#545BFE', apr REAL NOT NULL DEFAULT 0, min_payment REAL NOT NULL DEFAULT 0, last_reconciled TEXT, sort INTEGER NOT NULL DEFAULT 0
);

DROP TABLE IF EXISTS payees;
CREATE TABLE payees (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, default_category_id INTEGER, transfer_account_id INTEGER);

DROP TABLE IF EXISTS category_groups;
CREATE TABLE category_groups (id INTEGER PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '#545BFE', sort INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0);

DROP TABLE IF EXISTS categories;
CREATE TABLE categories (
  id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL REFERENCES category_groups(id), name TEXT NOT NULL, emoji TEXT NOT NULL DEFAULT '',
  carry_over INTEGER NOT NULL DEFAULT 1,
  target_kind TEXT NOT NULL DEFAULT 'none' CHECK (target_kind IN ('none','monthly','weekly','by_date','spending')),
  target_amount REAL NOT NULL DEFAULT 0, target_date TEXT, note TEXT NOT NULL DEFAULT '', hidden INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, UNIQUE (group_id, name)
);

DROP TABLE IF EXISTS budget_months;
CREATE TABLE budget_months (month TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES categories(id), assigned REAL NOT NULL DEFAULT 0, PRIMARY KEY (month, category_id));

DROP TABLE IF EXISTS recurring;
CREATE TABLE recurring (
  id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), payee_id INTEGER REFERENCES payees(id), category_id INTEGER REFERENCES categories(id),
  amount REAL NOT NULL, frequency TEXT NOT NULL CHECK (frequency IN ('weekly','biweekly','monthly','yearly')), next_date TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '',
  auto INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, transfer_account_id INTEGER
);

DROP TABLE IF EXISTS transactions;
CREATE TABLE transactions (
  id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), day TEXT NOT NULL, payee_id INTEGER REFERENCES payees(id),
  category_id INTEGER REFERENCES categories(id), memo TEXT NOT NULL DEFAULT '', amount REAL NOT NULL,   -- negative = outflow
  cleared TEXT NOT NULL DEFAULT 'uncleared' CHECK (cleared IN ('uncleared','cleared','reconciled')), approved INTEGER NOT NULL DEFAULT 1,
  flag TEXT NOT NULL DEFAULT '', transfer_id INTEGER, recurring_id INTEGER REFERENCES recurring(id), split INTEGER NOT NULL DEFAULT 0, imported_ref TEXT
);
CREATE INDEX ix_tx_account ON transactions(account_id, day);
CREATE INDEX ix_tx_category ON transactions(category_id, day);

DROP TABLE IF EXISTS split_lines;
CREATE TABLE split_lines (id INTEGER PRIMARY KEY, transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE, category_id INTEGER REFERENCES categories(id), amount REAL NOT NULL, memo TEXT NOT NULL DEFAULT '');

DROP TABLE IF EXISTS rules;
CREATE TABLE rules (id INTEGER PRIMARY KEY, contains TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES categories(id), flag TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, hits INTEGER NOT NULL DEFAULT 0);

DROP TABLE IF EXISTS income_sources;
CREATE TABLE income_sources (id INTEGER PRIMARY KEY, name TEXT NOT NULL, amount REAL NOT NULL, frequency TEXT NOT NULL, account_id INTEGER NOT NULL REFERENCES accounts(id));

DROP TABLE IF EXISTS loans;
CREATE TABLE loans (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), rate REAL NOT NULL, term_months INTEGER NOT NULL, payment REAL NOT NULL, start_day TEXT NOT NULL, original REAL NOT NULL, extra REAL NOT NULL DEFAULT 0);

DROP TABLE IF EXISTS holdings;
CREATE TABLE holdings (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), symbol TEXT NOT NULL, name TEXT NOT NULL, units REAL NOT NULL, cost REAL NOT NULL, price REAL NOT NULL, class TEXT NOT NULL DEFAULT 'Stocks');

DROP TABLE IF EXISTS price_history;
CREATE TABLE price_history (symbol TEXT NOT NULL, day TEXT NOT NULL, price REAL NOT NULL, PRIMARY KEY (symbol, day));

DROP TABLE IF EXISTS net_worth_snapshots;
CREATE TABLE net_worth_snapshots (day TEXT PRIMARY KEY, assets REAL NOT NULL, debts REAL NOT NULL);

DROP TABLE IF EXISTS reconciliations;
CREATE TABLE reconciliations (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), day TEXT NOT NULL, statement_balance REAL NOT NULL, adjustment REAL NOT NULL DEFAULT 0);

DROP TABLE IF EXISTS bills_reminders;
CREATE TABLE bills_reminders (id INTEGER PRIMARY KEY, recurring_id INTEGER NOT NULL REFERENCES recurring(id), due TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0);

DROP TABLE IF EXISTS debt_plans;
CREATE TABLE debt_plans (id INTEGER PRIMARY KEY, method TEXT NOT NULL CHECK (method IN ('snowball','avalanche')), extra REAL NOT NULL DEFAULT 0, created TEXT NOT NULL);

DROP TABLE IF EXISTS notes;
CREATE TABLE notes (id INTEGER PRIMARY KEY, month TEXT NOT NULL, text TEXT NOT NULL, created TEXT NOT NULL);

DROP TABLE IF EXISTS activity_log;
CREATE TABLE activity_log (id INTEGER PRIMARY KEY, at TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');

DROP TABLE IF EXISTS settings;
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
