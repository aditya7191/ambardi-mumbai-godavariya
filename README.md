# AMBARDI MUMBAI GODAVARIYA BHAYU KUTUMB – Digital Management System

Official mobile-first community web application (**અંબારડી મુંબઈ ગોદાવરિયા ભાયુ કુટુંબ – ડિજિટલ મેનેજમેન્ટ સિસ્ટમ**) built with **Python (Flask + Gunicorn)** and **PostgreSQL (Neon)** in an isolated `ambardi` schema.

## Features
- **Public Portal:** Event info, live aggregate financial transparency (total income, expenses, balance — no private data exposed), a read-only Bhayu List with member names, areas, and verified contribution totals (no contact or private payment details), announcements, photo gallery, and validated contribution registration form with screenshot upload.
- **Bilingual UI:** Full English & Gujarati (`EN / ગુજ`) toggle saved in `localStorage`.
- **Secure Admin Panel:** First-run `/setup` (auto-disabled once first SuperAdmin is created), salted `scrypt` password hashes, secure session cookies, CSRF protection, 5-attempt lockout, roles (`superadmin` / `admin`), and full audit log.
- **Management Modules:** Dashboard with Chart.js charts, Contributions with Verify/Reject & automatic official PDF receipts, Income & Expense Ledger with auto running balance & private bill uploads, Members with pledged/paid/pending & payment history, and Daily/Monthly/Summary/Pending Reports with PDF + Excel (`.xlsx`) export.

## Environment Variables
- `DATABASE_URL` — PostgreSQL connection string (all tables are created inside schema `ambardi`).
- `SECRET_KEY` — Random secret key for signing session cookies.
