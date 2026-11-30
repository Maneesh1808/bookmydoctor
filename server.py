import functools
import hashlib
import json
import os
import random
import re
import secrets
import sqlite3
import sys
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "bookmydoctor.db")
DATASET_PATH = os.path.join(BASE_DIR, "up_hospitals_dataset.json")
DATA_JS_PATH = os.path.join(BASE_DIR, "data.js")

UP_CITIES = [
    "Lucknow",
    "Kanpur",
    "Varanasi",
    "Agra",
    "Prayagraj",
    "Noida",
    "Ghaziabad",
    "Meerut",
    "Gorakhpur",
    "Bareilly",
    "Aligarh",
    "Jhansi",
]

ALLOWED_STATIC_FILES = {
    "/",
    "/index.html",
    "/login.html",
    "/register.html",
    "/styles.css",
    "/data.js",
    "/app.js",
    "/auth.js",
    "/up_hospitals_dataset.json",
}


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return dk.hex(), salt


def verify_password(password: str, stored_hash: str, salt: str) -> bool:
    dk_hex, _ = hash_password(password, salt)
    return secrets.compare_digest(dk_hex, stored_hash)


def load_catalog_data() -> dict:
    with open(DATA_JS_PATH, "r", encoding="utf-8") as f:
        raw = f.read().strip()
    prefix = "window.BMD_DATA ="
    if raw.startswith(prefix):
        raw = raw[len(prefix) :].strip()
    if raw.endswith(";"):
        raw = raw[:-1].strip()
    catalog = json.loads(raw)

    if os.path.isfile(DATASET_PATH):
        with open(DATASET_PATH, "r", encoding="utf-8") as df:
            ds = json.load(df)
            if ds.get("centers"):
                catalog["centers"] = ds["centers"]
            if ds.get("metadata"):
                catalog["metadata"] = ds["metadata"]
    return catalog


def init_db():
    conn = get_db()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                phone TEXT NOT NULL UNIQUE,
                city TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS bookings (
                booking_id TEXT PRIMARY KEY,
                user_id INTEGER,
                guest_id TEXT,
                status TEXT NOT NULL,
                visit_mode TEXT NOT NULL,
                center_name TEXT NOT NULL,
                date TEXT NOT NULL,
                slot TEXT NOT NULL,
                items_json TEXT NOT NULL,
                pricing_json TEXT NOT NULL,
                patient_json TEXT NOT NULL,
                bill_number TEXT,
                payment_method TEXT,
                payment_status TEXT,
                transaction_id TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
            );
            """
        )

        # Safe schema migration for existing DBs
        existing_cols = {
            r["name"] for r in conn.execute("PRAGMA table_info(bookings)").fetchall()
        }
        for col_name, col_def in [
            ("bill_number", "TEXT"),
            ("payment_method", "TEXT"),
            ("payment_status", "TEXT"),
            ("transaction_id", "TEXT"),
        ]:
            if col_name not in existing_cols:
                conn.execute(f"ALTER TABLE bookings ADD COLUMN {col_name} {col_def}")

        # Backfill any seeded rows missing bill_number
        conn.execute(
            """
            UPDATE bookings
            SET bill_number = COALESCE(bill_number, 'BILL-UP-2026-100001'),
                payment_method = COALESCE(payment_method, 'UPI (GPay / PhonePe)'),
                payment_status = COALESCE(payment_status, 'Paid'),
                transaction_id = COALESCE(transaction_id, 'TXN-UP-908142')
            WHERE bill_number IS NULL
            """
        )

        # Seed demo UP user if not already present
        demo = conn.execute(
            "SELECT id FROM users WHERE email = ?", ("demo@bookmydoctor.up.in",)
        ).fetchone()
        if not demo:
            pw_hash, salt = hash_password("Demo@123")
            now = datetime.now(timezone.utc).isoformat()
            cur = conn.execute(
                """
                INSERT INTO users (full_name, email, phone, city, password_hash, salt, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "Aarav Verma (UP Demo)",
                    "demo@bookmydoctor.up.in",
                    "9876543210",
                    "Lucknow",
                    pw_hash,
                    salt,
                    now,
                ),
            )
            demo_user_id = cur.lastrowid

            # Seed one sample UP diagnostic booking for the demo user
            sample_items = [
                {
                    "serviceId": "test-cbc",
                    "title": "Complete Blood Count (CBC) + ESR",
                    "categoryLabel": "Blood Test",
                    "price": 350,
                    "preparation": "No fasting required. Drink normal water before sample collection.",
                },
                {
                    "serviceId": "usg-whole-abdomen",
                    "title": "USG Whole Abdomen & Pelvis (Ultrasound)",
                    "categoryLabel": "USG / Ultrasound",
                    "price": 1100,
                    "preparation": "6 hours fasting + drink 4-5 glasses of water 1 hour prior.",
                },
            ]
            sample_pricing = {"subtotal": 1450, "discount": 0, "homeFee": 0, "total": 1450}
            sample_patient = {
                "name": "Aarav Verma",
                "age": 31,
                "gender": "Male",
                "phone": "9876543210",
                "email": "demo@bookmydoctor.up.in",
                "address": "",
                "notes": "Demo Uttar Pradesh booking",
            }
            conn.execute(
                """
                INSERT INTO bookings (
                    booking_id, user_id, guest_id, status, visit_mode, center_name,
                    date, slot, items_json, pricing_json, patient_json,
                    bill_number, payment_method, payment_status, transaction_id, created_at
                ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "BMD-UP-2026-1001",
                    demo_user_id,
                    "Confirmed",
                    "center",
                    "Medanta Hospital & Diagnostics — Lucknow (Lucknow)",
                    datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                    "09:00 AM - 11:00 AM",
                    json.dumps(sample_items),
                    json.dumps(sample_pricing),
                    json.dumps(sample_patient),
                    "BILL-UP-2026-100001",
                    "UPI (GPay / PhonePe)",
                    "Paid",
                    "TXN-UP-908142",
                    now,
                ),
            )
        conn.commit()
    finally:
        conn.close()


class BookMyDoctorHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def log_message(self, format, *args):
        sys.stderr.write(f"[BookMyDoctor-UP] {self.address_string()} - {format % args}\n")

    def send_json(self, status_code: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None
        if length <= 0 or length > 1_000_000:
            return None
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError:
            return None

    def get_auth_token(self) -> str | None:
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        cookie_hdr = self.headers.get("Cookie", "")
        for part in cookie_hdr.split(";"):
            k, _, v = part.strip().partition("=")
            if k == "bmd_token" and v:
                return v.strip()
        return None

    def get_current_user(self, conn: sqlite3.Connection) -> dict | None:
        token = self.get_auth_token()
        if not token:
            return None
        row = conn.execute(
            """
            SELECT u.id, u.full_name, u.email, u.phone, u.city, u.created_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            """,
            (token,),
        ).fetchone()
        return dict(row) if row else None

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            return self.send_json(
                200,
                {
                    "ok": True,
                    "service": "BookMyDoctor Uttar Pradesh Backend",
                    "region": "Uttar Pradesh",
                    "cities": UP_CITIES,
                    "database": "sqlite3",
                },
            )

        if path == "/api/catalog":
            catalog = load_catalog_data()
            qs = parse_qs(parsed.query)
            city = (qs.get("city", ["All"])[0] or "All").strip()
            category = (qs.get("category", ["all"])[0] or "all").strip()
            query = (qs.get("q", [""])[0] or "").strip().lower()

            services = catalog.get("services", [])
            centers = catalog.get("centers", [])

            if city != "All":
                services = [s for s in services if city in s.get("cities", [])]
                centers = [c for c in centers if c.get("city") == city]
            if category != "all":
                services = [s for s in services if s.get("category") == category]
            if query:
                services = [
                    s
                    for s in services
                    if query in json.dumps(s, ensure_ascii=False).lower()
                ]

            return self.send_json(
                200,
                {
                    "region": "Uttar Pradesh",
                    "cities": UP_CITIES,
                    "centers": centers,
                    "services": services,
                    "dataSource": catalog.get("dataSource", ""),
                },
            )

        if path == "/api/auth/me":
            conn = get_db()
            try:
                user = self.get_current_user(conn)
                if not user:
                    return self.send_json(401, {"error": "Not authenticated"})
                return self.send_json(200, {"user": user})
            finally:
                conn.close()

        if path == "/api/bookings":
            conn = get_db()
            try:
                user = self.get_current_user(conn)
                guest_id = (self.headers.get("X-Guest-Id") or "").strip()
                if user:
                    rows = conn.execute(
                        """
                        SELECT * FROM bookings
                        WHERE user_id = ?
                        ORDER BY created_at DESC
                        """,
                        (user["id"],),
                    ).fetchall()
                elif guest_id:
                    rows = conn.execute(
                        """
                        SELECT * FROM bookings
                        WHERE guest_id = ?
                        ORDER BY created_at DESC
                        """,
                        (guest_id,),
                    ).fetchall()
                else:
                    rows = []

                bookings = [
                    {
                        "bookingId": r["booking_id"],
                        "billNumber": r["bill_number"] or f"BILL-{r['booking_id'].replace('BMD-', '')}",
                        "paymentMethod": r["payment_method"] or "UPI (GPay / PhonePe)",
                        "paymentStatus": r["payment_status"] or "Paid",
                        "transactionId": r["transaction_id"] or f"TXN-UP-{r['booking_id'][-4:]}",
                        "status": r["status"],
                        "visitMode": r["visit_mode"],
                        "centerName": r["center_name"],
                        "date": r["date"],
                        "slot": r["slot"],
                        "items": json.loads(r["items_json"]),
                        "pricing": json.loads(r["pricing_json"]),
                        "patient": json.loads(r["patient_json"]),
                        "createdAt": r["created_at"],
                    }
                    for r in rows
                ]
                return self.send_json(200, {"bookings": bookings})
            finally:
                conn.close()

        # Static file serving (whitelisted)
        if path in ALLOWED_STATIC_FILES:
            if path == "/":
                self.path = "/index.html"
            return super().do_GET()

        return self.send_json(404, {"error": "Not found"})

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/auth/register":
            body = self.read_json_body()
            if not body:
                return self.send_json(400, {"error": "Invalid JSON body"})

            full_name = str(body.get("fullName", "")).strip()
            email = str(body.get("email", "")).strip().lower()
            phone = re.sub(r"\D", "", str(body.get("phone", "")))
            city = str(body.get("city", "")).strip()
            password = str(body.get("password", ""))

            if len(full_name) < 2:
                return self.send_json(400, {"error": "Full name must be at least 2 characters."})
            if not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", email):
                return self.send_json(400, {"error": "Please enter a valid email address."})
            if len(phone) != 10:
                return self.send_json(400, {"error": "Please enter a valid 10-digit mobile number."})
            if city not in UP_CITIES:
                return self.send_json(400, {"error": "Currently BookMyDoctor operates only in Uttar Pradesh cities."})
            if len(password) < 6:
                return self.send_json(400, {"error": "Password must be at least 6 characters."})

            pw_hash, salt = hash_password(password)
            now = datetime.now(timezone.utc).isoformat()
            token = secrets.token_urlsafe(32)

            conn = get_db()
            try:
                existing = conn.execute(
                    "SELECT id FROM users WHERE email = ? OR phone = ?", (email, phone)
                ).fetchone()
                if existing:
                    return self.send_json(
                        409, {"error": "An account with this email or mobile number already exists."}
                    )

                cur = conn.execute(
                    """
                    INSERT INTO users (full_name, email, phone, city, password_hash, salt, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (full_name, email, phone, city, pw_hash, salt, now),
                )
                user_id = cur.lastrowid
                conn.execute(
                    "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
                    (token, user_id, now),
                )
                conn.commit()

                user = {
                    "id": user_id,
                    "full_name": full_name,
                    "email": email,
                    "phone": phone,
                    "city": city,
                    "created_at": now,
                }
                return self.send_json(201, {"token": token, "user": user})
            finally:
                conn.close()

        if path == "/api/auth/login":
            body = self.read_json_body()
            if not body:
                return self.send_json(400, {"error": "Invalid JSON body"})

            identifier = str(body.get("identifier", "")).strip()
            password = str(body.get("password", ""))
            if not identifier or not password:
                return self.send_json(400, {"error": "Email/mobile and password are required."})

            ident_lower = identifier.lower()
            ident_digits = re.sub(r"\D", "", identifier)

            conn = get_db()
            try:
                row = conn.execute(
                    "SELECT * FROM users WHERE email = ? OR phone = ?",
                    (ident_lower, ident_digits or ident_lower),
                ).fetchone()

                if not row or not verify_password(password, row["password_hash"], row["salt"]):
                    return self.send_json(401, {"error": "Invalid email/mobile or password."})

                token = secrets.token_urlsafe(32)
                now = datetime.now(timezone.utc).isoformat()
                conn.execute(
                    "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
                    (token, row["id"], now),
                )
                conn.commit()

                user = {
                    "id": row["id"],
                    "full_name": row["full_name"],
                    "email": row["email"],
                    "phone": row["phone"],
                    "city": row["city"],
                    "created_at": row["created_at"],
                }
                return self.send_json(200, {"token": token, "user": user})
            finally:
                conn.close()

        if path == "/api/auth/logout":
            token = self.get_auth_token()
            if token:
                conn = get_db()
                try:
                    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                    conn.commit()
                finally:
                    conn.close()
            return self.send_json(200, {"ok": True})

        if path == "/api/bookings":
            body = self.read_json_body()
            if not body:
                return self.send_json(400, {"error": "Invalid JSON body"})

            items = body.get("items") or []
            patient = body.get("patient") or {}
            pricing = body.get("pricing") or {}
            visit_mode = str(body.get("visitMode", "center"))
            center_name = str(body.get("centerName", "")).strip()
            date = str(body.get("date", "")).strip()
            slot = str(body.get("slot", "")).strip()
            payment_method = str(body.get("paymentMethod", "UPI (GPay / PhonePe)")).strip()
            guest_id = (self.headers.get("X-Guest-Id") or body.get("guestId") or "").strip()

            if not items or not center_name or not date or not slot or not patient.get("name"):
                return self.send_json(400, {"error": "Incomplete booking details."})

            is_counter = "counter" in payment_method.lower()
            payment_status = "Pay at Counter" if is_counter else "Paid"

            conn = get_db()
            try:
                user = self.get_current_user(conn)
                booking_id = f"BMD-UP-2026-{random.randint(1000, 9999)}"
                while conn.execute(
                    "SELECT 1 FROM bookings WHERE booking_id = ?", (booking_id,)
                ).fetchone():
                    booking_id = f"BMD-UP-2026-{random.randint(1000, 9999)}"

                bill_number = f"BILL-UP-2026-{random.randint(100000, 999999)}"
                transaction_id = (
                    f"CTR-UP-{random.randint(100000, 999999)}"
                    if is_counter
                    else f"TXN-UP-{random.randint(100000, 999999)}"
                )

                now = datetime.now(timezone.utc).isoformat()
                conn.execute(
                    """
                    INSERT INTO bookings (
                        booking_id, user_id, guest_id, status, visit_mode, center_name,
                        date, slot, items_json, pricing_json, patient_json,
                        bill_number, payment_method, payment_status, transaction_id, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        booking_id,
                        user["id"] if user else None,
                        None if user else (guest_id or "guest-up"),
                        "Confirmed",
                        visit_mode,
                        center_name,
                        date,
                        slot,
                        json.dumps(items),
                        json.dumps(pricing),
                        json.dumps(patient),
                        bill_number,
                        payment_method,
                        payment_status,
                        transaction_id,
                        now,
                    ),
                )
                conn.commit()

                booking = {
                    "bookingId": booking_id,
                    "billNumber": bill_number,
                    "paymentMethod": payment_method,
                    "paymentStatus": payment_status,
                    "transactionId": transaction_id,
                    "status": "Confirmed",
                    "visitMode": visit_mode,
                    "centerName": center_name,
                    "date": date,
                    "slot": slot,
                    "items": items,
                    "pricing": pricing,
                    "patient": patient,
                    "createdAt": now,
                }
                return self.send_json(201, {"booking": booking})
            finally:
                conn.close()

        return self.send_json(404, {"error": "Not found"})

    def do_PATCH(self):
        parsed = urlparse(self.path)
        m_cancel = re.match(r"^/api/bookings/([A-Za-z0-9\-]+)/cancel$", parsed.path)
        m_resched = re.match(r"^/api/bookings/([A-Za-z0-9\-]+)/reschedule$", parsed.path)
        if not m_cancel and not m_resched:
            return self.send_json(404, {"error": "Not found"})

        booking_id = (m_cancel or m_resched).group(1)
        conn = get_db()
        try:
            user = self.get_current_user(conn)
            guest_id = (self.headers.get("X-Guest-Id") or "").strip()
            row = conn.execute(
                "SELECT booking_id, user_id, guest_id, status FROM bookings WHERE booking_id = ?",
                (booking_id,),
            ).fetchone()
            if not row:
                return self.send_json(404, {"error": "Booking not found"})

            if user and row["user_id"] == user["id"]:
                pass
            elif not user and guest_id and row["guest_id"] == guest_id:
                pass
            else:
                return self.send_json(403, {"error": "Not authorized to modify this booking."})

            if m_cancel:
                conn.execute(
                    "UPDATE bookings SET status = 'Cancelled' WHERE booking_id = ?",
                    (booking_id,),
                )
                conn.commit()
                return self.send_json(200, {"ok": True, "bookingId": booking_id, "status": "Cancelled"})

            body = self.read_json_body() or {}
            new_date = str(body.get("date", "")).strip()
            new_slot = str(body.get("slot", "")).strip()
            if row["status"] != "Confirmed":
                return self.send_json(400, {"error": "Only confirmed bookings can be rescheduled."})
            if not new_date or not new_slot:
                return self.send_json(400, {"error": "New date and time slot are required."})

            conn.execute(
                "UPDATE bookings SET date = ?, slot = ? WHERE booking_id = ?",
                (new_date, new_slot, booking_id),
            )
            conn.commit()
            return self.send_json(
                200, {"ok": True, "bookingId": booking_id, "date": new_date, "slot": new_slot}
            )
        finally:
            conn.close()


def run_server(port: int = 8000):
    init_db()
    server = ThreadingHTTPServer(("127.0.0.1", port), BookMyDoctorHandler)
    print(f"BookMyDoctor (Uttar Pradesh) server running at http://127.0.0.1:{port}")
    print("Demo Login -> Email: demo@bookmydoctor.up.in | Password: Demo@123")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down BookMyDoctor server...")
    finally:
        server.server_close()


if __name__ == "__main__":
    port_arg = int(os.environ.get("PORT", sys.argv[1] if len(sys.argv) > 1 else 8000))
    run_server(port_arg)
