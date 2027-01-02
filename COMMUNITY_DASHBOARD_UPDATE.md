# UK49s VIP Community Dashboard Update

## What changed
- The existing public `/testimonials` page is now presented as the Community Hub. The old URL remains in place so existing links and bookmarks continue to work.
- Visitors can submit comments without creating an account. There is no application-level limit on the number of visitor comments or distinct users.
- Every visitor comment is stored with `pending` status. Pending and rejected comments are never returned by the public feed.
- The owner can approve, reject, return a comment to pending, or permanently delete it from `/admin/testimonials`.
- Approved comments appear in the public community feed. The owner can still publish, edit and delete official posts using the existing admin post form and image upload foundation.
- Optional email addresses are visible only in the authenticated moderation dashboard and are not included in the public feed.
- Public community feed refreshes every 30 seconds.

## Storage
Community comments are stored separately at:
`DATA_DIR/<app-name>/community-comments.json`

This is within the existing persistent data directory. No new environment variables or services are required. Existing testimonials remain untouched and continue to appear as owner-authored official posts.

## Deployment
1. Download and extract the ZIP.
2. Replace the corresponding project files in the existing `Jacksonrahls/UK49sVIPs` repository with the contents of this update.
3. Commit to the existing `main` branch.
4. Allow the existing Render backend and frontend services to deploy.
5. Keep the existing Render environment variables, persistent disk, upload directory, and Telegram configuration unchanged.

Public page: `/testimonials` (navigation label: Community)
Admin moderation: `/admin/testimonials` (existing admin login required)

## Moderation workflow
Visitor submits -> Pending review -> Owner approves -> Visible in Community Hub.
Rejecting or deleting a submission keeps it out of the public feed. Approval is always an explicit admin action.


## Winning Proof reliability and capacity update
- Increased the winning-proof capacity from 4 to 15 in both backend validation and the admin upload screen.
- JSON writes now use temporary-file plus atomic rename to avoid partially written proof records.
- Upload/delete operations are serialized in the backend process to prevent overlapping requests from overwriting one another.
- Upload failures clean up the newly uploaded image file.
- Keep the Render persistent disk mounted at `/opt/render/project/src/server/storage`, with `DATA_DIR=/opt/render/project/src/server/storage/data` and `UPLOADS_DIR=/opt/render/project/src/server/storage/uploads`. If these paths are not on the mounted persistent disk, a redeploy/restart can make old repository data appear again. Use one backend instance for this disk-backed JSON store; multiple backend instances need shared database storage.
