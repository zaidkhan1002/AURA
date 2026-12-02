# AURA — Online Cloud Server & Installable App (PWA) Deployment Guide

## 1. Installable Mobile / Desktop App (PWA)
AURA ships with a Web App Manifest (`/manifest.webmanifest`) and Offline Service Worker (`/sw.js`):
- **Android / Chrome**: Open the deployed HTTPS URL -> tap **"Install App"** / **"Add to Home Screen"**.
- **iOS Safari**: Tap **Share -> Add to Home Screen**.
- **Offline Capabilities**: App shell, nearby hospitals/shelters directory, JPEG EXIF / MP4 Video GPS extraction, text landmark matching, and SOS queueing work without internet connectivity and sync automatically via `/api/v1/public/sos/sync` when signal returns.

## 2. One-Command Container Deployment (Docker Compose)
```bash
docker compose up --build -d
```
Services exposed:
- **Frontend UI + Reverse Proxy**: `http://localhost:8080`
- **Backend API + WebSocket**: `http://localhost:4000/api/v1/health`
- **Python AI Service**: `http://localhost:8001/ai/v1/health`
- **PostgreSQL + PostGIS**: `localhost:5432`
- **Redis**: `localhost:6379`

## 3. Deploying to an Online Data Server (Render / Railway / VPS)
1. **Database**: Provision a PostgreSQL instance (or use persistent SQLite WAL volume on a VPS). To use PostgreSQL, update `provider = "postgresql"` in `backend/prisma/schema.prisma`, regenerate migrations (`npx prisma migrate dev`), and set `DATABASE_URL` from `.env.production.example`.
2. **AI Service**: Deploy `ai-service/Dockerfile` as an internal/private service on port `8001`.
3. **Backend**: Deploy `backend/Dockerfile` with `AI_SERVICE_URL` pointing to the AI service URL and a strong `JWT_SECRET`.
4. **Frontend**: Deploy `frontend/Dockerfile` (or static `frontend/dist/` on Vercel/Netlify/Cloudflare Pages) proxying `/api/*` and `/ws` to the backend over HTTPS/WSS.
