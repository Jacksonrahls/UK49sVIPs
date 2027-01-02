# UK49s VIP — Supabase persistent storage setup

This update keeps the existing React/Vite frontend and Express backend on Render. Supabase is used for the Community Hub records, owner-authored Community posts, visitor comments/moderation, winning-proof records, and their image files. Existing Telegram routes and the rest of the application remain on the Render backend.

## What is included

- `supabase/setup.sql` — creates the content table and public image bucket.
- `server/src/supabase.js` — server-side Supabase REST and Storage adapter.
- Updated `server/src/store.js` — Supabase-backed owner posts, community comments, winning-proof metadata and media methods.
- Updated admin and public routes — upload images directly to Supabase Storage and serve their public URLs.
- `scripts/migrate-live-to-supabase.js` — one-time migration of existing app2 posts, comments and winning proofs from the current live backend, including image files.

## Part A — Create Supabase project

1. Open https://supabase.com and sign in.
2. Create a new project. Choose a project name such as `uk49s-vip-storage` and a strong database password. Save the database password privately; it is not the key used by the application.
3. Choose a region reasonably close to your users/backend.
4. Wait until the project is ready.
5. Open **Project Settings → API**. Copy the **Project URL** and the **service_role** key. Keep the service-role key private. Never paste it into the frontend, GitHub source, a public message, or a screenshot.

## Part B — Create the database and bucket

1. In Supabase, open **SQL Editor**.
2. Choose **New query**.
3. Open `supabase/setup.sql` from this package and copy all its contents into the SQL editor.
4. Click **Run**. It should create `public.uk49s_content` and the `uk49s-media` storage bucket.
5. Open **Table Editor** and confirm `uk49s_content` exists.
6. Open **Storage** and confirm the `uk49s-media` bucket exists and is public. Public means visitors can view proof images; only the backend service-role key can upload/delete them.

## Part C — Migrate existing live records and images

**Do this before deploying the updated backend code.** The migration script must read the current live Render API while it is still using its existing storage implementation. If the new backend code is deployed first, the old records may no longer be returned by the API.

The script reads the current live backend using its admin login, copies image files from the old `/uploads/app2/` paths, and inserts owner posts, visitor comments and winning proofs into Supabase. It is safe to run again: records are upserted by their existing UUIDs and images use upsert.

Required values (enter privately in a terminal; do not send them in chat):

- `SOURCE_API_URL=https://uk49svips.onrender.com`
- `APP_NAME=app2`
- `ADMIN_USERNAME` = current app2 admin username
- `ADMIN_PASSWORD` = current app2 admin password
- `SUPABASE_URL` = Supabase Project URL
- `SUPABASE_SERVICE_ROLE_KEY` = private Supabase service_role key
- `SUPABASE_STORAGE_BUCKET=uk49s-media`

Run from the extracted project root with Node.js 18 or later:

```bash
node scripts/migrate-live-to-supabase.js
```

If the current backend is asleep, open `https://uk49svips.onrender.com/api/health` and retry. If an image download fails, do not switch over yet; resolve that file first.

### Running the script in GitHub Codespaces

1. Open the existing GitHub repository in a browser and select **Code → Codespaces → Create codespace on main**, if Codespaces is available to your account.
2. In the Codespaces file explorer, upload `scripts/migrate-live-to-supabase.js` from the downloaded ZIP, preserving the `scripts/` folder. The script is also in the ZIP if you prefer to extract the package on a computer.
3. Open the terminal at the repository root.
4. Set the environment variables in the terminal session. Replace the placeholders privately; do not save them in repository files:

```bash
export SOURCE_API_URL='https://uk49svips.onrender.com'
export APP_NAME='app2'
export ADMIN_USERNAME='YOUR_ADMIN_USERNAME'
export ADMIN_PASSWORD='YOUR_ADMIN_PASSWORD'
export SUPABASE_URL='YOUR_SUPABASE_PROJECT_URL'
export SUPABASE_SERVICE_ROLE_KEY='YOUR_SERVICE_ROLE_KEY'
export SUPABASE_STORAGE_BUCKET='uk49s-media'
node scripts/migrate-live-to-supabase.js
```

5. Confirm the terminal reports the number of owner posts, visitor comments and winning proofs migrated.
6. Close/delete the Codespace when finished. Never commit terminal secrets or `.env` files.

## Part D — Deploy the updated backend code

Only after the migration succeeds:

1. Back up the current GitHub repository.
2. Extract this package. Copy the project contents inside `UK49sVIP_Persistence_Repair` into the existing `Jacksonrahls/UK49sVIPs` repository, preserving the folder structure and `main` branch. Do not create a new Render service.
3. Commit and push the changes to `main`.
4. In Render, open the existing **UK49sVIPs** backend service → **Environment** and add:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your private service_role key
   - `SUPABASE_STORAGE_BUCKET` = `uk49s-media`
5. Keep existing admin credentials, `JWT_SECRET`, scraper settings and Telegram environment variables unchanged.
6. Save and let the backend deploy. Do not add the service-role key to the Render frontend Static Site and do not use a `VITE_` prefix.

## Part E — Verify

1. In Supabase Table Editor, open `uk49s_content` and check rows for `app2` with types `owner-post`, `community-comment`, and `winning-proof`.
2. In Supabase Storage, open `uk49s-media/app2/` and check that images are present.
3. Open the website and test an owner post, a visitor comment (it should remain pending until approved), approval, a winning-proof upload, refresh, and deletion.
4. Confirm Telegram notifications/replies still work.

## Important notes

- The frontend remains on Render. No frontend API URL change is required because the existing Render backend continues to serve the API.
- Other application data (draw results, settings, fixed numbers and support-chat JSON) remains on the existing backend storage in this update. This migration specifically moves Community posts/comments and winning proofs, including Community post images, to Supabase. It does not claim to make every other JSON feature persistent.
- Do not delete the existing Render data or old uploads until migration is confirmed and the website has been tested.
- Never share the Supabase service-role key or admin password. If either is exposed, rotate it immediately.
- The Supabase free plan has usage limits and may pause inactive projects; check the current Supabase pricing/limits page before depending on it for uninterrupted production service.
