"""
db.py - Neon Postgres database layer isolated strictly inside schema 'ambardi'.
Never touches, alters, or reads any tables in 'public' or other schemas.
"""
import os
import json
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone, timedelta
import psycopg
from psycopg.rows import dict_row

IST = timezone(timedelta(hours=5, minutes=30))
SCHEMA = "ambardi"


def now_ist_str():
    return datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S")


def today_ist_str():
    return datetime.now(IST).strftime("%Y-%m-%d")


def gen_id(prefix):
    ts = datetime.now(IST).strftime("%Y%m%d%H%M%S")
    return f"{prefix}-{ts}-{uuid.uuid4().hex[:4].upper()}"


def get_database_url():
    url = os.environ.get("DATABASE_URL") or os.environ.get("NEON_DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL environment variable is not set.")
    return url


@contextmanager
def get_conn():
    conn = psycopg.connect(get_database_url(), row_factory=dict_row)
    try:
        with conn.cursor() as cur:
            cur.execute(f"SET search_path TO {SCHEMA}")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    """Creates schema 'ambardi' and all required tables if they do not exist."""
    conn = psycopg.connect(get_database_url(), row_factory=dict_row)
    try:
        with conn.cursor() as cur:
            cur.execute(f"CREATE SCHEMA IF NOT EXISTS {SCHEMA}")
            cur.execute(f"SET search_path TO {SCHEMA}")

            cur.execute("""
                CREATE TABLE IF NOT EXISTS event_info (
                    key TEXT PRIMARY KEY,
                    value_en TEXT NOT NULL DEFAULT '',
                    value_gu TEXT NOT NULL DEFAULT '',
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_by TEXT NOT NULL DEFAULT 'setup'
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS members (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    area TEXT NOT NULL,
                    mobile TEXT NOT NULL UNIQUE,
                    pledged_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'Active',
                    notes TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS files (
                    id TEXT PRIMARY KEY,
                    filename TEXT NOT NULL,
                    mime_type TEXT NOT NULL,
                    data BYTEA NOT NULL,
                    is_public BOOLEAN NOT NULL DEFAULT FALSE,
                    uploaded_by TEXT NOT NULL DEFAULT 'public',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS contributions (
                    id TEXT PRIMARY KEY,
                    member_id TEXT NOT NULL REFERENCES members(id),
                    member_name TEXT NOT NULL,
                    area TEXT NOT NULL,
                    mobile TEXT NOT NULL,
                    amount NUMERIC(12, 2) NOT NULL,
                    payment_mode TEXT NOT NULL,
                    transaction_id TEXT NOT NULL DEFAULT '',
                    screenshot_file_id TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'Pending',
                    receipt_no TEXT NOT NULL DEFAULT '',
                    remarks TEXT NOT NULL DEFAULT '',
                    submitted_by TEXT NOT NULL DEFAULT 'Public Form',
                    verified_by TEXT NOT NULL DEFAULT '',
                    verified_at TIMESTAMPTZ,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS ledger (
                    id TEXT PRIMARY KEY,
                    entry_date DATE NOT NULL,
                    description TEXT NOT NULL,
                    income NUMERIC(12, 2) NOT NULL DEFAULT 0,
                    expense NUMERIC(12, 2) NOT NULL DEFAULT 0,
                    category TEXT NOT NULL,
                    bill_file_id TEXT NOT NULL DEFAULT '',
                    ref_type TEXT NOT NULL DEFAULT 'MANUAL',
                    ref_id TEXT NOT NULL DEFAULT '',
                    added_by TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS announcements (
                    id TEXT PRIMARY KEY,
                    title_en TEXT NOT NULL,
                    title_gu TEXT NOT NULL DEFAULT '',
                    body_en TEXT NOT NULL,
                    body_gu TEXT NOT NULL DEFAULT '',
                    priority TEXT NOT NULL DEFAULT 'Normal',
                    active BOOLEAN NOT NULL DEFAULT TRUE,
                    publish_date DATE NOT NULL DEFAULT CURRENT_DATE,
                    created_by TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS gallery (
                    id TEXT PRIMARY KEY,
                    title_en TEXT NOT NULL,
                    title_gu TEXT NOT NULL DEFAULT '',
                    caption_en TEXT NOT NULL DEFAULT '',
                    caption_gu TEXT NOT NULL DEFAULT '',
                    file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
                    active BOOLEAN NOT NULL DEFAULT TRUE,
                    uploaded_by TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS admins (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL UNIQUE,
                    full_name TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'admin',
                    password_hash TEXT NOT NULL,
                    active BOOLEAN NOT NULL DEFAULT TRUE,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    last_login_at TIMESTAMPTZ
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS audit_log (
                    id TEXT PRIMARY KEY,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    admin_username TEXT NOT NULL,
                    action TEXT NOT NULL,
                    entity TEXT NOT NULL,
                    record_id TEXT NOT NULL DEFAULT '',
                    old_value TEXT NOT NULL DEFAULT '',
                    new_value TEXT NOT NULL DEFAULT ''
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS login_attempts (
                    username TEXT PRIMARY KEY,
                    failed_count INT NOT NULL DEFAULT 0,
                    locked_until TIMESTAMPTZ
                )
            """)

            cur.execute("""
                CREATE TABLE IF NOT EXISTS sequences (
                    name TEXT PRIMARY KEY,
                    val INT NOT NULL DEFAULT 0
                )
            """)

            cur.execute("""
                INSERT INTO sequences (name, val) VALUES ('receipt', 0)
                ON CONFLICT (name) DO NOTHING
            """)

            # Additive migrations; existing records and admin accounts are preserved.
            cur.execute('ALTER TABLE members DROP CONSTRAINT IF EXISTS members_mobile_key')
            cur.execute('CREATE INDEX IF NOT EXISTS members_mobile_idx ON members (mobile)')
            cur.execute("ALTER TABLE members ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT ''")
            cur.execute('ALTER TABLE members ADD COLUMN IF NOT EXISTS import_key TEXT')
            cur.execute('CREATE UNIQUE INDEX IF NOT EXISTS members_import_key_idx ON members (import_key)')
            cur.execute("ALTER TABLE contributions ADD COLUMN IF NOT EXISTS collection_month TEXT NOT NULL DEFAULT ''")
            cur.execute('ALTER TABLE contributions ADD COLUMN IF NOT EXISTS import_key TEXT')
            cur.execute('CREATE UNIQUE INDEX IF NOT EXISTS contributions_import_key_idx ON contributions (import_key)')
            cur.execute("CREATE UNIQUE INDEX IF NOT EXISTS ledger_contribution_ref_idx ON ledger (ref_id) WHERE ref_type = 'CONTRIBUTION'")

            cur.execute("ALTER TABLE members ADD COLUMN IF NOT EXISTS member_group TEXT NOT NULL DEFAULT ''")
            cur.execute('ALTER TABLE members ADD COLUMN IF NOT EXISTS chart_import_key TEXT')
            cur.execute('CREATE UNIQUE INDEX IF NOT EXISTS members_chart_import_key_idx ON members (chart_import_key)')

            # Seed editable sample EventInfo if empty
            cur.execute("SELECT COUNT(*) AS cnt FROM event_info")
            if cur.fetchone()["cnt"] == 0:
                defaults = [
                    ("org_name", "AMBARDI MUMBAI GODAVARIYA BHAYU KUTUMB", "અંબારડી મુંબઈ ગોદાવરિયા ભાયુ કુટુંબ"),
                    ("org_subtitle", "Digital Management System", "ડિજિટલ મેનેજમેન્ટ સિસ્ટમ"),
                    ("event_title", "Mataji's Mandvo 2026 (Sample)", "માતાજીનો માંડવો ૨૦૨૬ (નમૂનો)"),
                    ("event_date", "To be announced (Sample – Edit in Admin Panel)", "તારીખ જાહેર થશે (નમૂનો – એડમિન પેનલમાંથી અપડેટ કરો)"),
                    ("event_venue", "Ambardi Village / Mumbai (Sample – Edit in Admin Panel)", "અંબારડી ગામ / મુંબઈ (નમૂનો – એડમિન પેનલમાંથી અપડેટ કરો)"),
                    ("event_description", "Official digital portal for Ambardi Mumbai Godavariya Bhayu Kutumb to transparently manage Mataji's Mandvo contributions, expenses, announcements, and community updates.", "અંબારડી મુંબઈ ગોદાવરિયા ભાયુ કુટુંબનું અધિકૃત ડિજિટલ પોર્ટલ — માતાજીના માંડવા માટે ફાળો, ખર્ચ, જાહેરાતો અને સમાજના અપડેટ્સનું પારદર્શક સંચાલન."),
                    ("upi_id", "SAMPLE_UPI_ID@upi (Update in Admin)", "SAMPLE_UPI_ID@upi (એડમિનમાંથી અપડેટ કરો)"),
                    ("upi_name", "Ambardi Mumbai Godavariya Bhayu Kutumb", "અંબારડી મુંબઈ ગોદાવરિયા ભાયુ કુટુંબ"),
                    ("bank_details", "Sample Bank Details – Update Bank Account & IFSC in Admin Panel -> Settings", "નમૂનાની બેંક વિગતો – એડમિન પેનલ -> સેટિંગ્સમાંથી અપડેટ કરો"),
                    ("contact_name", "Committee Office (Sample)", "કમિટી ઓફિસ (નમૂનો)"),
                    ("contact_phone", "Update in Admin Panel -> Settings", "એડમિન પેનલ -> સેટિંગ્સમાંથી અપડેટ કરો"),
                ]
                for key, val_en, val_gu in defaults:
                    cur.execute(
                        "INSERT INTO event_info (key, value_en, value_gu, updated_by) VALUES (%s, %s, %s, 'setup') ON CONFLICT (key) DO NOTHING",
                        (key, val_en, val_gu),
                    )
        conn.commit()
    finally:
        conn.close()


def log_audit(cur, admin_username, action, entity, record_id="", old_obj=None, new_obj=None):
    def _clean(o):
        if o is None:
            return ""
        return json.dumps(o, default=str)[:1500]
    cur.execute(
        """INSERT INTO audit_log (id, admin_username, action, entity, record_id, old_value, new_value)
           VALUES (%s, %s, %s, %s, %s, %s, %s)""",
        (gen_id("AUD"), admin_username or "system", action, entity, record_id or "", _clean(old_obj), _clean(new_obj)),
    )


def next_receipt_no(cur):
    cur.execute("UPDATE sequences SET val = val + 1 WHERE name = 'receipt' RETURNING val")
    seq = cur.fetchone()["val"]
    year = datetime.now(IST).strftime("%Y")
    return f"AMGBK-{year}-{seq:04d}"
