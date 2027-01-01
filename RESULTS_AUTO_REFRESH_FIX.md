# UK49s Results Auto-Refresh Fix

## What changed
- Backend now attempts a results refresh 10 seconds after startup and every 5 minutes thereafter.
- The scheduler checks the existing manual-override setting before replacing shared results.
- Only a valid successful source response is saved; failed requests are logged and do not erase the last saved results.
- Concurrent refreshes are prevented.
- The public Results page re-fetches the saved results every 60 seconds while it is open.
- The existing secured `/api/scrape?secret=...` manual trigger remains available.

## Deployment
1. Extract this ZIP and replace the corresponding files in the existing GitHub repository.
2. Commit the changes to `main` and let the existing Render backend and frontend services deploy.
3. Keep the existing Render persistent disk and all current environment variables. Do not reset or delete `DATA_DIR`.
4. In the backend Render logs, look for `[scraper] startup: refreshed successfully ...` or `[scraper] automatic: refreshed successfully ...`.
5. If logs show `refresh failed`, the configured source endpoint (`RESULTS_ENDPOINT`, default `https://uk49.online/api/results/public`) or its secret may no longer be responding. Check that source before changing it; do not publish guessed numbers.

## Optional setting
`RESULTS_REFRESH_MS=300000` means five minutes. The code defaults to five minutes if this variable is absent. The public page polls the backend every 60 seconds.

## Important
The packaged data snapshot still contains the old results timestamp. The first successful live backend scrape will replace it. This code change does not itself manufacture or backfill draw results, and it cannot guarantee the upstream feed is reachable. Check Render backend logs after deployment to confirm the source request succeeds.
