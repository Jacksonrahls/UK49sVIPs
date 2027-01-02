// Supabase REST + Storage adapter. Uses the server-only service-role key;
// never expose this key in Vite/frontend environment variables.
const base = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
export const SUPABASE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "uk49s-media";
export const supabaseEnabled = Boolean(base && key);

function config() {
  if (!supabaseEnabled) throw new Error("Supabase is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  return { apikey: key, Authorization: `Bearer ${key}` };
}
async function request(path, options = {}) {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: { ...config(), ...(options.headers || {}) },
  });
  const raw = await response.text();
  let body;
  try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
  if (!response.ok) {
    const message = body?.message || body?.error || body?.hint || `Supabase request failed (${response.status})`;
    const error = new Error(message); error.status = response.status; throw error;
  }
  return body;
}
export async function listContent(appName, type) {
  const rows = await request(`/rest/v1/uk49s_content?select=payload&app_name=eq.${encodeURIComponent(appName)}&content_type=eq.${encodeURIComponent(type)}&order=created_at.desc`);
  return (rows || []).map((row) => row.payload);
}
export async function insertContent(appName, type, payload) {
  await request(`/rest/v1/uk49s_content`, {
    method: "POST", headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ id: payload.id, app_name: appName, content_type: type, payload, created_at: payload.createdAt || new Date().toISOString() }),
  });
  return payload;
}
export async function updateContent(appName, type, id, payload) {
  const rows = await request(`/rest/v1/uk49s_content?id=eq.${encodeURIComponent(id)}&app_name=eq.${encodeURIComponent(appName)}&content_type=eq.${encodeURIComponent(type)}&select=id`, {
    method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ payload }),
  });
  return rows?.length ? payload : null;
}
export async function deleteContent(appName, type, id) {
  const rows = await request(`/rest/v1/uk49s_content?id=eq.${encodeURIComponent(id)}&app_name=eq.${encodeURIComponent(appName)}&content_type=eq.${encodeURIComponent(type)}&select=payload`, { method: "DELETE", headers: { Prefer: "return=representation" } });
  return rows?.[0]?.payload || null;
}
export async function uploadMedia(appName, filename, buffer, contentType) {
  const objectPath = `${appName}/${filename}`;
  const response = await fetch(`${base}/storage/v1/object/${SUPABASE_BUCKET}/${objectPath.split('/').map(encodeURIComponent).join('/')}`, {
    method: "POST", headers: { ...config(), "Content-Type": contentType, "x-upsert": "true" }, body: buffer,
  });
  if (!response.ok) throw new Error(`Supabase image upload failed (${response.status}): ${await response.text()}`);
  return `${base}/storage/v1/object/public/${SUPABASE_BUCKET}/${objectPath.split('/').map(encodeURIComponent).join('/')}`;
}
export async function deleteMedia(appName, filename) {
  if (!filename) return;
  const objectPath = `${appName}/${filename}`;
  const response = await fetch(`${base}/storage/v1/object/${SUPABASE_BUCKET}/remove`, {
    method: "POST", headers: { ...config(), "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [objectPath] }),
  });
  if (!response.ok && response.status !== 404) throw new Error(`Supabase image deletion failed (${response.status}): ${await response.text()}`);
}
export function mediaUrl(appName, filename) {
  if (!filename) return null;
  return `${base}/storage/v1/object/public/${SUPABASE_BUCKET}/${`${appName}/${filename}`.split('/').map(encodeURIComponent).join('/')}`;
}
