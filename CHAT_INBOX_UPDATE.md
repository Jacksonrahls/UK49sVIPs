# UK49s VIP Support Inbox update

This update is built on the supplied `UK49sVIP_Telegram_Two_Way_Replies.zip` source. The existing Telegram integration files and webhook implementation are retained unchanged.

## Included
- WhatsApp-style shared admin inbox with customer search, All/Unread/Open/Resolved filters, unread badges, conversation counts, message timestamps and responsive mobile layout.
- Customer first-contact form for name and email, with optional phone number.
- Customer details are saved with the conversation. The browser's existing persistent visitor ID and conversation ID are retained so returning customers on the same browser can reopen their previous thread without routine login or OTP.
- Admin-only private notes and an assigned-agent text field per conversation.
- Existing website chat endpoints and Telegram notification/reply integration retained; website and Telegram replies continue to use the same conversation records.
- Legacy conversations are supported; missing customer metadata is displayed safely.

## Deployment
1. Download and extract this ZIP.
2. Replace the contents of the existing GitHub repository with the contents of this ZIP (keep the same repository and `main` branch). Do not create a new Render service.
3. Commit the changes. Render should deploy the existing frontend and backend services from the same repository as before.
4. Keep the existing Render environment variables, persistent disk and Telegram webhook configuration unchanged. Do not regenerate Telegram credentials or change the webhook URL for this UI update.
5. Test a new customer chat, a returning customer on the same browser, a website admin reply, and a Telegram reply.

## Important notes
- This is a first build of the shared inbox. Customer recognition is browser-based: clearing browser storage or changing device/browser loses the saved local visitor key. Cross-device recovery and secure account recovery are not included yet; do not use email-only lookup to expose private chat history.
- Agent assignment is a saved text label, not a multi-agent permissions system. Private notes are visible only in the authenticated admin inbox API/UI.
- AI auto-replies are not activated in this build. They require a server-side OpenAI API key and a separate safety/escalation implementation. Never put an API key in frontend code or share it in chat.
- Chat records continue to use the project's existing JSON storage. Ensure the Render backend's persistent disk remains attached and mounted to the existing DATA_DIR, or conversation history may not survive service replacement/redeploy.
