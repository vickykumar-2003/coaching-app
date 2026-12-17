# VidyaDesk — Coaching Institute Management App (Fees, Attendance & WhatsApp Automation)

Production-ready B2B SaaS MVP organized into two standalone folders:

- **`client/`** — Frontend (React 18 + Vite + TypeScript + Tailwind CSS v4 + PWA)
- **`server/`** — Backend (Node.js + Express + TypeScript + MongoDB + Mongoose + PDF/Excel + WhatsApp Queue)

---

## Quick Start (Run Client & Server Separately)

### 1. Start the Backend (`server/`)
```powershell
cd server
npm run dev
```
- **API Server**: `http://localhost:4000` (Health check: `GET /health`)
- **Database**: Connects automatically to `MONGODB_URI` if set in `server/.env` (e.g. **MongoDB Atlas** `mongodb+srv://...`). If `MONGODB_URI` is empty, it connects to local MongoDB or auto-starts embedded MongoDB in `server/data/mongodb` and seeds demo data (*Apex Science Academy*).

### 2. Start the Frontend (`client/`)
Open a second terminal:
```powershell
cd client
npm run dev
```
- **Web App**: `http://localhost:5173`

### Demo Institute Logins (1-Tap on Login Page or Phone OTP `123456`)
- **Institute Owner**: `9876543210` (Rajesh Sharma — Apex Science Academy)
- **Front Desk Admin**: `9876543211` (Priya Verma)
- **Teacher**: `9876543212` (Amit Patel Sir)

---

## Connect MongoDB Atlas (`server/.env`)
Copy `server/.env.example` to `server/.env` and paste your MongoDB Atlas URI:
```env
MONGODB_URI="mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/coaching_app?retryWrites=true&w=majority"
```
Then run `cd server` and `npm run dev` — Mongoose creates collections/indexes and seeds demo data automatically if empty.

---

## Running Automated QA & Acceptance Tests
```powershell
cd server
npm test
```
Includes unit tests (100-institute ledger reconciliation invariant, installment math, reminder eligibility) and full integration tests against MongoDB (tenant isolation, RBAC, concurrent payments, CSV import validation, 10-minute absence alert cancellation, trial expiry read-only mode, PDF generation, and webhook signature verification + idempotency).
