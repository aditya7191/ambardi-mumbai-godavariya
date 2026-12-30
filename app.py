"""
app.py - AMBARDI MUMBAI GODAVARIYA BHAYU KUTUMB – Digital Management System
Flask + Gunicorn + Neon Postgres (isolated 'ambardi' schema).
"""
import os
import re
import base64
import secrets
from datetime import datetime, timedelta, timezone
from functools import wraps

from flask import (
    Flask, request, jsonify, render_template, session, redirect, Response, abort
)
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import generate_password_hash, check_password_hash

from db import get_conn, init_db, gen_id, log_audit, next_receipt_no, now_ist_str, today_ist_str, IST
from pdf_gen import build_receipt_pdf, build_report_pdf

APP_NAME_EN = "AMBARDI MUMBAI GODAVARIYA BHAYU KUTUMB"
APP_NAME_GU = "અંબારડી મુંબઈ ગોદાવરિયા ભાયુ કુટુંબ"
SUBTITLE_EN = "Digital Management System"
SUBTITLE_GU = "ડિજિટલ મેનેજમેન્ટ સિસ્ટમ"

ALLOWED_PAYMENT_MODES = {"UPI", "Bank Transfer", "Cash", "Cheque"}
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_BILL_TYPES = {"image/jpeg", "image/png", "image/webp", "application/pdf"}
MAX_UPLOAD_BYTES = 4 * 1024 * 1024  # 4 MB
MAX_LOGIN_ATTEMPTS = 5
LOCKOUT_MINUTES = 15

EXPENSE_CATEGORIES = [
    "Mandvo Decoration",
    "Prasad & Bhojan",
    "Sound & Lighting",
    "Puja & Vidhi",
    "Tent & Seating",
    "Transport",
    "Printing & Invitations",
    "Misc Expense",
    "Contribution",
    "Donation / Other Income",
]

app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1, x_host=1)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY") or secrets.token_hex(32)
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024 * 1024
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.environ.get("COOKIE_SECURE", "1") == "1"
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(hours=6)

_db_initialized = False


def ensure_db():
    global _db_initialized
    if not _db_initialized:
        init_db()
        _db_initialized = True


@app.before_request
def before_any_request():
    ensure_db()
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_hex(32)


@app.after_request
def add_security_headers(resp):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "SAMEORIGIN"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return resp


# -------------------- Validation Helpers --------------------

def val_str(value, field, min_len=0, max_len=200, required=False):
    s = "" if value is None else str(value).strip()
    if required and not s:
        raise ValueError(f"{field} is required.")
    if s and len(s) < min_len:
        raise ValueError(f"{field} must be at least {min_len} characters.")
    if len(s) > max_len:
        raise ValueError(f"{field} cannot exceed {max_len} characters.")
    return s


def val_mobile(value, required=True):
    raw = "" if value is None else str(value).strip()
    if not raw and not required:
        return ""
    digits = re.sub(r"[^0-9]", "", raw)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if not re.match(r"^[6-9][0-9]{9}$", digits):
        raise ValueError("Please enter a valid 10-digit Indian mobile number.")
    return digits


def val_amount(value, field, allow_zero=False):
    try:
        num = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"{field} must be a valid number.")
    if allow_zero:
        if num < 0:
            raise ValueError(f"{field} cannot be negative.")
    else:
        if num <= 0:
            raise ValueError(f"{field} must be greater than 0.")
    if num > 100000000:
        raise ValueError(f"{field} exceeds maximum allowed limit.")
    return round(num, 2)


def val_date(value, field):
    s = str(value or "").strip()
    if not re.match(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$", s):
        raise ValueError(f"{field} must be in YYYY-MM-DD format.")
    try:
        datetime.strptime(s, "%Y-%m-%d")
    except ValueError:
        raise ValueError(f"{field} is not a valid calendar date.")
    return s


def save_uploaded_file(cur, file_obj, allowed_types, is_public, uploaded_by):
    if not file_obj or not isinstance(file_obj, dict) or not file_obj.get("base64"):
        return ""
    mime = str(file_obj.get("mimeType") or "").lower().strip()
    if mime not in allowed_types:
        raise ValueError("Unsupported file type.")
    try:
        raw = base64.b64decode(file_obj["base64"], validate=True)
    except Exception:
        raise ValueError("Invalid file encoding.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise ValueError("File is too large. Maximum allowed size is 4 MB.")
    fid = gen_id("FIL")
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", str(file_obj.get("name") or "upload"))[:60]
    cur.execute(
        "INSERT INTO files (id, filename, mime_type, data, is_public, uploaded_by) VALUES (%s, %s, %s, %s, %s, %s)",
        (fid, safe_name, mime, raw, bool(is_public), uploaded_by),
    )
    return fid


def check_csrf():
    sent = request.headers.get("X-CSRF-Token") or ""
    expected = session.get("csrf_token") or ""
    if not expected or not secrets.compare_digest(sent, expected):
        abort(403, description="Invalid or missing CSRF token. Please refresh the page.")


def require_admin(role=None):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = session.get("admin_user")
            if not user:
                return jsonify({"error": "AUTH_REQUIRED: Please sign in to the Admin Panel."}), 401
            if request.method in ("POST", "PUT", "PATCH", "DELETE"):
                check_csrf()
            if role and user.get("role") != role:
                return jsonify({"error": f"FORBIDDEN: This action requires {role} role."}), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator


@app.errorhandler(ValueError)
def handle_value_error(err):
    return jsonify({"error": str(err)}), 400


@app.errorhandler(403)
def handle_403(err):
    return jsonify({"error": err.description or "Forbidden"}), 403


# -------------------- Page Routes --------------------

@app.route("/health")
def health():
    return jsonify({"ok": True, "time": now_ist_str()})


@app.route("/")
def index():
    page = request.args.get("page", "public").lower()
    initial_route = "admin" if page == "admin" else "public"
    return render_template("index.html", initial_route=initial_route, app_name_en=APP_NAME_EN, app_name_gu=APP_NAME_GU)


@app.route("/admin")
def admin_route():
    return render_template("index.html", initial_route="admin", app_name_en=APP_NAME_EN, app_name_gu=APP_NAME_GU)


@app.route("/setup")
def setup_page():
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM admins")
            if cur.fetchone()["cnt"] > 0:
                return redirect("/admin")
    return render_template("setup.html", app_name_en=APP_NAME_EN, app_name_gu=APP_NAME_GU, csrf_token=session["csrf_token"])


@app.route("/api/setup", methods=["POST"])
def api_setup():
    check_csrf()
    data = request.get_json(silent=True) or {}
    username = val_str(data.get("username"), "Username", 3, 30, True).lower()
    if not re.match(r"^[a-z0-9._-]+$", username):
        raise ValueError("Username may only contain lowercase letters, numbers, dots, underscores, or hyphens.")
    full_name = val_str(data.get("fullName"), "Full Name", 2, 80, True)
    password = str(data.get("password") or "")
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters.")

    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM admins")
            if cur.fetchone()["cnt"] > 0:
                return jsonify({"error": "Setup is permanently disabled because an admin already exists."}), 403
            aid = gen_id("ADM")
            pw_hash = generate_password_hash(password, method="scrypt")
            cur.execute(
                "INSERT INTO admins (id, username, full_name, role, password_hash, active) VALUES (%s, %s, %s, 'superadmin', %s, TRUE)",
                (aid, username, full_name, pw_hash),
            )
            log_audit(cur, username, "SETUP_SUPERADMIN", "admins", aid, None, {"username": username, "role": "superadmin"})
    return jsonify({"ok": True, "username": username})


# -------------------- Public API (Aggregates and Limited Read-Only Directory) --------------------

@app.route("/api/public/bootstrap")
def api_public_bootstrap():
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT key, value_en, value_gu FROM event_info")
            event_info = {r["key"]: {"en": r["value_en"], "gu": r["value_gu"]} for r in cur.fetchall()}

            cur.execute("SELECT COALESCE(SUM(income),0) AS inc, COALESCE(SUM(expense),0) AS exp FROM ledger")
            led = cur.fetchone()
            total_income = float(led["inc"])
            total_expense = float(led["exp"])

            cur.execute("SELECT COUNT(*) AS cnt FROM members WHERE LOWER(status) <> 'inactive'")
            total_members = int(cur.fetchone()["cnt"])

            cur.execute("SELECT COUNT(*) AS cnt, COALESCE(SUM(amount),0) AS total FROM contributions WHERE status = 'Verified'")
            vc = cur.fetchone()

            cur.execute("SELECT COUNT(*) AS cnt FROM admins")
            needs_setup = cur.fetchone()["cnt"] == 0

            cur.execute("""
                SELECT id, title_en, title_gu, body_en, body_gu, priority, publish_date
                FROM announcements WHERE active = TRUE
                ORDER BY publish_date DESC, created_at DESC
            """)
            announcements = [{
                "id": r["id"],
                "titleEn": r["title_en"],
                "titleGu": r["title_gu"],
                "bodyEn": r["body_en"],
                "bodyGu": r["body_gu"],
                "priority": r["priority"],
                "publishDate": str(r["publish_date"]),
            } for r in cur.fetchall()]

            cur.execute("""
                SELECT id, title_en, title_gu, caption_en, caption_gu, file_id
                FROM gallery WHERE active = TRUE
                ORDER BY created_at DESC
            """)
            gallery = [{
                "id": r["id"],
                "titleEn": r["title_en"],
                "titleGu": r["title_gu"],
                "captionEn": r["caption_en"],
                "captionGu": r["caption_gu"],
                "imageUrl": f"/api/public/gallery-image/{r['file_id']}",
            } for r in cur.fetchall()]

    return jsonify({
        "appName": {"en": APP_NAME_EN, "gu": APP_NAME_GU},
        "subtitle": {"en": SUBTITLE_EN, "gu": SUBTITLE_GU},
        "csrfToken": session["csrf_token"],
        "needsSetup": needs_setup,
        "eventInfo": event_info,
        "aggregates": {
            "totalCollection": round(float(vc["total"]), 2),
            "totalIncome": round(total_income, 2),
            "totalExpense": round(total_expense, 2),
            "availableBalance": round(total_income - total_expense, 2),
            "totalMembers": total_members,
            "verifiedContributions": int(vc["cnt"]),
        },
        "announcements": announcements,
        "gallery": gallery,
        "generatedAt": now_ist_str(),
    })


@app.route("/api/public/bhayu", methods=["GET"])
def api_public_bhayu():
    """Public read-only directory. Never return contact, address, or payment details."""
    months = [f"2026-{m:02d}" for m in range(3, 10)]
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("""SELECT id, name, member_group, area, pledged_amount FROM members
                           ORDER BY CASE WHEN import_key IS NULL THEN 1 ELSE 0 END, created_at, name, id""")
            members = cur.fetchall()
            cur.execute("""SELECT member_id, amount, collection_month, verified_at, created_at
                           FROM contributions WHERE status = 'Verified'""")
            contributions = cur.fetchall()
    by_member = {}
    for c in contributions:
        month = c["collection_month"] or (c["verified_at"] or c["created_at"]).astimezone(IST).strftime("%Y-%m")
        values = by_member.setdefault(c["member_id"], {})
        values[month] = values.get(month, 0.0) + float(c["amount"])
    out = []
    for m in members:
        values = by_member.get(m["id"], {})
        paid = round(sum(values.values()), 2)
        pledge = float(m["pledged_amount"])
        monthly = {month: round(values.get(month, 0.0), 2) for month in months}
        for month, value in values.items():
            if month not in monthly:
                monthly[month] = round(value, 2)
        out.append({
            "id": m["id"],
            "name": m["name"],
            "group": m["member_group"],
            "area": m["area"],
            "pledge": pledge,
            "paid": paid,
            "pending": max(0.0, round(pledge - paid, 2)),
            "months": monthly,
        })
    resp = jsonify(out)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.route("/api/public/gallery-image/<file_id>")
def api_public_gallery_image(file_id):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT mime_type, data FROM files WHERE id = %s AND is_public = TRUE", (file_id,))
            row = cur.fetchone()
            if not row:
                abort(404)
            return Response(bytes(row["data"]), mimetype=row["mime_type"], headers={"Cache-Control": "public, max-age=86400"})


@app.route("/api/public/contribute", methods=["POST"])
def api_public_contribute():
    check_csrf()
    p = request.get_json(silent=True) or {}
    member_name = val_str(p.get("memberName"), "Member Name", 2, 100, True)
    area = val_str(p.get("area"), "Village / Area", 2, 100, True)
    mobile = val_mobile(p.get("mobile"), True)
    amount = val_amount(p.get("amount"), "Contribution Amount", False)
    payment_mode = str(p.get("paymentMode") or "").strip()
    if payment_mode not in ALLOWED_PAYMENT_MODES:
        raise ValueError("Please select a valid payment mode.")
    txn_id = val_str(p.get("transactionId"), "Transaction ID", 0, 80, payment_mode in ("UPI", "Bank Transfer"))
    remarks = val_str(p.get("remarks"), "Remarks", 0, 250, False)

    with get_conn() as conn:
        with conn.cursor() as cur:
            screenshot_fid = save_uploaded_file(cur, p.get("screenshot"), ALLOWED_IMAGE_TYPES, False, "public")
            mem = find_member_for_contribution(cur, p, member_name, mobile, allow_explicit=False)
            if mem:
                member_id = mem["id"]
            else:
                member_id = gen_id("MEM")
                cur.execute(
                    "INSERT INTO members (id, name, area, mobile, pledged_amount, status, notes) VALUES (%s, %s, %s, %s, 0, 'Active', 'Auto-registered via public form')",
                    (member_id, member_name, area, mobile),
                )
            cid = gen_id("CNT")
            cur.execute(
                """INSERT INTO contributions
                   (id, member_id, member_name, area, mobile, amount, payment_mode, transaction_id, screenshot_file_id, status, remarks, submitted_by)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'Pending', %s, 'Public Form')""",
                (cid, member_id, member_name, area, mobile, amount, payment_mode, txn_id, screenshot_fid, remarks),
            )
            log_audit(cur, "public", "PUBLIC_SUBMIT_CONTRIBUTION", "contributions", cid, None, {"memberName": member_name, "amount": amount, "paymentMode": payment_mode})
    return jsonify({"ok": True, "referenceId": cid, "status": "Pending", "submittedAt": now_ist_str()})


# -------------------- Auth API --------------------

@app.route("/api/auth/me")
def api_auth_me():
    user = session.get("admin_user")
    return jsonify({"ok": bool(user), "user": user, "csrfToken": session["csrf_token"]})


@app.route("/api/auth/login", methods=["POST"])
def api_auth_login():
    check_csrf()
    data = request.get_json(silent=True) or {}
    username = str(data.get("username") or "").strip().lower()
    password = str(data.get("password") or "")
    if not username or not password:
        raise ValueError("Username and password are required.")

    now = datetime.now(timezone.utc)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT failed_count, locked_until FROM login_attempts WHERE username = %s", (username,))
            att = cur.fetchone()
            if att and att["locked_until"] and att["locked_until"] > now:
                return jsonify({"error": "Too many failed attempts. Account temporarily locked for 15 minutes."}), 429

            cur.execute("SELECT id, username, full_name, role, password_hash, active FROM admins WHERE LOWER(username) = %s", (username,))
            admin = cur.fetchone()
            if not admin or not admin["active"] or not check_password_hash(admin["password_hash"], password):
                fails = (att["failed_count"] if att else 0) + 1
                lock_until = now + timedelta(minutes=LOCKOUT_MINUTES) if fails >= MAX_LOGIN_ATTEMPTS else None
                cur.execute(
                    """INSERT INTO login_attempts (username, failed_count, locked_until)
                       VALUES (%s, %s, %s)
                       ON CONFLICT (username) DO UPDATE SET failed_count = EXCLUDED.failed_count, locked_until = EXCLUDED.locked_until""",
                    (username, fails, lock_until),
                )
                if admin:
                    log_audit(cur, username, "LOGIN_FAILED", "admins", admin["id"], None, {"attempts": fails})
                return jsonify({"error": "Invalid username or password."}), 401

            cur.execute("DELETE FROM login_attempts WHERE username = %s", (username,))
            cur.execute("UPDATE admins SET last_login_at = NOW() WHERE id = %s", (admin["id"],))
            log_audit(cur, admin["username"], "LOGIN_SUCCESS", "admins", admin["id"], None, {"role": admin["role"]})

    session.permanent = True
    session["admin_user"] = {
        "adminId": admin["id"],
        "username": admin["username"],
        "fullName": admin["full_name"],
        "role": admin["role"],
    }
    session["csrf_token"] = secrets.token_hex(32)
    return jsonify({"ok": True, "user": session["admin_user"], "csrfToken": session["csrf_token"]})


@app.route("/api/auth/logout", methods=["POST"])
def api_auth_logout():
    check_csrf()
    user = session.pop("admin_user", None)
    if user:
        with get_conn() as conn:
            with conn.cursor() as cur:
                log_audit(cur, user["username"], "LOGOUT", "admins", user["adminId"])
    return jsonify({"ok": True})


# -------------------- Admin Helpers --------------------

def val_collection_month(value):
    s = str(value or "").strip()
    if s and not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", s):
        raise ValueError("Collection month must be in YYYY-MM format.")
    return s


def find_member_for_contribution(cur, p, member_name, mobile, allow_explicit=False):
    """Several family members may share a mobile number. Prefer an exact name match."""
    norm = lambda x: " ".join(str(x or "").split()).casefold()
    if allow_explicit and p.get("memberId"):
        cur.execute("SELECT id FROM members WHERE id = %s", (str(p["memberId"]),))
        selected = cur.fetchone()
        if not selected:
            raise ValueError("Selected member not found.")
        return selected
    cur.execute("SELECT id, name FROM members WHERE mobile = %s ORDER BY created_at, id", (mobile,))
    candidates = cur.fetchall()
    exact = [m for m in candidates if norm(m["name"]) == norm(member_name)]
    if exact:
        return exact[0]
    if allow_explicit and p.get("id"):
        cur.execute("SELECT member_id AS id, member_name FROM contributions WHERE id = %s AND mobile = %s", (p["id"], mobile))
        ex = cur.fetchone()
        if ex and norm(ex["member_name"]) == norm(member_name):
            return ex
    if len(candidates) == 1:
        return candidates[0]
    if not candidates:
        cur.execute("SELECT id, name, area FROM members WHERE mobile = '' ORDER BY created_at, id")
        unlinked = [m for m in cur.fetchall() if norm(m["name"]) == norm(member_name)
                    and norm(m["area"]) == norm(p.get("area"))]
        if len(unlinked) == 1:
            return unlinked[0]
    # Ambiguous shared mobile: do not attribute the payment to the wrong person.
    return None

def fmt_contrib(c):
    return {
        "id": c["id"],
        "memberId": c["member_id"],
        "memberName": c["member_name"],
        "area": c["area"],
        "mobile": c["mobile"],
        "amount": float(c["amount"]),
        "paymentMode": c["payment_mode"],
        "transactionId": c["transaction_id"],
        "screenshotFileId": c["screenshot_file_id"],
        "status": c["status"],
        "receiptNo": c["receipt_no"],
        "remarks": c["remarks"],
        "collectionMonth": c.get("collection_month") or "",
        "submittedBy": c["submitted_by"],
        "verifiedBy": c["verified_by"],
        "verifiedAt": c["verified_at"].astimezone(IST).strftime("%Y-%m-%d %H:%M:%S") if c["verified_at"] else "",
        "createdAt": c["created_at"].astimezone(IST).strftime("%Y-%m-%d %H:%M:%S") if c["created_at"] else "",
    }


def sync_contrib_ledger(cur, contrib_row, admin_username):
    cur.execute("SELECT id FROM ledger WHERE ref_type = 'CONTRIBUTION' AND ref_id = %s", (contrib_row["id"],))
    linked = cur.fetchone()
    entry_date = (contrib_row["verified_at"] or contrib_row["created_at"]).astimezone(IST).strftime("%Y-%m-%d")
    rno = f" #{contrib_row['receipt_no']}" if contrib_row["receipt_no"] else ""
    desc = f"Contribution: {contrib_row['member_name']} ({contrib_row['area']}) [{contrib_row['payment_mode']}]{rno}"
    if contrib_row.get("collection_month"):
        cm = datetime.strptime(contrib_row["collection_month"], "%Y-%m")
        desc += f" - Month: {cm.strftime('%B %Y')}"
    if contrib_row.get("import_key"):
        desc += " - Imported from Monthly Collection sheet"
    if linked:
        cur.execute(
            "UPDATE ledger SET entry_date=%s, description=%s, income=%s, expense=0, category='Contribution', updated_at=NOW() WHERE id=%s",
            (entry_date, desc, contrib_row["amount"], linked["id"]),
        )
    else:
        cur.execute(
            """INSERT INTO ledger (id, entry_date, description, income, expense, category, bill_file_id, ref_type, ref_id, added_by)
               VALUES (%s, %s, %s, %s, 0, 'Contribution', %s, 'CONTRIBUTION', %s, %s)""",
            (gen_id("LED"), entry_date, desc, contrib_row["amount"], contrib_row["screenshot_file_id"] or "", contrib_row["id"], admin_username),
        )


def remove_contrib_ledger(cur, contrib_id):
    cur.execute("DELETE FROM ledger WHERE ref_type = 'CONTRIBUTION' AND ref_id = %s", (contrib_id,))


# -------------------- Admin Dashboard & Contributions --------------------

@app.route("/api/admin/dashboard")
@require_admin()
def api_admin_dashboard():
    user = session["admin_user"]
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM contributions ORDER BY created_at DESC")
            contribs = cur.fetchall()
            cur.execute("SELECT * FROM ledger")
            ledger = cur.fetchall()
            cur.execute("SELECT COUNT(*) AS cnt FROM members WHERE LOWER(status) <> 'inactive'")
            total_members = int(cur.fetchone()["cnt"])
            cur.execute("SELECT id, created_at, admin_username, action, entity, record_id FROM audit_log ORDER BY created_at DESC LIMIT 8")
            audits = cur.fetchall()

    total_col = 0.0
    verified_cnt = 0
    pending_cnt = 0
    pending_amt = 0.0
    m_col = {}
    for c in contribs:
        amt = float(c["amount"])
        if c["status"] == "Verified":
            total_col += amt
            verified_cnt += 1
            dt = (c["verified_at"] or c["created_at"]).astimezone(IST).strftime("%Y-%m")
            m_col[dt] = m_col.get(dt, 0.0) + amt
        elif c["status"] == "Pending":
            pending_cnt += 1
            pending_amt += amt

    total_inc = 0.0
    total_exp = 0.0
    m_exp = {}
    exp_cat = {}
    for r in ledger:
        inc = float(r["income"])
        exp = float(r["expense"])
        total_inc += inc
        total_exp += exp
        if exp > 0:
            ym = str(r["entry_date"])[:7]
            m_exp[ym] = m_exp.get(ym, 0.0) + exp
            cat = r["category"] or "Misc Expense"
            exp_cat[cat] = exp_cat.get(cat, 0.0) + exp

    months = sorted(set(m_col.keys()) | set(m_exp.keys()))[-12:]
    return jsonify({
        "user": user,
        "kpis": {
            "totalCollection": round(total_col, 2),
            "totalIncome": round(total_inc, 2),
            "totalExpense": round(total_exp, 2),
            "availableBalance": round(total_inc - total_exp, 2),
            "totalMembers": total_members,
            "totalContributions": len(contribs),
            "verifiedContributions": verified_cnt,
            "pendingCount": pending_cnt,
            "pendingAmount": round(pending_amt, 2),
        },
        "monthlySeries": [{"month": m, "collection": round(m_col.get(m, 0.0), 2), "expense": round(m_exp.get(m, 0.0), 2)} for m in months],
        "expenseByCategory": sorted([{"category": k, "amount": round(v, 2)} for k, v in exp_cat.items()], key=lambda x: -x["amount"]),
        "recentPending": [fmt_contrib(c) for c in contribs if c["status"] == "Pending"][:5],
        "recentAudit": [{
            "id": a["id"],
            "timestamp": a["created_at"].astimezone(IST).strftime("%Y-%m-%d %H:%M:%S"),
            "admin": a["admin_username"],
            "action": a["action"],
            "sheet": a["entity"],
            "recordId": a["record_id"],
        } for a in audits],
    })


@app.route("/api/admin/contributions", methods=["GET", "POST"])
@require_admin()
def api_admin_contributions():
    user = session["admin_user"]
    if request.method == "GET":
        st = request.args.get("status", "ALL")
        mode = request.args.get("mode", "ALL")
        q = request.args.get("search", "").strip().lower()
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM contributions ORDER BY created_at DESC")
                rows = cur.fetchall()
        out = []
        for c in rows:
            if st != "ALL" and c["status"] != st:
                continue
            if mode != "ALL" and c["payment_mode"] != mode:
                continue
            if q:
                hay = f"{c['member_name']} {c['area']} {c['mobile']} {c['transaction_id']} {c['receipt_no']} {c['id']}".lower()
                if q not in hay:
                    continue
            out.append(fmt_contrib(c))
        return jsonify(out)

    p = request.get_json(silent=True) or {}
    member_name = val_str(p.get("memberName"), "Member Name", 2, 100, True)
    area = val_str(p.get("area"), "Village / Area", 2, 100, True)
    mobile = val_mobile(p.get("mobile"), not bool(p.get("memberId")))
    amount = val_amount(p.get("amount"), "Amount", False)
    payment_mode = str(p.get("paymentMode") or "Cash").strip()
    if payment_mode not in ALLOWED_PAYMENT_MODES:
        raise ValueError("Invalid payment mode.")
    txn_id = val_str(p.get("transactionId"), "Transaction ID", 0, 80, False)
    remarks = val_str(p.get("remarks"), "Remarks", 0, 250, False)
    status = p.get("status") if p.get("status") in ("Pending", "Verified", "Rejected") else "Pending"

    with get_conn() as conn:
        with conn.cursor() as cur:
            fid = save_uploaded_file(cur, p.get("screenshot"), ALLOWED_IMAGE_TYPES, False, user["username"])
            p_month = val_collection_month(p.get("collectionMonth")) if "collectionMonth" in p else (None if p.get("id") else "")
            mem = find_member_for_contribution(cur, p, member_name, mobile, allow_explicit=True)
            if mem:
                member_id = mem["id"]
            else:
                member_id = gen_id("MEM")
                cur.execute(
                    "INSERT INTO members (id, name, area, mobile, pledged_amount, status, notes) VALUES (%s, %s, %s, %s, 0, 'Active', 'Created from admin entry')",
                    (member_id, member_name, area, mobile),
                )

            if p.get("id"):
                cur.execute("SELECT * FROM contributions WHERE id = %s", (p["id"],))
                ex = cur.fetchone()
                if not ex:
                    raise ValueError("Contribution not found.")
                new_fid = fid or ex["screenshot_file_id"]
                receipt_no = ex["receipt_no"]
                v_by = ex["verified_by"]
                v_at = ex["verified_at"]
                if status == "Verified":
                    if not receipt_no:
                        receipt_no = next_receipt_no(cur)
                    if not v_by:
                        v_by = user["username"]
                        v_at = datetime.now(timezone.utc)
                cur.execute(
                    """UPDATE contributions SET member_id=%s, member_name=%s, area=%s, mobile=%s, amount=%s,
                       payment_mode=%s, transaction_id=%s, screenshot_file_id=%s, status=%s, receipt_no=%s,
                       remarks=%s, verified_by=%s, verified_at=%s, updated_at=NOW()
                       WHERE id=%s RETURNING *""",
                    (member_id, member_name, area, mobile, amount, payment_mode, txn_id, new_fid, status, receipt_no, remarks, v_by, v_at, p["id"]),
                )
                updated = cur.fetchone()
                if p_month is not None:
                    cur.execute("UPDATE contributions SET collection_month=%s WHERE id=%s RETURNING *", (p_month, updated["id"]))
                    updated = cur.fetchone()
                if status == "Verified":
                    sync_contrib_ledger(cur, updated, user["username"])
                else:
                    remove_contrib_ledger(cur, updated["id"])
                log_audit(cur, user["username"], "UPDATE_CONTRIBUTION", "contributions", updated["id"], {"amount": float(ex["amount"]), "status": ex["status"]}, {"amount": amount, "status": status})
                return jsonify({"ok": True, "contribution": fmt_contrib(updated)})
            else:
                cid = gen_id("CNT")
                receipt_no = next_receipt_no(cur) if status == "Verified" else ""
                v_by = user["username"] if status == "Verified" else ""
                v_at = datetime.now(timezone.utc) if status == "Verified" else None
                cur.execute(
                    """INSERT INTO contributions
                       (id, member_id, member_name, area, mobile, amount, payment_mode, transaction_id, screenshot_file_id,
                        status, receipt_no, remarks, submitted_by, verified_by, verified_at)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *""",
                    (cid, member_id, member_name, area, mobile, amount, payment_mode, txn_id, fid, status, receipt_no, remarks, f"Admin: {user['username']}", v_by, v_at),
                )
                created = cur.fetchone()
                if p_month:
                    cur.execute("UPDATE contributions SET collection_month=%s WHERE id=%s RETURNING *", (p_month, created["id"]))
                    created = cur.fetchone()
                if status == "Verified":
                    sync_contrib_ledger(cur, created, user["username"])
                log_audit(cur, user["username"], "CREATE_CONTRIBUTION", "contributions", cid, None, {"memberName": member_name, "amount": amount, "status": status})
                return jsonify({"ok": True, "contribution": fmt_contrib(created)})


@app.route("/api/admin/contributions/<cid>/status", methods=["POST"])
@require_admin()
def api_admin_contrib_status(cid):
    user = session["admin_user"]
    p = request.get_json(silent=True) or {}
    new_status = p.get("status")
    if new_status not in ("Pending", "Verified", "Rejected"):
        raise ValueError("Invalid status.")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM contributions WHERE id = %s", (cid,))
            ex = cur.fetchone()
            if not ex:
                raise ValueError("Contribution not found.")
            receipt_no = ex["receipt_no"]
            v_by = ex["verified_by"]
            v_at = ex["verified_at"]
            if new_status == "Verified":
                if not receipt_no:
                    receipt_no = next_receipt_no(cur)
                v_by = user["username"]
                v_at = datetime.now(timezone.utc)
            cur.execute(
                "UPDATE contributions SET status=%s, receipt_no=%s, verified_by=%s, verified_at=%s, updated_at=NOW() WHERE id=%s RETURNING *",
                (new_status, receipt_no, v_by, v_at, cid),
            )
            updated = cur.fetchone()
            if new_status == "Verified":
                sync_contrib_ledger(cur, updated, user["username"])
            else:
                remove_contrib_ledger(cur, cid)
            log_audit(cur, user["username"], f"STATUS_{new_status.upper()}", "contributions", cid, {"status": ex["status"]}, {"status": new_status, "receiptNo": receipt_no})
    return jsonify({"ok": True, "contribution": fmt_contrib(updated)})


@app.route("/api/admin/contributions/<cid>/receipt")
@require_admin()
def api_admin_receipt(cid):
    user = session["admin_user"]
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM contributions WHERE id = %s", (cid,))
            ex = cur.fetchone()
            if not ex:
                raise ValueError("Contribution not found.")
            if ex["status"] != "Verified":
                raise ValueError("Receipts can only be generated for Verified contributions.")
            if not ex["receipt_no"]:
                rno = next_receipt_no(cur)
                cur.execute("UPDATE contributions SET receipt_no=%s WHERE id=%s RETURNING *", (rno, cid))
                ex = cur.fetchone()
            dto = fmt_contrib(ex)
            pdf_bytes = build_receipt_pdf(dto, now_ist_str())
            log_audit(cur, user["username"], "GENERATE_RECEIPT", "contributions", cid, None, {"receiptNo": dto["receiptNo"]})
    safe_name = re.sub(r"[^a-zA-Z0-9]", "_", dto["memberName"])[:30]
    fname = f"{dto['receiptNo']}_{safe_name}.pdf"
    return Response(pdf_bytes, mimetype="application/pdf", headers={"Content-Disposition": f'inline; filename="{fname}"'})


# -------------------- Ledger --------------------

@app.route("/api/admin/ledger", methods=["GET", "POST"])
@require_admin()
def api_admin_ledger():
    user = session["admin_user"]
    if request.method == "GET":
        cat = request.args.get("category", "ALL")
        tp = request.args.get("type", "ALL")
        q = request.args.get("search", "").strip().lower()
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM ledger ORDER BY entry_date ASC, created_at ASC")
                rows = cur.fetchall()
        running = 0.0
        tot_inc = 0.0
        tot_exp = 0.0
        enriched = []
        for r in rows:
            inc = float(r["income"])
            exp = float(r["expense"])
            running = round(running + inc - exp, 2)
            tot_inc += inc
            tot_exp += exp
            enriched.append({
                "id": r["id"],
                "date": str(r["entry_date"]),
                "description": r["description"],
                "income": inc,
                "expense": exp,
                "runningBalance": running,
                "category": r["category"],
                "billFileId": r["bill_file_id"],
                "refType": r["ref_type"],
                "refId": r["ref_id"],
                "addedBy": r["added_by"],
            })
        filtered = []
        for r in reversed(enriched):
            if cat != "ALL" and r["category"] != cat:
                continue
            if tp == "INCOME" and r["income"] <= 0:
                continue
            if tp == "EXPENSE" and r["expense"] <= 0:
                continue
            if q and q not in f"{r['description']} {r['category']} {r['addedBy']} {r['id']}".lower():
                continue
            filtered.append(r)
        return jsonify({
            "entries": filtered,
            "totals": {"totalIncome": round(tot_inc, 2), "totalExpense": round(tot_exp, 2), "balance": round(tot_inc - tot_exp, 2)},
            "categories": EXPENSE_CATEGORIES,
        })

    p = request.get_json(silent=True) or {}
    d_str = val_date(p.get("date"), "Date")
    desc = val_str(p.get("description"), "Description", 2, 200, True)
    inc = val_amount(p.get("income") or 0, "Income", True)
    exp = val_amount(p.get("expense") or 0, "Expense", True)
    if inc == 0 and exp == 0:
        raise ValueError("Either Income or Expense must be greater than 0.")
    if inc > 0 and exp > 0:
        raise ValueError("Enter either Income or Expense, not both.")
    category = val_str(p.get("category"), "Category", 2, 60, True)

    with get_conn() as conn:
        with conn.cursor() as cur:
            fid = save_uploaded_file(cur, p.get("bill"), ALLOWED_BILL_TYPES, False, user["username"])
            if p.get("id"):
                cur.execute("SELECT * FROM ledger WHERE id = %s", (p["id"],))
                ex = cur.fetchone()
                if not ex:
                    raise ValueError("Ledger entry not found.")
                if ex["ref_type"] == "CONTRIBUTION":
                    raise ValueError("Edit contribution-linked rows from Contributions.")
                cur.execute(
                    "UPDATE ledger SET entry_date=%s, description=%s, income=%s, expense=%s, category=%s, bill_file_id=%s, updated_at=NOW() WHERE id=%s",
                    (d_str, desc, inc, exp, category, fid or ex["bill_file_id"], p["id"]),
                )
                log_audit(cur, user["username"], "UPDATE_LEDGER", "ledger", p["id"], {"income": float(ex["income"]), "expense": float(ex["expense"])}, {"income": inc, "expense": exp})
                return jsonify({"ok": True, "id": p["id"]})
            else:
                eid = gen_id("LED")
                cur.execute(
                    "INSERT INTO ledger (id, entry_date, description, income, expense, category, bill_file_id, ref_type, added_by) VALUES (%s,%s,%s,%s,%s,%s,%s,'MANUAL',%s)",
                    (eid, d_str, desc, inc, exp, category, fid, user["username"]),
                )
                log_audit(cur, user["username"], "CREATE_LEDGER", "ledger", eid, None, {"description": desc, "income": inc, "expense": exp})
                return jsonify({"ok": True, "id": eid})


@app.route("/api/admin/ledger/<eid>", methods=["DELETE"])
@require_admin()
def api_admin_ledger_delete(eid):
    user = session["admin_user"]
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM ledger WHERE id = %s", (eid,))
            ex = cur.fetchone()
            if not ex:
                raise ValueError("Ledger entry not found.")
            if ex["ref_type"] == "CONTRIBUTION":
                raise ValueError("Cannot delete a contribution-linked ledger row directly.")
            cur.execute("DELETE FROM ledger WHERE id = %s", (eid,))
            log_audit(cur, user["username"], "DELETE_LEDGER", "ledger", eid, {"description": ex["description"]}, None)
    return jsonify({"ok": True})


def member_group_area_matches(m):
    group = request.args.get("group", "").strip()
    area = request.args.get("area", "").strip().casefold()
    mg = m["member_group"] or ""
    if group == "none":
        if mg:
            return False
    elif group and mg != group:
        return False
    if area and (m["area"] or "").strip().casefold() != area:
        return False
    return True


# -------------------- Members --------------------

@app.route("/api/admin/members", methods=["GET", "POST"])
@require_admin()
def api_admin_members():
    user = session["admin_user"]
    if request.method == "GET":
        q = request.args.get("search", "").strip().lower()
        pending_only = request.args.get("pendingOnly") == "true"
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT m.*,
                           COALESCE(SUM(CASE WHEN c.status='Verified' THEN c.amount ELSE 0 END), 0) AS paid,
                           COUNT(CASE WHEN c.status='Verified' THEN 1 END) AS pay_cnt
                    FROM members m
                    LEFT JOIN contributions c ON c.member_id = m.id
                    GROUP BY m.id
                    ORDER BY m.name ASC
                """)
                rows = cur.fetchall()
        out = []
        for m in rows:
            pledged = float(m["pledged_amount"])
            paid = round(float(m["paid"]), 2)
            pending = max(0.0, round(pledged - paid, 2))
            if pending_only and pending <= 0:
                continue
            if not member_group_area_matches(m):
                continue
            if q and q not in f"{m['name']} {m['area']} {m['mobile']} {m['id']}".lower():
                continue
            out.append({
                "id": m["id"],
                "name": m["name"],
                "area": m["area"],
                "mobile": m["mobile"],
                "pledgedAmount": pledged,
                "totalContribution": paid,
                "pendingContribution": pending,
                "paymentCount": int(m["pay_cnt"]),
                "status": m["status"],
                "notes": m["notes"],
                "address": m["address"],
                "group": m["member_group"],
            })
        return jsonify(out)

    p = request.get_json(silent=True) or {}
    name = val_str(p.get("name"), "Member Name", 2, 100, True)
    area = val_str(p.get("area"), "Area / Village", 2, 100, True)
    mobile = val_mobile(p.get("mobile"), False)
    pledged = val_amount(p.get("pledgedAmount") or 0, "Pledged Amount", True)
    notes = val_str(p.get("notes"), "Notes", 0, 250, False)
    group = str(p.get("group") or "").strip() if "group" in p else None
    if group is not None and group not in ("", "Mumbai", "Ambardi gaam"):
        raise ValueError("Invalid member group.")
    address = val_str(p.get("address"), "Address", 0, 500, False) if "address" in p else None

    with get_conn() as conn:
        with conn.cursor() as cur:
            if p.get("id"):
                cur.execute("SELECT id FROM members WHERE id = %s", (p["id"],))
                if not cur.fetchone():
                    raise ValueError("Member not found.")
                if address is not None:
                    cur.execute("UPDATE members SET address=%s WHERE id=%s", (address, p["id"]))
                if group is not None:
                    cur.execute("UPDATE members SET member_group=%s WHERE id=%s", (group, p["id"]))
                cur.execute("UPDATE members SET name=%s, area=%s, mobile=%s, pledged_amount=%s, notes=%s, updated_at=NOW() WHERE id=%s",
                            (name, area, mobile, pledged, notes, p["id"]))
                log_audit(cur, user["username"], "UPDATE_MEMBER", "members", p["id"], None, {"name": name, "pledged": pledged})
                return jsonify({"ok": True, "id": p["id"]})
            else:
                mid = gen_id("MEM")
                cur.execute("INSERT INTO members (id, name, area, mobile, pledged_amount, status, notes, address, member_group) VALUES (%s,%s,%s,%s,%s,'Active',%s,%s,%s)",
                            (mid, name, area, mobile, pledged, notes, address or "", group or ""))
                log_audit(cur, user["username"], "CREATE_MEMBER", "members", mid, None, {"name": name, "area": area})
                return jsonify({"ok": True, "id": mid})


@app.route("/api/admin/members/<mid>/history")
@require_admin()
def api_admin_member_history(mid):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM members WHERE id = %s", (mid,))
            m = cur.fetchone()
            if not m:
                raise ValueError("Member not found.")
            cur.execute("SELECT * FROM contributions WHERE member_id = %s ORDER BY created_at DESC", (mid,))
            payments = [fmt_contrib(c) for c in cur.fetchall()]
    paid = round(sum(p["amount"] for p in payments if p["status"] == "Verified"), 2)
    pledged = float(m["pledged_amount"])
    return jsonify({
        "member": {
            "id": m["id"], "name": m["name"], "area": m["area"], "mobile": m["mobile"],
            "address": m["address"],
            "group": m["member_group"],
            "pledgedAmount": pledged, "totalContribution": paid,
            "pendingContribution": max(0.0, round(pledged - paid, 2)), "notes": m["notes"],
        },
        "payments": payments,
    })


@app.route("/api/admin/members/filter-options")
@require_admin()
def api_admin_member_filter_options():
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, name, area, mobile FROM members ORDER BY name")
            members = cur.fetchall()
    areas = {}
    for m in members:
        a = (m["area"] or "").strip()
        if a:
            areas.setdefault(a.casefold(), a)
    return jsonify({"areas": sorted(areas.values(), key=str.casefold), "members": members})


@app.route("/api/admin/members/monthly-grid")
@require_admin()
def api_admin_members_monthly_grid():
    months = [f"2026-{m:02d}" for m in range(3, 10)]
    q = request.args.get("search", "").strip().lower()[:100]
    pending_only = request.args.get("pendingOnly") == "true"
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("""SELECT id, name, area, mobile, pledged_amount, member_group FROM members
                           ORDER BY CASE WHEN import_key IS NULL THEN 1 ELSE 0 END, created_at, name""")
            members = cur.fetchall()
            cur.execute("SELECT member_id, amount, collection_month, verified_at, created_at FROM contributions WHERE status = 'Verified'")
            contributions = cur.fetchall()
    by_member = {}
    for c in contributions:
        month = c["collection_month"] or (c["verified_at"] or c["created_at"]).astimezone(IST).strftime("%Y-%m")
        cells = by_member.setdefault(c["member_id"], {})
        cells[month] = cells.get(month, 0.0) + float(c["amount"])
    rows = []
    totals = {"months": {m: 0.0 for m in months}, "other": 0.0, "pledged": 0.0, "paid": 0.0, "pending": 0.0}
    for m in members:
        values = by_member.get(m["id"], {})
        paid = round(sum(values.values()), 2)
        pledged = float(m["pledged_amount"])
        pending = max(0.0, round(pledged - paid, 2))
        if pending_only and pending <= 0:
            continue
        if not member_group_area_matches(m):
            continue
        if q and q not in f"{m['name']} {m['area']} {m['mobile']}".lower():
            continue
        cells = {month: round(values.get(month, 0.0), 2) for month in months}
        other = round(sum(v for k, v in values.items() if k not in months), 2)
        rows.append({"id": m["id"], "name": m["name"], "area": m["area"], "months": cells,
                     "other": other, "pledged": pledged, "paid": paid, "pending": pending})
        for month in months:
            totals["months"][month] += cells[month]
        for k, v in (("other", other), ("pledged", pledged), ("paid", paid), ("pending", pending)):
            totals[k] += v
    return jsonify({"months": months, "rows": rows, "totals": totals})


# -------------------- Private Files Proxy --------------------

@app.route("/api/admin/files/<fid>")
@require_admin()
def api_admin_private_file(fid):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT filename, mime_type, data FROM files WHERE id = %s", (fid,))
            row = cur.fetchone()
            if not row:
                abort(404)
    return Response(bytes(row["data"]), mimetype=row["mime_type"], headers={"Cache-Control": "private, no-store"})


# -------------------- Reports (JSON + PDF) --------------------

def compute_report(cur, rtype, date_param, month_param):
    if rtype == "daily":
        d = val_date(date_param or today_ist_str(), "Report Date")
        cur.execute("SELECT * FROM ledger WHERE entry_date = %s ORDER BY created_at ASC", (d,))
        rows = cur.fetchall()
        inc = sum(float(r["income"]) for r in rows)
        exp = sum(float(r["expense"]) for r in rows)
        return {
            "reportType": "daily",
            "title": f"Daily Report – {d}",
            "generatedAt": now_ist_str(),
            "summary": {"totalIncome": round(inc, 2), "totalExpense": round(exp, 2), "netBalance": round(inc - exp, 2), "entriesCount": len(rows)},
            "rows": [{"date": str(r["entry_date"]), "id": r["id"], "description": r["description"], "category": r["category"], "income": float(r["income"]), "expense": float(r["expense"]), "addedBy": r["added_by"]} for r in rows],
        }

    if rtype == "monthly":
        m = (month_param or today_ist_str()[:7]).strip()
        if not re.match(r"^[0-9]{4}-[0-9]{2}$", m):
            raise ValueError("Month must be in YYYY-MM format.")
        cur.execute("SELECT * FROM ledger WHERE TO_CHAR(entry_date, 'YYYY-MM') = %s ORDER BY entry_date ASC, created_at ASC", (m,))
        rows = cur.fetchall()
        inc = sum(float(r["income"]) for r in rows)
        exp = sum(float(r["expense"]) for r in rows)
        return {
            "reportType": "monthly",
            "title": f"Monthly Report – {m}",
            "generatedAt": now_ist_str(),
            "summary": {"totalIncome": round(inc, 2), "totalExpense": round(exp, 2), "netBalance": round(inc - exp, 2), "entriesCount": len(rows)},
            "rows": [{"date": str(r["entry_date"]), "id": r["id"], "description": r["description"], "category": r["category"], "income": float(r["income"]), "expense": float(r["expense"]), "addedBy": r["added_by"]} for r in rows],
        }

    if rtype == "pending":
        cur.execute("""
            SELECT m.id, m.name, m.area, m.mobile, m.pledged_amount,
                   COALESCE(SUM(CASE WHEN c.status='Verified' THEN c.amount ELSE 0 END), 0) AS paid
            FROM members m
            LEFT JOIN contributions c ON c.member_id = m.id
            GROUP BY m.id
        """)
        p_rows = []
        tot_p = tot_paid = tot_pend = 0.0
        for m in cur.fetchall():
            pl = float(m["pledged_amount"])
            pd = round(float(m["paid"]), 2)
            pn = max(0.0, round(pl - pd, 2))
            if pn > 0:
                tot_p += pl
                tot_paid += pd
                tot_pend += pn
                p_rows.append({"memberId": m["id"], "name": m["name"], "area": m["area"], "mobile": m["mobile"], "pledged": pl, "paid": pd, "pending": pn})
        p_rows.sort(key=lambda x: -x["pending"])
        return {
            "reportType": "pending",
            "title": "Pending Contributions Report",
            "generatedAt": now_ist_str(),
            "summary": {"pendingMembersCount": len(p_rows), "totalPledged": round(tot_p, 2), "totalPaid": round(tot_paid, 2), "totalPending": round(tot_pend, 2)},
            "rows": p_rows,
        }

    # Summary
    cur.execute("SELECT * FROM ledger")
    rows = cur.fetchall()
    tot_inc = tot_exp = 0.0
    cat_map = {}
    mon_map = {}
    for r in rows:
        i = float(r["income"])
        e = float(r["expense"])
        tot_inc += i
        tot_exp += e
        c = r["category"] or "Other"
        cat_map.setdefault(c, {"category": c, "income": 0.0, "expense": 0.0})
        cat_map[c]["income"] += i
        cat_map[c]["expense"] += e
        ym = str(r["entry_date"])[:7]
        mon_map.setdefault(ym, {"month": ym, "income": 0.0, "expense": 0.0})
        mon_map[ym]["income"] += i
        mon_map[ym]["expense"] += e
    return {
        "reportType": "summary",
        "title": "Total Income & Expense Summary Report",
        "generatedAt": now_ist_str(),
        "summary": {"totalIncome": round(tot_inc, 2), "totalExpense": round(tot_exp, 2), "netBalance": round(tot_inc - tot_exp, 2), "totalEntries": len(rows)},
        "rows": [{"category": v["category"], "income": round(v["income"], 2), "expense": round(v["expense"], 2), "net": round(v["income"] - v["expense"], 2)} for v in cat_map.values()],
        "monthly": [{"month": k, "income": round(mon_map[k]["income"], 2), "expense": round(mon_map[k]["expense"], 2), "net": round(mon_map[k]["income"] - mon_map[k]["expense"], 2)} for k in sorted(mon_map.keys())],
    }


@app.route("/api/admin/reports")
@require_admin()
def api_admin_reports():
    rtype = request.args.get("type", "summary").lower()
    with get_conn() as conn:
        with conn.cursor() as cur:
            return jsonify(compute_report(cur, rtype, request.args.get("date"), request.args.get("month")))


@app.route("/api/admin/reports/pdf")
@require_admin()
def api_admin_reports_pdf():
    user = session["admin_user"]
    rtype = request.args.get("type", "summary").lower()
    with get_conn() as conn:
        with conn.cursor() as cur:
            data = compute_report(cur, rtype, request.args.get("date"), request.args.get("month"))
            log_audit(cur, user["username"], "EXPORT_REPORT_PDF", "reports", rtype)
    pdf_bytes = build_report_pdf(data, user["username"])
    fname = f"AMGBK_Report_{rtype}_{today_ist_str()}.pdf"
    return Response(pdf_bytes, mimetype="application/pdf", headers={"Content-Disposition": f'attachment; filename="{fname}"'})


# -------------------- Settings: Event Info, Announcements, Gallery, Admins, Audit --------------------

@app.route("/api/admin/event-info", methods=["POST"])
@require_admin()
def api_admin_event_info():
    user = session["admin_user"]
    updates = request.get_json(silent=True) or {}
    with get_conn() as conn:
        with conn.cursor() as cur:
            for k, v in updates.items():
                if not isinstance(v, dict):
                    continue
                en = val_str(v.get("en"), f"{k} (EN)", 0, 1000, False)
                gu = val_str(v.get("gu"), f"{k} (GU)", 0, 1000, False)
                cur.execute(
                    """INSERT INTO event_info (key, value_en, value_gu, updated_by)
                       VALUES (%s, %s, %s, %s)
                       ON CONFLICT (key) DO UPDATE SET value_en=EXCLUDED.value_en, value_gu=EXCLUDED.value_gu, updated_at=NOW(), updated_by=EXCLUDED.updated_by""",
                    (k[:50], en, gu, user["username"]),
                )
            log_audit(cur, user["username"], "UPDATE_EVENT_INFO", "event_info", "ALL")
    return jsonify({"ok": True})


@app.route("/api/admin/announcements", methods=["GET", "POST"])
@require_admin()
def api_admin_announcements():
    user = session["admin_user"]
    if request.method == "GET":
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM announcements ORDER BY created_at DESC")
                rows = cur.fetchall()
        return jsonify([{
            "id": r["id"], "titleEn": r["title_en"], "titleGu": r["title_gu"],
            "bodyEn": r["body_en"], "bodyGu": r["body_gu"], "priority": r["priority"],
            "active": r["active"], "publishDate": str(r["publish_date"]),
        } for r in rows])

    p = request.get_json(silent=True) or {}
    t_en = val_str(p.get("titleEn"), "Title (EN)", 2, 120, True)
    t_gu = val_str(p.get("titleGu"), "Title (GU)", 0, 120, False) or t_en
    b_en = val_str(p.get("bodyEn"), "Message (EN)", 2, 1000, True)
    b_gu = val_str(p.get("bodyGu"), "Message (GU)", 0, 1000, False) or b_en
    priority = "High" if p.get("priority") == "High" else "Normal"
    pub_date = val_date(p.get("publishDate") or today_ist_str(), "Publish Date")
    aid = gen_id("ANN")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO announcements (id, title_en, title_gu, body_en, body_gu, priority, active, publish_date, created_by) VALUES (%s,%s,%s,%s,%s,%s,TRUE,%s,%s)",
                (aid, t_en, t_gu, b_en, b_gu, priority, pub_date, user["username"]),
            )
            log_audit(cur, user["username"], "CREATE_ANNOUNCEMENT", "announcements", aid, None, {"titleEn": t_en})
    return jsonify({"ok": True, "id": aid})


@app.route("/api/admin/announcements/<aid>", methods=["DELETE"])
@require_admin()
def api_admin_announcement_del(aid):
    user = session["admin_user"]
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM announcements WHERE id = %s", (aid,))
            log_audit(cur, user["username"], "DELETE_ANNOUNCEMENT", "announcements", aid)
    return jsonify({"ok": True})


@app.route("/api/admin/gallery", methods=["GET", "POST"])
@require_admin()
def api_admin_gallery():
    user = session["admin_user"]
    if request.method == "GET":
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM gallery ORDER BY created_at DESC")
                rows = cur.fetchall()
        return jsonify([{
            "id": r["id"], "titleEn": r["title_en"], "titleGu": r["title_gu"],
            "captionEn": r["caption_en"], "captionGu": r["caption_gu"],
            "imageUrl": f"/api/public/gallery-image/{r['file_id']}",
        } for r in rows])

    p = request.get_json(silent=True) or {}
    t_en = val_str(p.get("titleEn"), "Title (EN)", 2, 100, True)
    t_gu = val_str(p.get("titleGu"), "Title (GU)", 0, 100, False) or t_en
    c_en = val_str(p.get("captionEn"), "Caption (EN)", 0, 250, False)
    c_gu = val_str(p.get("captionGu"), "Caption (GU)", 0, 250, False) or c_en
    if not p.get("image"):
        raise ValueError("Image is required.")
    with get_conn() as conn:
        with conn.cursor() as cur:
            fid = save_uploaded_file(cur, p.get("image"), ALLOWED_IMAGE_TYPES, True, user["username"])
            gid = gen_id("PHO")
            cur.execute(
                "INSERT INTO gallery (id, title_en, title_gu, caption_en, caption_gu, file_id, active, uploaded_by) VALUES (%s,%s,%s,%s,%s,%s,TRUE,%s)",
                (gid, t_en, t_gu, c_en, c_gu, fid, user["username"]),
            )
            log_audit(cur, user["username"], "UPLOAD_GALLERY_PHOTO", "gallery", gid, None, {"titleEn": t_en})
    return jsonify({"ok": True, "id": gid, "imageUrl": f"/api/public/gallery-image/{fid}"})


@app.route("/api/admin/gallery/<gid>", methods=["DELETE"])
@require_admin()
def api_admin_gallery_del(gid):
    user = session["admin_user"]
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT file_id FROM gallery WHERE id = %s", (gid,))
            row = cur.fetchone()
            cur.execute("DELETE FROM gallery WHERE id = %s", (gid,))
            if row:
                cur.execute("DELETE FROM files WHERE id = %s", (row["file_id"],))
            log_audit(cur, user["username"], "DELETE_GALLERY_PHOTO", "gallery", gid)
    return jsonify({"ok": True})


@app.route("/api/admin/admins", methods=["GET", "POST"])
@require_admin(role="superadmin")
def api_admin_users():
    user = session["admin_user"]
    if request.method == "GET":
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id, username, full_name, role, active, created_at, last_login_at FROM admins ORDER BY created_at ASC")
                rows = cur.fetchall()
        return jsonify([{
            "adminId": r["id"], "username": r["username"], "fullName": r["full_name"],
            "role": r["role"], "active": r["active"],
            "lastLoginAt": r["last_login_at"].astimezone(IST).strftime("%Y-%m-%d %H:%M:%S") if r["last_login_at"] else "",
        } for r in rows])

    p = request.get_json(silent=True) or {}
    uname = val_str(p.get("username"), "Username", 3, 30, True).lower()
    if not re.match(r"^[a-z0-9._-]+$", uname):
        raise ValueError("Invalid username characters.")
    fname = val_str(p.get("fullName"), "Full Name", 2, 80, True)
    pw = str(p.get("password") or "")
    if len(pw) < 8:
        raise ValueError("Password must be at least 8 characters.")
    role = "superadmin" if p.get("role") == "superadmin" else "admin"
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM admins WHERE LOWER(username) = %s", (uname,))
            if cur.fetchone():
                raise ValueError("Username already exists.")
            aid = gen_id("ADM")
            cur.execute("INSERT INTO admins (id, username, full_name, role, password_hash, active) VALUES (%s,%s,%s,%s,%s,TRUE)",
                        (aid, uname, fname, role, generate_password_hash(pw, method="scrypt")))
            log_audit(cur, user["username"], "CREATE_ADMIN", "admins", aid, None, {"username": uname, "role": role})
    return jsonify({"ok": True, "adminId": aid})


@app.route("/api/admin/admins/<aid>/toggle", methods=["POST"])
@require_admin(role="superadmin")
def api_admin_toggle(aid):
    user = session["admin_user"]
    p = request.get_json(silent=True) or {}
    active = bool(p.get("active"))
    if aid == user["adminId"] and not active:
        raise ValueError("You cannot disable your own account.")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE admins SET active=%s WHERE id=%s", (active, aid))
            log_audit(cur, user["username"], "TOGGLE_ADMIN", "admins", aid, None, {"active": active})
    return jsonify({"ok": True})


@app.route("/api/admin/change-password", methods=["POST"])
@require_admin()
def api_admin_change_pw():
    user = session["admin_user"]
    p = request.get_json(silent=True) or {}
    curr = str(p.get("currentPassword") or "")
    new_pw = str(p.get("newPassword") or "")
    if len(new_pw) < 8:
        raise ValueError("New password must be at least 8 characters.")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT password_hash FROM admins WHERE id = %s", (user["adminId"],))
            row = cur.fetchone()
            if not row or not check_password_hash(row["password_hash"], curr):
                raise ValueError("Current password is incorrect.")
            cur.execute("UPDATE admins SET password_hash=%s WHERE id=%s", (generate_password_hash(new_pw, method="scrypt"), user["adminId"]))
            log_audit(cur, user["username"], "CHANGE_PASSWORD", "admins", user["adminId"])
    return jsonify({"ok": True})


@app.route("/api/admin/audit-log")
@require_admin()
def api_admin_audit():
    limit = min(max(int(request.args.get("limit", 100)), 10), 500)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM audit_log ORDER BY created_at DESC LIMIT %s", (limit,))
            rows = cur.fetchall()
    return jsonify([{
        "id": r["id"],
        "timestamp": r["created_at"].astimezone(IST).strftime("%Y-%m-%d %H:%M:%S"),
        "admin": r["admin_username"],
        "action": r["action"],
        "sheet": r["entity"],
        "recordId": r["record_id"],
    } for r in rows])


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
