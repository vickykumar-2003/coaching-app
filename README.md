# VidyaDesk — Coaching Institute Management App (Fees, Attendance & WhatsApp Automation)

Production-ready B2B SaaS organized into two standalone folders:

- **`client/`** — Frontend (React 18 + Vite + TypeScript + Tailwind CSS v4 + PWA)
- **`server/`** — Backend (Node.js + Express + TypeScript + MongoDB + Mongoose + PDF/Excel + WhatsApp Queue)

---

## Local Development (2 Terminals)

1. **Backend (`server/`)**:
   ```powershell
   cd server
   npm run dev
   ```
   - Runs at `http://localhost:4000` (`GET /health`).
   - Connects to `MONGODB_URI` in `server/.env` (or local MongoDB if empty).
   - *(Tip: set `VITE_ENABLE_DEMO_LOGIN=true` in `client/.env.local` if you want 1-tap demo login buttons during local testing; they are hidden in production.)*

2. **Frontend (`client/`)**:
   ```powershell
   cd client
   npm run dev
   ```
   - Runs at `http://localhost:5173`.

---

## Live Production Deployment

### Step 1: Backend API (`server/` on Render / Railway / AWS)
Deploy using `render.yaml` or `server/Dockerfile` with these required production env vars:
- `NODE_ENV=production`
- `MONGODB_URI` (your MongoDB Atlas `mongodb+srv://...` connection string)
- `JWT_SECRET` & `JWT_REFRESH_SECRET` (strong 32+ char secrets)
- `CORS_ORIGIN` (e.g. `https://your-app.vercel.app`)
- `OTP_PROVIDER=fast2sms` or `msg91` + `OTP_API_KEY` (never use `dev` in production)
- `WHATSAPP_MODE=meta_cloud`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_WEBHOOK_SECRET`

### Step 2: Frontend PWA (`client/` on Vercel / Netlify)
- Import GitHub repo on Vercel with **Root Directory = `client`**
- `client/vercel.json` handles SPA routing automatically.
- Set Environment Variable in Vercel:
  - `VITE_API_URL=https://your-backend-url.onrender.com`
  - `VITE_ENABLE_DEMO_LOGIN=false`

---

## Automated QA & Acceptance Tests
```powershell
cd server
npm test
```
Includes unit tests (100-institute ledger reconciliation invariant, installment math, reminder eligibility) and full integration tests against MongoDB (tenant isolation, RBAC, concurrent payments, CSV import validation, 10-minute absence alert cancellation, trial expiry read-only mode, PDF generation, and webhook signature verification + idempotency).
