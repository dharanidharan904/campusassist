# Deploying CampusAssist on Render or Railway (Free Public URL for Desktop & Android)

This guide walks you through deploying CampusAssist to a public HTTPS URL so anyone (including Android phones via Chrome PWA) can access it without an SAP BTP paid account.

---

## Step 1: Push Your Project to GitHub

Open PowerShell in `c:\Users\dhara\OneDrive\Desktop\sap project` and run:

```powershell
git init
git add .
git commit -m "Initial CampusAssist SAP BTP full-stack app"
```

Create a new repository on [GitHub](https://github.com/new) (e.g., `campusassist`), then connect and push:

```powershell
git remote add origin https://github.com/<your-username>/campusassist.git
git branch -M main
git push -u origin main
```

---

## Option A: Deploy on Render (Free Tier, One-Click Blueprint)

This project already includes [`render.yaml`](../render.yaml).

1. Sign in to [Render](https://dashboard.render.com/) with your GitHub account.
2. Click **New +** -> **Blueprint** (or **Web Service**).
3. Select your `campusassist` GitHub repository.
4. If using **New Web Service** manually, set:
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm run start:cloud`
   - **Health Check Path:** `/api/health`
5. Add Environment Variables:
   - `NODE_ENV` = `production`
   - `CAMPUSASSIST_SESSION_SECRET` = *(any long random string)*
   - `DEFAULT_ADMIN_EMAIL` = `admin@campusassist.edu`
   - `DEFAULT_ADMIN_PASSWORD` = *(set your own strong Admin password!)*
6. Click **Create Web Service**.
7. Once live, open your `https://campusassist-xxxx.onrender.com` URL on Desktop or Android Chrome (and tap **Install app** / **Add to Home screen** for Android PWA!).

> **Note on Render Free Tier:** Render's free tier spins down after 15 minutes of inactivity and resets ephemeral disk on redeploy. For permanent storage across redeploys, attach a Render Persistent Disk mounted at `/var/data` and set `CAMPUSASSIST_DB_PATH=/var/data/campusassist.sqlite` and `CAMPUSASSIST_UPLOADS_DIR=/var/data/uploads`.

---

## Option B: Deploy on Railway

This project includes [`railway.json`](../railway.json).

1. Sign in to [Railway](https://railway.app/) with GitHub.
2. Click **New Project** -> **Deploy from GitHub repo** -> choose `campusassist`.
3. Add Variables in Railway:
   - `NODE_ENV` = `production`
   - `CAMPUSASSIST_SESSION_SECRET` = *(long random string)*
   - `DEFAULT_ADMIN_EMAIL` = `admin@campusassist.edu`
   - `DEFAULT_ADMIN_PASSWORD` = *(your Admin password)*
4. Railway automatically runs `npm run start:cloud` and exposes a public HTTPS domain under **Settings -> Networking -> Generate Domain**.

---

## Option C: Deploy Anywhere with Docker

```bash
docker build -t campusassist .
docker run -p 4004:4004 -e CAMPUSASSIST_SESSION_SECRET=change-me -e DEFAULT_ADMIN_PASSWORD=YourStrongPassword campusassist
```
