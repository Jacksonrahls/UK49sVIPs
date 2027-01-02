import { Router } from "express";
import { requireAuth } from "../auth.js";

export default function createTestimonialsRouter(store) {
  const router = Router();

  // Public community feed: existing owner-authored posts plus approved comments.
  router.get("/", async (req, res) => {
    const [posts, comments] = await Promise.all([
      store.getTestimonials(),
      store.getCommunityComments(),
    ]);
    const publishedPosts = posts.map((entry) => ({
      id: entry.id, name: entry.name, content: entry.content,
      url: entry.filename ? `/uploads/${store.appName}/${entry.filename}` : null,
      createdAt: entry.createdAt, kind: "owner-post", authorLabel: "UK49s VIP Team",
    }));
    const approvedComments = comments.filter((entry) => entry.status === "approved").map((entry) => ({
      id: entry.id, name: entry.name, content: entry.content,
      createdAt: entry.createdAt, kind: "community-comment",
    }));
    const list = [...publishedPosts, ...approvedComments].sort((a, b) =>
      new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    res.json({ success: true, list });
  });

  // Anyone can submit. All submissions are private until an admin approves them.
  router.post("/comments", async (req, res) => {
    const name = String(req.body?.name || "").trim().slice(0, 60);
    const content = String(req.body?.content || "").trim().slice(0, 2000);
    const email = String(req.body?.email || "").trim().slice(0, 160);
    if (!name || name.length < 2) return res.status(400).json({ success: false, message: "Please enter a name (at least 2 characters)." });
    if (!content || content.length < 2) return res.status(400).json({ success: false, message: "Please write a comment before submitting." });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ success: false, message: "Please enter a valid email address." });
    if (req.body?.website) return res.status(400).json({ success: false, message: "Unable to submit comment." });
    const entry = await store.submitCommunityComment({ name, content, email });
    res.status(201).json({ success: true, message: "Your comment has been submitted for review. It will appear after approval.", id: entry.id });
  });

  // Owner-only moderation endpoints reuse the existing admin JWT.
  router.get("/moderation", requireAuth, async (req, res) => {
    const list = await store.getCommunityComments();
    res.json({ success: true, list });
  });

  router.patch("/moderation/:id", requireAuth, async (req, res) => {
    const status = String(req.body?.status || "");
    if (!["approved", "rejected", "pending"].includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid moderation status." });
    }
    const entry = await store.moderateCommunityComment(req.params.id, status);
    if (!entry) return res.status(404).json({ success: false, message: "Comment not found." });
    res.json({ success: true, entry });
  });

  router.delete("/moderation/:id", requireAuth, async (req, res) => {
    const removed = await store.deleteCommunityComment(req.params.id);
    if (!removed) return res.status(404).json({ success: false, message: "Comment not found." });
    res.json({ success: true });
  });

  return router;
}
