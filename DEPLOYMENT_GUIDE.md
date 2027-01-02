# UK49s: local development and Render deployment

## Project map

- `jacksonapp/client/src/` — React pages, components, styles and browser-side API calls.
- `jacksonapp/client/src/pages/` — full pages (Home, Login, AdminChat, etc.).
- `jacksonapp/client/src/components/` — reusable interface pieces (Header, ChatWidget, etc.).
- `jacksonapp/client/src/api.js` — the bridge between React and the server.
- `server/src/index.js` — Express entry point; mounts API routes and starts the server.
- `server/src/routes/` — backend endpoints, grouped by feature.
- `server/src/auth.js` — JWT authentication middleware.
- `server/src/store.js` — JSON data and upload storage locations.

## Run on your computer

You need Node.js LTS and Git installed.

1. Extract this project and open the extracted `uk49scommonserver` folder in VS Code.
2. Open a terminal and run:

   ```bash
   cd server
   npm ci
   ```

3. Copy `server/.env.example` to `server/.env`. Replace `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `JWT_SECRET`, and `SCRAPE_WEBHOOK_SECRET` with private values. Never upload `.env` to GitHub.
4. Start the backend:

   ```bash
   npm start
   ```

   It should say it is listening on port 5057. Keep this terminal open.
5. Open a second terminal:

   ```bash
   cd jacksonapp/client
   npm ci
   npm run dev
   ```

6. Open the local Vite URL shown in the terminal. Sign in at `/admin/login`; open `/admin/chat` for the support inbox. The public chat widget appears on public pages.

## Deploy on Render (two services)

This app has a React frontend and an Express backend. Deploy them as two services; deploying only the frontend will not run the API.

### Backend Web Service

- Create a new **Web Service** from the GitHub repository.
- Root Directory: `server`
- Runtime: Node
- Build Command: `npm ci`
- Start Command: `npm start`
- Health Check Path: `/api/health`
- Add a persistent disk mounted at `/opt/render/project/src/server/storage` (1 GB is enough to start).
- Add environment variables:
  - `NODE_ENV` = `production`
  - `DATA_DIR` = `/opt/render/project/src/server/storage/data`
  - `UPLOADS_DIR` = `/opt/render/project/src/server/storage/uploads`
  - `ADMIN_USERNAME` = your chosen private admin username
  - `ADMIN_PASSWORD` = a long, unique password
  - `JWT_SECRET` = a long random secret (at least 32 random bytes)
  - `SCRAPE_WEBHOOK_SECRET` = another long random secret
- Deploy. Copy the backend's public URL, e.g. `https://your-api-name.onrender.com`.

### Frontend Static Site

- Create a **Static Site** from the same GitHub repository.
- Root Directory: `jacksonapp/client`
- Build Command: `npm ci && npm run build`
- Publish Directory: `dist`
- Environment variables (set before deploying):
  - `VITE_API_BASE_URL` = the full backend URL copied above, with or without a trailing slash
  - `VITE_APP_PREFIX` = `/app2`
- Add a rewrite rule: source `/*`, destination `/index.html`, action `Rewrite`. This allows React Router paths such as `/admin/login` to load on refresh.
- Deploy. Open the frontend URL and test the homepage, login, admin pages, image uploads and chat.

Important: the frontend URL is not the API URL. `VITE_API_BASE_URL` must point to the backend Web Service. If you change it after a build, trigger a new frontend deploy because Vite embeds these variables at build time.

## How to understand and change the code

### Frontend flow

`main.jsx` starts React -> `App.jsx` selects a route -> a page/component displays UI -> `api.js` sends an HTTP request to Express.

Example: `AdminChat.jsx` calls `api.getAdminChats()`. That function in `api.js` sends a GET request to `/api/app2/chat/admin/conversations`. The browser sends the saved JWT token in the Authorization header.

### Backend flow

`server/src/index.js` receives the request and mounts the app-specific chat router. `server/src/routes/chat.js` checks the request, reads/writes chat records and returns JSON. Admin routes use `requireAuth` from `server/src/auth.js`.

### Safe change workflow

1. Make one small change at a time.
2. Run the backend and frontend locally.
3. Test the exact page or action you changed.
4. Run `npm run build` inside `jacksonapp/client` to catch frontend build errors.
5. Commit and push to GitHub.
6. Render redeploys from the connected branch; check the deploy logs if it fails.

## Important deployment notes

- The JSON data store is suitable for a small prototype, not high-volume concurrent usage. A database is safer for production traffic and concurrent writes.
- Persistent disk is essential on Render for chat history, uploaded images and the site's editable JSON data. The free web-service filesystem is ephemeral and may be cleared on redeploy/restart.
- The included chat refreshes by polling every 2.5 seconds; it is not WebSocket push.
- Never put admin passwords, `.env`, API secrets or JWT secrets in frontend code or GitHub.
- Before accepting real customers, add rate limiting, spam protection, backups, and a privacy/retention policy. The browser visitor ID is not verified identity.


## Chat compatibility update

The public chat accepts either `conversation` or the legacy misspelling `conversion` in the API response. The backend now returns both keys for compatibility. The public Winning Proof gallery is also available at `/winning-proofs` and in the main navigation. After uploading these changes to the connected GitHub branch, redeploy both Render services (backend first, then frontend).

## Important: persistent storage for community posts and winning proofs

The backend must run with a Render Persistent Disk attached to the backend web service. Configure:

- Disk mount path: `/opt/render/project/src/server/storage`
- `DATA_DIR=/opt/render/project/src/server/storage/data`
- `UPLOADS_DIR=/opt/render/project/src/server/storage/uploads`

Keep the backend at one running instance when using this JSON-file storage implementation. Do not remove or recreate the persistent disk during deployment. If the disk is not mounted, uploaded images and saved records may disappear on a restart or redeploy.

This repair serializes all community-comment, owner-testimonial, settings, fixed-number and winning-proof changes per data file, uses atomic JSON replacement, and defaults storage to the `server/storage` directory if the environment variables are absent. Community submissions remain pending until approved in the admin moderation screen; they are not public immediately.
