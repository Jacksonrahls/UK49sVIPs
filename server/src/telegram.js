import { Router } from "express";
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { fileURLToPath } from "url";
import { APPS } from "./apps.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataRoot = process.env.DATA_DIR || path.join(here, "..", "data");
const api = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

async function telegramRequest(method, token, body) {
  const response = await fetch(api(token, method), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error(result.description || `Telegram ${method} failed (${response.status})`);
  return result.result;
}

/** Notify the site owner and attach a one-tap Reply button. */
export async function notifyTelegram({ appName, conversation, message, isNew = false }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  const text = [
    isNew ? "🆕 New website support conversation" : "💬 New website support message",
    `Website: ${appName}`,
    `Visitor: ${conversation.name || "Visitor"}`,
    `Conversation: ${conversation.id}`,
    "",
    message,
  ].join("\n");
  try {
    await telegramRequest("sendMessage", token, {
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[{ text: "↩️ Reply to visitor", callback_data: `reply:${appName}:${conversation.id}` }]] },
    });
  } catch (error) {
    console.error("[telegram] Notification error:", error.message);
  }
}

async function readChats(appName) {
  const file = path.join(dataRoot, appName, "chats.json");
  try { return { file, chats: JSON.parse(await fs.readFile(file, "utf8")) }; }
  catch (error) { if (error.code === "ENOENT") return { file, chats: [] }; throw error; }
}

/** Telegram webhook: only the configured owner can reply to site conversations. */
export function createTelegramWebhookRouter() {
  const router = Router();
  router.post("/webhook", async (req, res) => {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const ownerChatId = String(process.env.TELEGRAM_CHAT_ID || "");
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET || "";
    if (!token || !ownerChatId || !secret || req.get("x-telegram-bot-api-secret-token") !== secret) {
      return res.sendStatus(403);
    }
    // Acknowledge Telegram promptly; process the update below.
    res.sendStatus(200);
    try {
      const update = req.body || {};
      if (update.callback_query) {
        const query = update.callback_query;
        if (String(query.message?.chat?.id) !== ownerChatId || String(query.from?.id) !== ownerChatId) return;
        const match = /^reply:(app1|app2):([\w-]+)$/.exec(String(query.data || ""));
        if (!match) return;
        const [, appName, conversationId] = match;
        const { chats } = await readChats(appName);
        const conversation = chats.find((item) => item.id === conversationId && item.status !== "closed");
        if (!conversation) {
          await telegramRequest("answerCallbackQuery", token, { callback_query_id: query.id, text: "Conversation not found or closed." });
          return;
        }
        await telegramRequest("answerCallbackQuery", token, { callback_query_id: query.id, text: "Type your reply below." });
        await telegramRequest("sendMessage", token, {
          chat_id: ownerChatId,
          text: `UK49S_REPLY|${appName}|${conversationId}\nReply to ${conversation.name || "Visitor"} (send your reply as a response to this message).`,
          reply_markup: { force_reply: true, selective: true },
        });
        return;
      }

      const message = update.message;
      if (!message || String(message.chat?.id) !== ownerChatId || String(message.from?.id) !== ownerChatId || !message.text) return;
      const marker = message.reply_to_message?.text || "";
      const match = /^UK49S_REPLY\|(app1|app2)\|([\w-]+)/.exec(marker);
      if (!match) return;
      const [, appName, conversationId] = match;
      const reply = String(message.text).trim().slice(0, 2000);
      if (!reply || reply.startsWith("/")) return;
      const { file, chats } = await readChats(appName);
      const conversation = chats.find((item) => item.id === conversationId);
      if (!conversation || conversation.status === "closed") {
        await telegramRequest("sendMessage", token, { chat_id: ownerChatId, text: "This conversation is no longer available or has been closed." });
        return;
      }
      const now = new Date().toISOString();
      conversation.messages.push({ id: randomUUID(), sender: "admin", text: reply, createdAt: now });
      conversation.updatedAt = now;
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(chats, null, 2));
      await telegramRequest("sendMessage", token, { chat_id: ownerChatId, text: `✅ Reply sent to ${conversation.name || "Visitor"}.` });
    } catch (error) {
      console.error("[telegram] Webhook error:", error.message);
    }
  });
  return router;
}
