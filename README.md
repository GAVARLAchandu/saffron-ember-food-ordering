# Saffron & Ember — Full-Stack Food Ordering Platform

A modern, production-oriented food ordering web application built with **HTML5 / CSS3 / Vanilla JavaScript**, **FastAPI (Python)**, and **Supabase (PostgreSQL, Auth, Storage, RLS)**.

---

## Architecture Overview

```mermaid
flowchart LR
    U["Customer / Admin Browser"] --> FE["Frontend (Vercel)<br/>HTML5 · CSS3 · Vanilla JS"]
    FE -->|REST API + Bearer JWT| BE["FastAPI Backend (Render)<br/>Pydantic · Pricing · RBAC · Payment Layer"]
    BE -->|Auth JWT Verification| SA["Supabase Auth"]
    BE -->|Validated Queries & Writes| DB[("Supabase PostgreSQL<br/>RLS + Constraints + Triggers")]
    BE -->|Validated Image Uploads| ST["Supabase Storage<br/>product-images bucket"]
```

### Security Highlights
- **Authoritative Server-Side Pricing:** `backend/app/services/pricing_service.py` independently computes subtotal, tax (GST), delivery fee, free-delivery threshold, and total using Python `Decimal` (`ROUND_HALF_UP`). Client-submitted totals are completely ignored.
- **Zero Secret Keys in Frontend:** The frontend only communicates with the FastAPI backend (`API_BASE_URL`). The `service_role` key exists strictly on the backend.
- **JWT + Role Verification:** Every protected endpoint validates the Bearer token with Supabase Auth and loads the authoritative `role` and `is_active` flag from `public.profiles`.
- **Database Row Level Security (RLS):** Least-privilege policies protect profiles, addresses, orders, order items, categories, products, and the `product-images` Storage bucket. A database trigger blocks authenticated users from escalating their own `role`.
- **Extensible Payments:** `CashOnDeliveryProvider` is implemented behind an abstract `PaymentProvider` interface. Online payment requests return HTTP `501` — the app never simulates fake payment success.

---

## Project Folder Structure

```text
.
├── frontend/
│   ├── index.html              # Restaurant homepage (hero, categories, signature dishes)
│   ├── menu.html               # Searchable, filterable menu + dish detail modal
│   ├── cart.html               # Shopping cart with quantity controls & server quote
│   ├── checkout.html           # Checkout form (saved addresses, COD) & order confirmation
│   ├── orders.html             # Customer dashboard: order tracking, profile, addresses
│   ├── login.html              # Sign in
│   ├── register.html           # Customer registration
│   ├── admin.html              # Role-protected Admin Dashboard
│   ├── css/
│   │   ├── tokens.css          # Design tokens (palette, typography, radii, shadows)
│   │   ├── main.css            # Storefront & customer UI styles
│   │   └── admin.css           # Admin dashboard layout & charts
│   ├── js/
│   │   ├── config.js           # Public API URL config (no secrets!)
│   │   ├── api.js              # Fetch wrapper + auto token refresh
│   │   ├── ui.js               # Header/footer, cards, modals, toasts, formatters
│   │   ├── auth.js             # Session & auth helpers
│   │   ├── cart.js             # Persistent cart store + server quote client
│   │   ├── home.js             # Homepage loader
│   │   ├── menu.js             # Search & filter logic
│   │   ├── cart-page.js        # Cart page controller
│   │   ├── checkout.js         # Checkout & order confirmation
│   │   ├── orders.js           # Customer dashboard controller
│   │   └── admin.js            # Admin dashboard controller
│   └── vercel.json
│
├── backend/
│   ├── app/
│   │   ├── main.py             # FastAPI app, CORS, logging, error handlers
│   │   ├── config.py           # Environment-backed Pydantic Settings
│   │   ├── database.py         # Lazy Supabase client factory
│   │   ├── models/enums.py     # Status, payment, role enums & transition rules
│   │   ├── schemas/            # Pydantic validation schemas
│   │   ├── services/           # Pricing, payments, orders, storage, analytics
│   │   ├── dependencies/       # Auth & RBAC dependencies
│   │   └── routers/            # Health, auth, users, categories, products, cart, orders, admin
│   ├── tests/                  # Automated pytest suite
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   └── .env.example
│
├── database/
│   ├── schema.sql              # Tables, constraints, indexes, sequences, triggers
│   ├── policies.sql            # RLS policies + Storage bucket & policies
│   └── seed.sql                # 6 categories + 17 curated dishes
│
├── render.yaml                 # Render backend deployment blueprint
├── vercel.json                 # Vercel frontend deployment config
├── .env.example
└── .gitignore
```

---

## Required Supabase Credentials

Before connecting the live database, create a free project at [supabase.com](https://supabase.com), then collect these values from **Supabase Dashboard → Project Settings → API**:

| Credential | What It Is | Why It's Required | Where to Configure | Visibility |
|---|---|---|---|---|
| `SUPABASE_URL` | Your project's HTTPS API endpoint (`https://<ref>.supabase.co`) | Connects FastAPI to your Supabase project | `backend/.env` & Render env vars | Public |
| `SUPABASE_PUBLISHABLE_KEY` (legacy: `anon` key) | Client-facing API key protected by RLS | Used by FastAPI for Supabase Auth sign-up/login/JWT verification | `backend/.env` & Render env vars | Public |
| `SUPABASE_SERVICE_ROLE_KEY` (secret key) | Privileged server key bypassing RLS | Required server-side for verified order creation, admin CRUD, and Storage uploads | `backend/.env` & Render env vars **ONLY** | **SECRET — Never expose in frontend or GitHub** |
| `DATABASE_URL` *(optional)* | Direct PostgreSQL URI | Only needed if running migrations via `psql` CLI | Local shell only | **SECRET** |

---

## Step 1: Set Up Supabase Database

1. Open **Supabase Dashboard → SQL Editor → New Query**.
2. Run **`database/schema.sql`** — creates `profiles`, `categories`, `products`, `addresses`, `orders`, `order_items`, indexes, constraints, order number sequence, and triggers.
3. Run **`database/policies.sql`** — enables RLS on all tables, configures least-privilege policies, and creates the `product-images` Storage bucket.
4. *(Recommended)* Run **`database/seed.sql`** — seeds 6 categories and 17 sample dishes.
5. **Create your first Admin user:**
   - Register normally via the app's **Register** page (or Supabase Auth → Users).
   - Run in Supabase SQL Editor:
     ```sql
     UPDATE public.profiles
     SET role = 'admin'
     WHERE email = 'your-admin-email@example.com';
     ```

---

## Step 2: Run Locally

### Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements-dev.txt
copy .env.example .env
# Edit backend/.env with your Supabase URL, publishable key, and service_role key
uvicorn app.main:app --reload --port 8000
```

- Health check: `http://127.0.0.1:8000/health`
- Interactive Swagger docs: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

### Frontend

Serve the `frontend/` directory over HTTP (do not open `file://` directly, as browsers block ES/fetch behaviors):

```powershell
cd frontend
python -m http.server 5500
```

Open `http://127.0.0.1:5500/index.html` in your browser.

---

## Step 3: Run Automated Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

Tests verify:
- Server-side `Decimal` pricing, GST calculation, free delivery threshold, duplicate item aggregation, and unavailable product rejection
- Payment provider extensibility (`COD` initializes `Pending`; `Online` returns `501`)
- Order status lifecycle transition guards
- Unauthenticated `401` rejections and customer `403` rejections on admin endpoints
- Tamper-proof order creation, ownership enforcement, and admin dashboard analytics

---

## Step 4: GitHub & Deployment

1. **Push to GitHub** (verify `.env` is ignored by `.gitignore`):
   ```powershell
   git init
   git add .
   git status  # Confirm backend/.env is NOT listed
   git commit -m "feat: full-stack Saffron & Ember food ordering platform"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/saffron-ember-food-ordering.git
   git push -u origin main
   ```
2. **Deploy Backend on Render:**
   - Create a new **Web Service** (or Blueprint using `render.yaml`) connected to your GitHub repo.
   - Root Directory: `backend`
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Health Check Path: `/health`
   - Set env vars: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGINS` (your Vercel URL).
3. **Configure Frontend API URL:**
   - Update `defaultApiOrigin` in `frontend/js/config.js` to your live Render URL (`https://<your-service>.onrender.com`).
   - Commit and push.
4. **Deploy Frontend on Netlify:**
   - Sign in at [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project → GitHub**.
   - Select `GAVARLAchandu/saffron-ember-food-ordering`.
   - [`netlify.toml`](netlify.toml) automatically sets:
     - **Build command:** *(empty — static HTML/CSS/JS)*
     - **Publish directory:** `frontend`
   - Click **Deploy site** and copy your Netlify URL (e.g. `https://saffron-ember.netlify.app`).
5. **Update CORS on Render:**
   - Go to **Render → your service → Environment**.
   - Set `ALLOWED_ORIGINS` to your exact Netlify URL (no trailing slash, e.g. `https://saffron-ember.netlify.app`).
   - Save (Render auto-redeploys).

*(Alternatively, `vercel.json` is also included if you ever prefer deploying the frontend on Vercel.)*

### Live Deployment URLs
- **Frontend (Netlify):** `https://YOUR-SITE.netlify.app` *(update after Netlify deploy)*
- **Backend API (Render):** https://saffron-ember-food-ordering.onrender.com
- **API Docs (Swagger):** https://saffron-ember-food-ordering.onrender.com/docs
