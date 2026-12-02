# AURA — Project Overview

**AURA** (Adaptive Urban Resilience & Response Architecture) is an integrated, dependency-driven disaster and civic-incident management ecosystem connecting citizens, AI triage, dynamic infrastructure graphs, cascade risk analysis, road-network routing, emergency resource allocation, disaster simulation, offline-first synchronization, command centre operations, and field response teams through a single shared data model and event pipeline.

---

## 1. Inspection Findings (Step 0 Baseline)

A full inspection of `c:\Users\z3350\OneDrive\Desktop\capstone2` was conducted prior to writing any application code:

| Aspect | Current State |
|---|---|
| Workspace Directory | Empty greenfield repository (`c:\Users\z3350\OneDrive\Desktop\capstone2`) |
| Implemented Features | None (greenfield) |
| Incomplete Features | None |
| Existing Errors | None |
| Existing Database Models | None |
| Frontend-Backend Connections | None |
| Available Runtimes & Tools | Python 3.12.10 (`scikit-learn`, `networkx`, `numpy`, `scipy`, `torch`, `transformers`, `httpx`), Node.js v24.13.0, npm 11.6.2, Git 2.47.1, SQLite 3.49.1, PostgreSQL 18 (running service), Docker Desktop |
| Available MCP Servers | `ai-game-developer` (engine plugin tooling; not applicable to AURA) |

---

## 2. Core Design Principles

1. **Single Source of Truth**: One shared relational database schema (20 core entities) using stable UUIDs across frontend, backend, AI service, routing, risk, and simulation engines.
2. **Strict Provenance Separation**: User-submitted reports (`IncidentReport`), AI interpretations (`IncidentAnalysis`), and operator-verified facts (`Incident`) are stored separately and never silently overwrite one another.
3. **Event-Driven Intelligence**: State transitions, verified reports, and road closures publish typed domain events that trigger downstream graph updates, cascade risk assessments, route recalculations, and real-time UI updates.
4. **Human-in-the-Loop Safety**: AI never auto-merges duplicates or auto-verifies uncertain reports; resource allocation never auto-dispatches without authorized operator approval; simulated runs never mutate operational records.
5. **Offline-First Resilience**: Citizen and field apps queue reports/updates locally with idempotency keys and never show server delivery confirmation until acknowledged by the backend.

---

## 3. Target Monorepo Structure

```text
capstone2/
├── backend/                  # Node.js + TypeScript + Express + Prisma + WebSocket API & Domain Engines
│   ├── prisma/               # Schema, migrations, seed scripts
│   ├── src/
│   │   ├── config/           # Env, DB, logger, upload config
│   │   ├── middleware/       # Auth, RBAC, validation, error handler, idempotency
│   │   ├── events/           # Typed DomainEventBus & WebSocket broadcaster
│   │   ├── services/         # 10 core domain services + AI client + audit
│   │   ├── engines/          # Graph, Risk/Cascade, Road Routing (BFS/DFS/Dijkstra/A*), Allocation, Simulation
│   │   └── routes/v1/        # Versioned REST controllers
│   └── tests/                # Unit, API, integration, and failure-mode tests
├── ai-service/               # Python 3.12 + FastAPI AI Analysis & Duplicate Detection Service
│   ├── app/
│   │   ├── main.py           # FastAPI endpoints & OpenAPI schema
│   │   ├── classifier.py     # Incident classification, entity extraction, confidence scoring
│   │   └── duplicate.py      # Spatial, temporal, category, TF-IDF text & infra similarity
│   └── tests/                # AI unit & contract tests
├── frontend/                 # React + TypeScript + Vite SPA (Citizen, Command Centre, Field)
│   ├── src/
│   │   ├── api/              # Typed REST + WebSocket client + offline queue
│   │   ├── auth/             # Auth context & role-based route guards
│   │   ├── portals/
│   │   │   ├── citizen/      # Citizen reporting & tracking UI
│   │   │   ├── command/      # Command Centre unified dashboard & simulation sandbox
│   │   │   └── field/        # Field Response assignment & update UI
│   │   └── components/       # Shared maps, graph viewer, status timelines, alerts
├── PROJECT_OVERVIEW.md
├── SYSTEM_ARCHITECTURE.md
├── MODULE_DEPENDENCIES.md
├── IMPLEMENTATION_PLAN.md
├── DATABASE_DESIGN.md
├── API_DOCUMENTATION.md
├── EVENT_FLOW.md
├── DEVELOPMENT_LOG.md
├── TESTING_STRATEGY.md
├── FEATURE_STATUS.md
└── TESTING_RESULTS.md
```
