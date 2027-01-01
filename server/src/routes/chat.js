import { Router } from "express";
import { promises as fs } from "fs";
import multer from "multer";
import path from "path";
import { randomUUID } from "crypto";
import { fileURLToPath } from "url";
import { requireAuth } from "../auth.js";
import { notifyTelegram } from "../telegram.js";

export default function createChatRouter(appName) {
  const router = Router();
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dataRoot = process.env.DATA_DIR || path.join(here, "..", "..", "data");
  const file = path.join(dataRoot, appName, "chats.json");
  async function read() {
    try { return JSON.parse(await fs.readFile(file, "utf8")); }
    catch (e) { if (e.code === "ENOENT") return []; throw e; }
  }
  async function write(data) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(data, null, 2));
  }
  const clean = (s) => String(s || "").trim().slice(0, 2000);
  const uploadDir = path.join(process.env.UPLOADS_DIR || path.join(here, "..", "..", "uploads"), appName, "chat");
  const storage = multer.diskStorage({
    destination: async (_req, _file, cb) => { try { await fs.mkdir(uploadDir, { recursive: true }); cb(null, uploadDir); } catch (e) { cb(e); } },
    filename: (_req, file, cb) => cb(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
  });
  const imageUpload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    cb(allowed.includes(file.mimetype) ? null : new Error("Please upload a JPG, PNG, WEBP or GIF image."), allowed.includes(file.mimetype));
  }});

  // Visitor creates/reuses a conversation using a browser-generated visitorId.
  router.post("/conversations", async (req, res) => {
    const visitorId = clean(req.body?.visitorId).slice(0, 100);
    const message = clean(req.body?.message);
    const name = clean(req.body?.name).slice(0, 80) || "Visitor";
    const email = clean(req.body?.email).slice(0, 160);
    const phone = clean(req.body?.phone).slice(0, 40);
    if (!visitorId || !message) return res.status(400).json({ success: false, message: "A message is required." });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ success: false, message: "Please enter a valid email address." });
    const chats = await read();
    let chat = chats.find((c) => c.visitorId === visitorId && c.status !== "closed");
    const isNew = !chat;
    const now = new Date().toISOString();
    if (!chat) {
      chat = { id: randomUUID(), visitorId, name, customer: { name, email, phone }, status: "open", unread: 0, notes: "", assignedTo: "", createdAt: now, updatedAt: now, messages: [] };
      chats.unshift(chat);
    }
    if (!chat.customer) chat.customer = { name: chat.name || name, email: "", phone: "" };
    chat.messages.push({ id: randomUUID(), sender: "visitor", text: message, createdAt: now });
    chat.unread = (chat.unread || 0) + 1;
    chat.updatedAt = now;
    await write(chats);
    void notifyTelegram({ appName, conversation: chat, message, isNew });
    res.status(201).json({ success: true, conversation: chat, conversion: chat });
  });

  router.get("/conversations/:id", async (req, res) => {
    const visitorId = clean(req.query.visitorId).slice(0, 100);
    const chat = (await read()).find((c) => c.id === req.params.id && c.visitorId === visitorId);
    if (!chat) return res.status(404).json({ success: false, message: "Conversation not found." });
    res.json({ success: true, conversation: chat, conversion: chat });
  });

  router.post("/conversations/:id/messages", async (req, res) => {
    const visitorId = clean(req.body?.visitorId).slice(0, 100);
    const message = clean(req.body?.message);
    if (!message) return res.status(400).json({ success: false, message: "Message cannot be empty." });
    const chats = await read();
    const chat = chats.find((c) => c.id === req.params.id && c.visitorId === visitorId && c.status !== "closed");
    if (!chat) return res.status(404).json({ success: false, message: "Conversation not found or closed." });
    const now = new Date().toISOString();
    chat.messages.push({ id: randomUUID(), sender: "visitor", text: message, createdAt: now });
    chat.unread = (chat.unread || 0) + 1;
    chat.updatedAt = now;
    await write(chats);
    void notifyTelegram({ appName, conversation: chat, message, isNew: false });
    res.status(201).json({ success: true, conversation: chat, conversion: chat });
  });

  // Visitor image attachment. The same conversation ownership check as text messages applies.
  router.post("/conversations/:id/attachments", imageUpload.single("image"), async (req, res) => {
    const visitorId = clean(req.body?.visitorId).slice(0, 100);
    const chats = await read();
    const chat = chats.find((c) => c.id === req.params.id && c.visitorId === visitorId && c.status !== "closed");
    if (!chat) { if (req.file) await fs.unlink(req.file.path).catch(() => {}); return res.status(404).json({ success: false, message: "Conversation not found or closed." }); }
    if (!req.file) return res.status(400).json({ success: false, message: "Choose an image to upload." });
    const now = new Date().toISOString();
    const message = clean(req.body?.message);
    chat.messages.push({ id: randomUUID(), sender: "visitor", text: message, attachment: { url: `/uploads/${appName}/chat/${req.file.filename}`, name: req.file.originalname.slice(0, 180), mimeType: req.file.mimetype, size: req.file.size }, createdAt: now });
    chat.unread = (chat.unread || 0) + 1; chat.updatedAt = now; await write(chats);
    void notifyTelegram({ appName, conversation: chat, message: message || `Image attachment: ${req.file.originalname}`, isNew: false });
    res.status(201).json({ success: true, conversation: chat, conversion: chat });
  });

  // Admin image attachment.
  router.post("/admin/conversations/:id/attachments", requireAuth, imageUpload.single("image"), async (req, res) => {
    const chats = await read(); const chat = chats.find((c) => c.id === req.params.id);
    if (!chat) { if (req.file) await fs.unlink(req.file.path).catch(() => {}); return res.status(404).json({ success: false, message: "Conversation not found." }); }
    if (!req.file) return res.status(400).json({ success: false, message: "Choose an image to upload." });
    const now = new Date().toISOString(); const message = clean(req.body?.message);
    chat.messages.push({ id: randomUUID(), sender: "admin", text: message, attachment: { url: `/uploads/${appName}/chat/${req.file.filename}`, name: req.file.originalname.slice(0, 180), mimeType: req.file.mimetype, size: req.file.size }, createdAt: now });
    chat.updatedAt = now; await write(chats); res.status(201).json({ success: true, conversation: chat, conversion: chat });
  });

  router.get("/admin/conversations", requireAuth, async (_req, res) => {
    const chats = await read();
    res.json({ success: true, conversations: chats.map(c => ({ ...c, unread: c.unread || 0, customer: c.customer || { name: c.name || "Visitor", email: "", phone: "" } })) });
  });
  router.post("/admin/conversations/:id/messages", requireAuth, async (req, res) => {
    const message = clean(req.body?.message);
    if (!message) return res.status(400).json({ success: false, message: "Reply cannot be empty." });
    const chats = await read();
    const chat = chats.find((c) => c.id === req.params.id);
    if (!chat) return res.status(404).json({ success: false, message: "Conversation not found." });
    const now = new Date().toISOString();
    chat.messages.push({ id: randomUUID(), sender: "admin", text: message, createdAt: now });
    chat.updatedAt = now;
    await write(chats);
    res.json({ success: true, conversation: chat, conversion: chat });
  });
  router.patch("/admin/conversations/:id", requireAuth, async (req, res) => {
    const chats = await read();
    const chat = chats.find((c) => c.id === req.params.id);
    if (!chat) return res.status(404).json({ success: false, message: "Conversation not found." });
    if (typeof req.body?.notes === "string") chat.notes = clean(req.body.notes).slice(0, 2000);
    if (typeof req.body?.assignedTo === "string") chat.assignedTo = clean(req.body.assignedTo).slice(0, 80);
    if (req.body?.markRead === true) chat.unread = 0;
    if (req.body?.status === undefined && req.body?.notes === undefined && req.body?.assignedTo === undefined && req.body?.markRead !== true) return res.status(400).json({ success: false, message: "No valid update supplied." });
    if (req.body?.status !== undefined && !["open", "closed"].includes(req.body.status)) return res.status(400).json({ success: false, message: "Invalid status." });
    if (req.body?.status !== undefined) chat.status = req.body.status;
    chat.updatedAt = new Date().toISOString();
    await write(chats);
    res.json({ success: true, conversation: chat, conversion: chat });
  });
  return router;
}
