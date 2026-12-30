/** Send a best-effort Telegram notification for an incoming website chat message.
 * Configure TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID on the backend only.
 */
export async function notifyTelegram({ appName, conversation, message, isNew = false }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return; // Telegram integration is optional.

  const text = [
    isNew ? "🆕 New website support conversation" : "💬 New website support message",
    `Website: ${appName}`,
    `Visitor: ${conversation.name || "Visitor"}`,
    `Conversation: ${conversation.id}`,
    "",
    message,
  ].join("\n");

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error(`[telegram] Notification failed (${response.status}): ${detail.slice(0, 500)}`);
    }
  } catch (error) {
    // Never fail or delay the customer chat because Telegram is unavailable.
    console.error("[telegram] Notification error:", error.message);
  }
}
