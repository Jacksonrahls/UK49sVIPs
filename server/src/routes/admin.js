import { Router } from "express";
import multer from "multer";
import { randomUUID } from "crypto";
import { issueToken, requireAuth } from "../auth.js";
import {
  setManualResults,
  MAX_WINNING_PROOFS,
  MAX_TESTIMONIALS,
} from "../store.js";
import { scrapeResults } from "../scraper.js";

const EXT_BY_MIME = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const PASSCODE_PATTERN = /^\d{5}$/;

export default async function createAdminRouter(store) {
  const { appName } = store;

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => cb(null, Boolean(EXT_BY_MIME[file.mimetype])),
  });

  const {
    getSettings,
    saveSettings,
    getFixedNumbers,
    createFixedNumber,
    updateFixedNumber,
    deleteFixedNumber,
    getWinningProofs,
    addWinningProof,
    deleteWinningProof,
    getTestimonials,
    createTestimonial,
    updateTestimonial,
    deleteTestimonial,
    uploadImage,
    removeImage,
    getMediaUrl,
  } = store;

  const router = Router();

  router.post("/login", (req, res) => {
    const { username, password } = req.body || {};
    const submittedUsername = typeof username === "string" ? username.trim() : "";
    // Per-app admin logins (e.g. ADMIN_USERNAME_APP1), falling back to the
    // shared ADMIN_USERNAME / ADMIN_PASSWORD values for backward compatibility.
    const envKey = appName.toUpperCase();
    const validUser = process.env[`ADMIN_USERNAME_${envKey}`] || process.env.ADMIN_USERNAME || "jackson";
    const validPass = process.env[`ADMIN_PASSWORD_${envKey}`] || process.env.ADMIN_PASSWORD || "jackson";

    if (submittedUsername === String(validUser).trim() && password === validPass) {
      return res.json({ success: true, token: issueToken(submittedUsername) });
    }
    res.status(401).json({ success: false, message: "Invalid username or password" });
  });

  router.get("/settings", requireAuth, async (req, res) => {
    const settings = await getSettings();
    res.json({ success: true, settings });
  });

  const STRING_FIELDS = [
    "whatsappNumber",
    "whatsappMessage",
    "siteName",
    "tagline",
    "contactEmail",
    "supportPhone",
    "footerDisclaimer",
    "seoDescription",
  ];

  router.put("/settings", requireAuth, async (req, res) => {
    const body = req.body || {};
    const update = {};

    for (const field of STRING_FIELDS) {
      if (body[field] !== undefined) update[field] = String(body[field]).trim();
    }
    if (body.manualOverride !== undefined) update.manualOverride = Boolean(body.manualOverride);
    if (body.social && typeof body.social === "object") {
      update.social = {};
      for (const key of ["facebook", "twitter", "instagram", "telegram"]) {
        if (body.social[key] !== undefined) update.social[key] = String(body.social[key]).trim();
      }
    }

    const settings = await saveSettings(update);
    res.json({ success: true, settings });
  });

  router.put("/results", requireAuth, async (req, res) => {
    const { draws } = req.body || {};
    if (!draws || typeof draws !== "object") {
      return res.status(400).json({ success: false, message: "draws object is required" });
    }
    const results = await setManualResults(draws);
    res.json({ success: true, ...results });
  });

  router.post("/scrape-now", requireAuth, async (req, res) => {
    const settings = await getSettings();
    if (settings.manualOverride) {
      return res.json({ success: true, result: { skipped: true, reason: "manual-override" } });
    }
    try {
      const result = await scrapeResults();
      res.json({ success: true, result });
    } catch (err) {
      res.status(502).json({ success: false, message: err.message });
    }
  });

  router.get("/fixed-numbers", requireAuth, async (req, res) => {
    const list = await getFixedNumbers();
    res.json({ success: true, list });
  });

  router.post("/fixed-numbers", requireAuth, async (req, res) => {
    const { passcode, numbers, label } = req.body || {};
    if (!PASSCODE_PATTERN.test(String(passcode || ""))) {
      return res.status(400).json({ success: false, message: "Passcode must be exactly 5 digits." });
    }
    if (!numbers || !String(numbers).trim()) {
      return res.status(400).json({ success: false, message: "Numbers are required." });
    }
    const list = await getFixedNumbers();
    if (list.some((e) => e.passcode === passcode)) {
      return res.status(409).json({ success: false, message: "That passcode is already in use." });
    }

    const entry = await createFixedNumber({
      passcode: String(passcode),
      numbers: String(numbers).trim(),
      label: label ? String(label).trim() : "",
    });
    res.status(201).json({ success: true, entry });
  });

  router.put("/fixed-numbers/:id", requireAuth, async (req, res) => {
    const { passcode, numbers, label, active } = req.body || {};
    const update = {};
    if (passcode !== undefined) {
      if (!PASSCODE_PATTERN.test(String(passcode))) {
        return res.status(400).json({ success: false, message: "Passcode must be exactly 5 digits." });
      }
      update.passcode = String(passcode);
    }
    if (numbers !== undefined) update.numbers = String(numbers).trim();
    if (label !== undefined) update.label = String(label).trim();
    if (active !== undefined) update.active = Boolean(active);

    const entry = await updateFixedNumber(req.params.id, update);
    if (!entry) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, entry });
  });

  router.delete("/fixed-numbers/:id", requireAuth, async (req, res) => {
    const list = await deleteFixedNumber(req.params.id);
    res.json({ success: true, list });
  });

  // ===== Winning proofs =====

  router.get("/winning-proofs", requireAuth, async (req, res) => {
    const list = await getWinningProofs();
    res.json({
      success: true,
      list: list.map((entry) => ({ ...entry, url: getMediaUrl(entry.filename) })),
    });
  });

  router.post("/winning-proofs", requireAuth, upload.single("image"), async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "An image file is required (jpeg, png or webp, max 5MB)." });
    }

    const filename = `${randomUUID()}${EXT_BY_MIME[req.file.mimetype]}`;
    try {
      const entry = await addWinningProof({
        filename, buffer: req.file.buffer, contentType: req.file.mimetype,
        caption: req.body?.caption,
      });
      res.status(201).json({ success: true, entry: { ...entry, url: getMediaUrl(entry.filename) } });
    } catch (error) {
      if (error.code === "WINNING_PROOFS_LIMIT") {
        return res.status(409).json({ success: false, message: `Maximum of ${MAX_WINNING_PROOFS} winning proofs reached — delete one before adding another.` });
      }
      throw error;
    }
  });

  router.delete("/winning-proofs/:id", requireAuth, async (req, res) => {
    const { list } = await deleteWinningProof(req.params.id);
    res.json({ success: true, list });
  });

  router.get("/testimonials", requireAuth, async (req, res) => {
    const list = await getTestimonials();
    res.json({
      success: true,
      list: list.map((entry) => ({
        ...entry,
        url: getMediaUrl(entry.filename),
      })),
    });
  });

  router.post("/testimonials", requireAuth, upload.single("image"), async (req, res) => {
    const name = String(req.body?.name || "").trim();
    const content = String(req.body?.content || "").trim();

    const fail = (status, message) => {
      // Memory uploads need no local-file cleanup.
      return res.status(status).json({ success: false, message });
    };

    if (!name) return fail(400, "Name is required.");
    if (!content) return fail(400, "Testimonial content is required.");

    const list = await getTestimonials();
    if (list.length >= MAX_TESTIMONIALS) {
      return fail(409, `Maximum of ${MAX_TESTIMONIALS} testimonials — delete one before adding another.`);
    }

    const filename = req.file ? `${randomUUID()}${EXT_BY_MIME[req.file.mimetype]}` : "";
    const entry = await createTestimonial({ name, content, filename, buffer: req.file?.buffer, contentType: req.file?.mimetype });
    res.status(201).json({
      success: true,
      entry: { ...entry, url: getMediaUrl(entry.filename) },
    });
  });

  router.put("/testimonials/:id", requireAuth, upload.single("image"), async (req, res) => {
    const existing = (await getTestimonials()).find((e) => e.id === req.params.id);
    if (!existing) {
      // Memory upload needs no local-file cleanup.
      return res.status(404).json({ success: false, message: "Not found" });
    }

    const update = {};
    if (req.body?.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name) {
        // Memory upload needs no local-file cleanup.
        return res.status(400).json({ success: false, message: "Name is required." });
      }
      update.name = name;
    }
    if (req.body?.content !== undefined) {
      const content = String(req.body.content).trim();
      if (!content) {
        // Memory upload needs no local-file cleanup.
        return res.status(400).json({ success: false, message: "Testimonial content is required." });
      }
      update.content = content;
    }
    if (req.file) {
      const filename = `${randomUUID()}${EXT_BY_MIME[req.file.mimetype]}`;
      await uploadImage(filename, req.file.buffer, req.file.mimetype);
      update.filename = filename;
    }

    const entry = await updateTestimonial(req.params.id, update);

    // Remove the old image only after the update succeeded, and only if replaced.
    res.json({ success: true, entry: { ...entry, url: getMediaUrl(entry.filename) } });
  });

  router.delete("/testimonials/:id", requireAuth, async (req, res) => {
    const { removed, list } = await deleteTestimonial(req.params.id);
    if (removed) {
      await removeImage(removed.filename).catch(() => {});
    }
    res.json({ success: true, list });
  });

  return router;
}

