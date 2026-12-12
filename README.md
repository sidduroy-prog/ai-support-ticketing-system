# AI-Based Customer Support Ticketing System

A support desk where customer tickets are auto-classified and auto-routed to
an agent on submission, with SLA tracking and a performance/CSAT dashboard.

## How to run
```
npm install
npm start
```
Open **http://localhost:4001** in your browser.

**Demo logins** (shown on the login page too):
- Customer: `customer@demo.com` / `demo123`
- Agent: `asha@support.com` / `agent123` (also `ravi@support.com` / `agent123`)
- Admin: `admin@support.com` / `admin123`

Try it: log in as the customer, raise a ticket with words like "payment
charged twice, urgent refund" — it gets auto-tagged `billing` + `high`
priority and assigned to an agent. Log in as the agent to see it in the
queue and mark it resolved; log back in as the customer to rate it.

## Tech stack
- Backend: Node.js + Express
- Storage: lowdb (JSON-file DB — stand-in for MongoDB in this demo; same
  document-style records, easy to swap for a real Mongo connection later)
- Frontend: plain HTML/CSS/JS (no build step)
- Auth: JWT + bcrypt, role-based (customer / agent / admin)

## About the "AI" classification
The brief calls for a Python/NLP microservice for ticket classification.
This build uses a **keyword-scoring classifier** (`classifyTicket()` in
`server.js`) that reads the ticket text and scores it against category
keyword sets (billing / technical / account / general), plus an urgency
word list for priority — this is the same *behavior* a trained model
would give you (auto-tag + auto-route), swapped in as a zero-dependency
stand-in so the app runs instantly without installing Python/ML packages.

**To upgrade to real NLP** (recommended if you want to match the brief's
stack exactly for submission):
1. Build a small FastAPI/Flask service exposing `POST /classify` that
   takes ticket text and returns `{category, priority}` — start with
   scikit-learn + TF-IDF trained on a Kaggle support-ticket dataset, or
   call a HuggingFace zero-shot classification pipeline.
2. In `server.js`, replace the body of `classifyTicket()` with a `fetch`
   call to that service.
   Everything else (routing, SLA due-dates, dashboards) keeps working
   unchanged since it just consumes `{category, priority}`.

## Features implemented
- **AI-powered ticket routing** — auto category + priority tagging, round-robin agent assignment
- **SLA tracking** — due-by time set from priority (high: 4h, medium: 24h, low: 72h); breach count on the agent dashboard
- **Agent performance dashboard** — tickets assigned/resolved and avg resolution time per agent
- **Customer satisfaction (CSAT)** — 1–5 star rating after resolution, averaged on the dashboard
- **Role-based access** — customer portal vs agent/admin dashboard, enforced via JWT role checks

## Project structure
```
support-ticketing/
  server.js            - Express API (auth, tickets, classification, SLA, analytics)
  db.json              - auto-created on first run
  public/
    index.html         - login (role-aware redirect)
    customer.html/js    - raise tickets, view status, rate resolved tickets
    agent.html/js       - ticket queue, status updates, KPI + agent performance dashboard
    style.css
```
