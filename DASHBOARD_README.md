# Dashboard: how to run

Copy `backend/`, `frontend/` and `.gitignore` into the root of the repo
(next to `src/`, `tests/`, `docs/`).

## 1. Backend (terminal 1, from the repo root)
```
pip install -r requirements.txt
pip install -r backend/requirements.txt
uvicorn backend.app:app --reload --port 8000
```

## 2. Frontend (terminal 2)
```
cd frontend
npm install
npm run dev
```
Open http://localhost:5173

The backend must be running for the charts to load. In PowerShell, if npm is
blocked: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

## What changed
- New "Prediction policy" dropdown: Frequency + recency or Transition.
  Looping with Transition shows 99.99%.
- The warm-up step is labelled "Warm-up" instead of "Incorrect".

## Deploy (Render, free)
The built frontend is in `frontend/dist`, and the backend serves it, so only one
service is needed. After pushing to GitHub: Render > New > Web Service > pick the
repo. Build command `pip install -r backend/requirements.txt`, start command
`uvicorn backend.app:app --host 0.0.0.0 --port $PORT` (render.yaml has both).
Free instances sleep after inactivity, so open the link once before submitting.
If you change the frontend, run `npm run build` in `frontend/` and commit `dist/`.
