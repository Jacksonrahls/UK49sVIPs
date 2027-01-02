import { useEffect, useState } from "react";
import { api, assetUrl } from "../api";

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "U";
}

export default function TestimonialsPage() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [content, setContent] = useState("");
  const [website, setWebsite] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState("");

  async function load() {
    try { setPosts(await api.getTestimonials()); }
    catch { setError("The community feed is temporarily unavailable. Please try again shortly."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, []);

  async function submit(e) {
    e.preventDefault(); setError(""); setNotice(null);
    setSending(true);
    try {
      const result = await api.submitCommunityComment({ name, email, content, website });
      setNotice(result.message || "Your comment has been submitted for review.");
      setName(""); setEmail(""); setContent(""); setWebsite("");
    } catch (err) { setError(err.message || "Your comment could not be submitted."); }
    finally { setSending(false); }
  }

  return (
    <div className="page content-page community-page">
      <section className="community-hero">
        <span className="community-eyebrow">UK49s VIP COMMUNITY</span>
        <h1>Community Hub</h1>
        <p>Share your experience, encourage fellow members and join the conversation.</p>
        <div className="community-hero__stats"><span>💬 Open conversation</span><span>✓ Every comment reviewed</span></div>
      </section>

      <div className="community-layout">
        <section className="community-feed">
          <div className="community-section-heading"><div><span className="community-eyebrow">THE CONVERSATION</span><h2>Community updates</h2></div><span className="community-live">● Latest posts</span></div>
          {loading ? <p className="community-empty">Loading community posts…</p> : posts.length === 0 ? <div className="community-empty">No posts yet. Be the first to start the conversation.</div> : (
            <div className="community-post-list">
              {posts.map((post) => (
                <article className="community-post" key={`${post.kind}-${post.id}`}>
                  <div className="community-avatar">{initials(post.name)}</div>
                  <div className="community-post__main">
                    <div className="community-post__meta"><strong>{post.name}</strong>{post.kind === "owner-post" && <span className="community-owner-badge">OFFICIAL</span>}<time>{post.createdAt ? new Date(post.createdAt).toLocaleString() : ""}</time></div>
                    <p>{post.content}</p>
                    {post.url && <img className="community-post__image" src={assetUrl(post.url)} alt="Community post" />}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <aside className="community-compose-wrap">
          <section className="community-compose">
            <span className="community-eyebrow">HAVE YOUR SAY</span>
            <h2>Leave a comment</h2>
            <p className="community-form-intro">Your comment will be sent to the community moderator first. It only becomes public after approval.</p>
            {notice && <div className="community-alert community-alert--success">{notice}</div>}
            {error && <div className="community-alert community-alert--error">{error}</div>}
            <form className="community-form" onSubmit={submit}>
              <label>Your name<input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your name" /></label>
              <label>Email <span>(optional, not displayed)</span><input type="email" maxLength={160} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
              <label>Your comment<textarea required minLength={2} maxLength={2000} rows={5} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Write something for the community…" /></label>
              <input className="community-honeypot" tabIndex="-1" autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} />
              <button type="submit" disabled={sending}>{sending ? "Submitting…" : "Submit for approval →"}</button>
            </form>
            <small className="community-privacy">Please keep comments respectful. Spam, abusive or misleading submissions will not be published.</small>
          </section>
        </aside>
      </div>
    </div>
  );
}
