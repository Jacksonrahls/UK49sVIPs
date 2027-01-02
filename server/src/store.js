import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import { BASE_APP } from "./apps.js";
import { supabaseEnabled, listContent, insertContent, updateContent, deleteContent, uploadMedia, deleteMedia, mediaUrl } from "./supabase.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORAGE_ROOT = process.env.RENDER ? path.join(__dirname, "..", "storage") : path.join(__dirname, "..", "storage");
// Production defaults deliberately point inside the Render persistent-disk mount.
const DATA_DIR = process.env.DATA_DIR || path.join(STORAGE_ROOT, "data");
const RESULTS_FILE = path.join(DATA_DIR, "results.json");
export const UPLOADS_ROOT = process.env.UPLOADS_DIR || path.join(STORAGE_ROOT, "uploads");
export const MAX_WINNING_PROOFS = 15;
export const MAX_TESTIMONIALS = 10;

const DEFAULT_RESULTS = {
  updatedAt: null,
  source: null,
  draws: {},
};

const DEFAULT_SETTINGS = {
  whatsappNumber: "",
  whatsappMessage: "Hi! I'd like today's UK49s results.",
  manualOverride: false,

  // Site-wide config, editable from /admin/site.
  siteName: "UK49s",
  tagline: "Fixed Numbers, live results & how-to-play guides.",
  contactEmail: "",
  supportPhone: "",
  social: {
    facebook: "",
    twitter: "",
    instagram: "",
    telegram: "",
  },
  footerDisclaimer:
    "This site is for informational and entertainment purposes only. We are not affiliated with the official UK 49s lottery operator. Results are provided as-is with no guarantee of accuracy. Please gamble responsibly and only where legally permitted. 18+.",
  seoDescription: "Latest UK49s Brunchtime, Lunchtime, Drivetime and Teatime results, updated 4 times a day.",
};

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function ensureParentDir(file) {
  await fs.mkdir(path.dirname(file), { recursive: true });
}

async function readJson(file, fallback) {
  try {
    const raw = await fs.readFile(file, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    if (err.code === "ENOENT") {
      await ensureParentDir(file);
      await fs.writeFile(file, JSON.stringify(fallback, null, 2));
      return fallback;
    }
    throw err;
  }
}

async function writeJson(file, data) {
  await ensureParentDir(file);
  // Write a complete temporary file first, then atomically replace the live
  // JSON file. This prevents interrupted writes from leaving truncated data.
  const tempFile = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(tempFile, JSON.stringify(data, null, 2), { flag: "wx" });
    await fs.rename(tempFile, file);
  } catch (error) {
    await fs.unlink(tempFile).catch(() => {});
    throw error;
  }
}

// Serialize each read-modify-write transaction. Atomic rename alone is not
// enough: two simultaneous requests could otherwise read the same old list
// and the later write would silently erase the earlier request.
const mutationQueues = new Map();
function withFileMutationLock(file, task) {
  const previous = mutationQueues.get(file) || Promise.resolve();
  const current = previous.then(task, task);
  mutationQueues.set(file, current.catch(() => {}));
  return current;
}

// ---- Shared results (identical across apps) ----
export async function getResults() {
  return readJson(RESULTS_FILE, DEFAULT_RESULTS);
}

export async function saveResults(draws, source) {
  const next = {
    updatedAt: new Date().toISOString(),
    source,
    draws,
  };
  await writeJson(RESULTS_FILE, next);
  return next;
}

export async function setManualResults(draws) {
  const next = {
    updatedAt: new Date().toISOString(),
    source: "manual",
    draws,
  };
  await writeJson(RESULTS_FILE, next);
  return next;
}

// One-time migration into app-named folders. Before namespacing, per-app data
// lived in flat files (settings.json, then <base>-settings.json) and images in
// a shared uploads/ dir — all effectively belonging to the base app. Move them
// into data/<base>/ and uploads/<base>/ so each app owns a folder of its own.
export async function migrateLegacyData() {
  // If production storage is mounted on a persistent disk, seed it once from
  // the data and uploads shipped with the repository. fs.cp with force:false
  // preserves anything already present on the persistent volume.
  const bundledDataDir = path.join(__dirname, "..", "data");
  const bundledUploadsDir = path.join(__dirname, "..", "uploads");
  if (path.resolve(DATA_DIR) !== path.resolve(bundledDataDir)) {
    await fs.cp(bundledDataDir, DATA_DIR, { recursive: true, force: false, errorOnExist: false }).catch((err) => {
      if (err.code !== "ENOENT") throw err;
    });
  }
  if (path.resolve(UPLOADS_ROOT) !== path.resolve(bundledUploadsDir)) {
    await fs.cp(bundledUploadsDir, UPLOADS_ROOT, { recursive: true, force: false, errorOnExist: false }).catch((err) => {
      if (err.code !== "ENOENT") throw err;
    });
  }

  const baseDataDir = path.join(DATA_DIR, BASE_APP);
  const baseUploadsDir = path.join(UPLOADS_ROOT, BASE_APP);

  const dataNames = ["settings", "fixed-numbers", "winning-proofs", "testimonials"];
  for (const name of dataNames) {
    const target = path.join(baseDataDir, `${name}.json`);
    if (await exists(target)) continue;
    for (const src of [
      path.join(DATA_DIR, `${BASE_APP}-${name}.json`),
      path.join(DATA_DIR, `${name}.json`),
    ]) {
      if (await exists(src)) {
        await fs.mkdir(baseDataDir, { recursive: true });
        await fs.rename(src, target);
        break;
      }
    }
  }

  let flatUploads = [];
  try {
    flatUploads = (await fs.readdir(UPLOADS_ROOT, { withFileTypes: true }))
      .filter((e) => e.isFile())
      .map((e) => e.name);
  } catch {
    // no uploads dir yet
  }
  if (flatUploads.length) {
    await fs.mkdir(baseUploadsDir, { recursive: true });
    for (const name of flatUploads) {
      await fs.rename(path.join(UPLOADS_ROOT, name), path.join(baseUploadsDir, name)).catch(() => {});
    }
  }
}

// ===== Per-app store factory =====

export function createAppStore(appName) {
  const appDataDir = path.join(DATA_DIR, appName);
  const appUploadsDir = path.join(UPLOADS_ROOT, appName);

  const SETTINGS_FILE = path.join(appDataDir, "settings.json");
  const FIXED_NUMBERS_FILE = path.join(appDataDir, "fixed-numbers.json");
  const WINNING_PROOFS_FILE = path.join(appDataDir, "winning-proofs.json");
  const TESTIMONIALS_FILE = path.join(appDataDir, "testimonials.json");
  const COMMUNITY_COMMENTS_FILE = path.join(appDataDir, "community-comments.json");

  async function getSettings() {
    const stored = await readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
    // Backfill any new default fields that predate this install's settings file.
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      social: { ...DEFAULT_SETTINGS.social, ...(stored.social || {}) },
    };
  }

  async function saveSettings(partial) {
    return withFileMutationLock(SETTINGS_FILE, async () => {
    const current = await getSettings();
    const next = {
      ...current,
      ...partial,
      social: { ...current.social, ...(partial.social || {}) },
    };
    await writeJson(SETTINGS_FILE, next);
    return next;
    });
  }

  // Fixed Numbers: passcode-gated content. Each entry is a 5-digit passcode
  // mapped to admin-set numbers; only active entries unlock for visitors.
  async function getFixedNumbers() {
    return readJson(FIXED_NUMBERS_FILE, []);
  }

  async function createFixedNumber({ passcode, numbers, label }) {
    return withFileMutationLock(FIXED_NUMBERS_FILE, async () => {
    const list = await getFixedNumbers();
    const entry = {
      id: randomUUID(),
      passcode,
      numbers,
      label: label || "",
      active: true,
      createdAt: new Date().toISOString(),
    };
    const next = [entry, ...list];
    await writeJson(FIXED_NUMBERS_FILE, next);
    return entry;
    });
  }

  async function updateFixedNumber(id, partial) {
    return withFileMutationLock(FIXED_NUMBERS_FILE, async () => {
    const list = await getFixedNumbers();
    const idx = list.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    const updated = { ...list[idx], ...partial };
    list[idx] = updated;
    await writeJson(FIXED_NUMBERS_FILE, list);
    return updated;
    });
  }

  async function deleteFixedNumber(id) {
    return withFileMutationLock(FIXED_NUMBERS_FILE, async () => {
    const list = await getFixedNumbers();
    const next = list.filter((e) => e.id !== id);
    await writeJson(FIXED_NUMBERS_FILE, next);
    return next;
    });
  }

  async function findActiveFixedNumberByPasscode(passcode) {
    const list = await getFixedNumbers();
    return list.find((e) => e.passcode === passcode && e.active) || null;
  }

  // Supabase-backed community content and winning proofs. When Supabase is
  // configured, these records and their images survive Render restarts.
  function requireSupabase() {
    if (!supabaseEnabled) throw new Error("Persistent storage is unavailable: configure Supabase on the backend.");
  }

  async function getWinningProofs() {
    requireSupabase();
    return listContent(appName, "winning-proof");
  }

  async function addWinningProof({ filename, caption, buffer, contentType }) {
    requireSupabase();
    const list = await getWinningProofs();
    if (list.length >= MAX_WINNING_PROOFS) {
      const error = new Error(`Maximum of ${MAX_WINNING_PROOFS} winning proofs reached.`);
      error.code = "WINNING_PROOFS_LIMIT";
      throw error;
    }
    const entry = { id: randomUUID(), filename, caption: caption || "", uploadedAt: new Date().toISOString() };
    if (buffer) await uploadMedia(appName, filename, buffer, contentType || "application/octet-stream");
    try { await insertContent(appName, "winning-proof", entry); }
    catch (error) { if (buffer) await deleteMedia(appName, filename).catch(() => {}); throw error; }
    return entry;
  }

  async function deleteWinningProof(id) {
    requireSupabase();
    const removed = await deleteContent(appName, "winning-proof", id);
    if (removed?.filename) await deleteMedia(appName, removed.filename);
    return { removed, list: await getWinningProofs() };
  }

  async function getTestimonials() {
    requireSupabase();
    return listContent(appName, "owner-post");
  }

  async function createTestimonial({ name, content, filename, buffer, contentType }) {
    requireSupabase();
    const entry = { id: randomUUID(), name, content, filename: filename || "", createdAt: new Date().toISOString() };
    if (buffer && filename) await uploadMedia(appName, filename, buffer, contentType || "application/octet-stream");
    try { await insertContent(appName, "owner-post", entry); }
    catch (error) { if (filename) await deleteMedia(appName, filename).catch(() => {}); throw error; }
    return entry;
  }

  async function updateTestimonial(id, partial) {
    requireSupabase();
    const list = await getTestimonials();
    const existing = list.find((entry) => entry.id === id);
    if (!existing) return null;
    const updated = { ...existing, ...partial };
    const saved = await updateContent(appName, "owner-post", id, updated);
    if (saved && existing.filename && updated.filename && existing.filename !== updated.filename) {
      await deleteMedia(appName, existing.filename);
    }
    return saved;
  }

  async function deleteTestimonial(id) {
    requireSupabase();
    const removed = await deleteContent(appName, "owner-post", id);
    if (removed?.filename) await deleteMedia(appName, removed.filename);
    return { removed, list: await getTestimonials() };
  }

  async function getCommunityComments() {
    requireSupabase();
    return listContent(appName, "community-comment");
  }

  async function submitCommunityComment({ name, content, email = "" }) {
    requireSupabase();
    const entry = { id: randomUUID(), name, content, email, status: "pending", createdAt: new Date().toISOString() };
    await insertContent(appName, "community-comment", entry);
    return entry;
  }

  async function moderateCommunityComment(id, status) {
    requireSupabase();
    const list = await getCommunityComments();
    const existing = list.find((entry) => entry.id === id);
    if (!existing) return null;
    return updateContent(appName, "community-comment", id, { ...existing, status, moderatedAt: new Date().toISOString() });
  }

  async function deleteCommunityComment(id) {
    requireSupabase();
    return deleteContent(appName, "community-comment", id);
  }

  function getMediaUrl(filename) { return mediaUrl(appName, filename); }
  async function uploadImage(filename, buffer, contentType) {
    requireSupabase();
    return uploadMedia(appName, filename, buffer, contentType);
  }
  async function removeImage(filename) {
    requireSupabase();
    return deleteMedia(appName, filename);
  }

  return {
    appName,
    uploadsDir: appUploadsDir,
    getMediaUrl,
    uploadImage,
    removeImage,
    getSettings,
    saveSettings,
    getFixedNumbers,
    createFixedNumber,
    updateFixedNumber,
    deleteFixedNumber,
    findActiveFixedNumberByPasscode,
    getWinningProofs,
    addWinningProof,
    deleteWinningProof,
    getTestimonials,
    createTestimonial,
    updateTestimonial,
    deleteTestimonial,
    getCommunityComments,
    submitCommunityComment,
    moderateCommunityComment,
    deleteCommunityComment,
  };
}

