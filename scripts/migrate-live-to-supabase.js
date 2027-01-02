// One-time migration of live app2 community posts/comments and winning proofs.
// Run locally with Node 18+; credentials are supplied through shell env vars.
const required = ["SOURCE_API_URL", "ADMIN_USERNAME", "ADMIN_PASSWORD", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
for (const name of required) if (!process.env[name]) throw new Error(`Missing environment variable: ${name}`);
const source = process.env.SOURCE_API_URL.replace(/\/$/, "");
const supa = process.env.SUPABASE_URL.replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const appName = process.env.APP_NAME || "app2";
const bucket = process.env.SUPABASE_STORAGE_BUCKET || "uk49s-media";

async function json(url, options = {}) {
  const r = await fetch(url, options);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${url} returned ${r.status}: ${data.message || JSON.stringify(data)}`);
  return data;
}
async function supaRequest(path, options = {}) {
  const r = await fetch(`${supa}${path}`, { ...options, headers: {
    apikey: key, Authorization: `Bearer ${key}`, ...(options.headers || {}),
  }});
  const body = await r.text();
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${body}`);
  return body ? JSON.parse(body) : null;
}
async function saveRows(type, entries) {
  if (!entries.length) return;
  const rows = entries.map((payload) => ({ id: payload.id, app_name: appName, content_type: type, payload, created_at: payload.createdAt || payload.uploadedAt || new Date().toISOString() }));
  await supaRequest(`/rest/v1/uk49s_content?on_conflict=id`, { method: "POST", headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
}
async function copyImage(filename) {
  if (!filename) return;
  const from = `${source}/uploads/${appName}/${encodeURIComponent(filename)}`;
  const image = await fetch(from);
  if (!image.ok) throw new Error(`Could not download existing image ${filename} (${image.status})`);
  const contentType = image.headers.get("content-type") || "image/jpeg";
  const bytes = Buffer.from(await image.arrayBuffer());
  const path = `${appName}/${filename}`.split("/").map(encodeURIComponent).join("/");
  const uploaded = await fetch(`${supa}/storage/v1/object/${bucket}/${path}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": contentType, "x-upsert": "true" }, body: bytes });
  if (!uploaded.ok) throw new Error(`Could not migrate image ${filename}: ${uploaded.status} ${await uploaded.text()}`);
}

const login = await json(`${source}/api/${appName}/admin/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD }) });
const auth = { Authorization: `Bearer ${login.token}` };
const [posts, comments, proofs] = await Promise.all([
  json(`${source}/api/${appName}/admin/testimonials`, { headers: auth }),
  json(`${source}/api/${appName}/testimonials/moderation`, { headers: auth }),
  json(`${source}/api/${appName}/admin/winning-proofs`, { headers: auth }),
]);
for (const item of [...(posts.list || []), ...(proofs.list || [])]) if (item.filename) await copyImage(item.filename);
await saveRows("owner-post", posts.list || []);
await saveRows("community-comment", comments.list || []);
await saveRows("winning-proof", proofs.list || []);
console.log(`Migration complete for ${appName}: ${(posts.list || []).length} owner posts, ${(comments.list || []).length} visitor comments, ${(proofs.list || []).length} winning proofs.`);
