# BookMyDoctor — Uttar Pradesh Hospitals & Diagnostic Labs Platform

Unified web application for booking **Uttar Pradesh multi-specialty hospitals, specialist doctors (OPD), blood tests, ultrasound (USG), digital X-rays, CT/MRI scans, cardiac tests (ECG, 2D Echo, TMT), and full-body health packages**.

## Features
- **Uttar Pradesh Coverage (12 Districts):** Lucknow, Kanpur, Varanasi, Agra, Prayagraj, Noida, Ghaziabad, Meerut, Gorakhpur, Bareilly, Aligarh & Jhansi (structured after the Kaggle / NHP India health directory schema).
- **All Doctors Directory:** 28+ UP specialist doctors with full medical qualifications (`MBBS`, `MD/MS`, `DM/MCh`), hospital sitting chamber/floor, and OPD timings.
- **Step-by-Step Test Transparency:** *"What Happens During This Test"* guide for every blood test, USG, X-Ray, CT/MRI, and cardiac procedure.
- **Symptom & Health-Need Quick Matcher:** Instant filtering for fever, stomach/kidney pain, chest/cough, joint/back pain, and diabetes/thyroid.
- **Official Medical Bill & Payment Receipt:** Generates `BILL-UP-2026-XXXXXX`, `BMD-UP-2026-XXXX`, transaction reference, GST (0% medical exempt) breakdown, and printable PDF receipt.
- **Patient Auth & SQLite Backend:** Register & Login pages (`register.html`, `login.html`) backed by Python (`server.py` + `sqlite3`), including reschedule and cancel support.

## Quick Start
```bash
python server.py
```
Open `http://127.0.0.1:8000` in your browser.

### Demo Login
- **Email:** `demo@bookmydoctor.up.in`
- **Password:** `Demo@123`
