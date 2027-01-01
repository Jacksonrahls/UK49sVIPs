import { useCallback, useEffect, useMemo, useState } from "react";
import AdminNav from "../components/AdminNav";
import { api, assetUrl } from "../api";

const stamp = value => value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
const dateLabel = value => value ? new Date(value).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "";
const lastText = c => c.messages?.at(-1)?.text || "No messages yet";

export default function AdminChat() {
  const [chats, setChats] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState("");
  const [image, setImage] = useState(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [saving, setSaving] = useState(false);
  const selected = chats.find(c => c.id === selectedId) || null;

  const refresh = useCallback(async () => {
    try {
      const r = await api.getAdminChats();
      setChats(r.conversations || []);
      setSelectedId(old => old && r.conversations.some(c => c.id === old) ? old : (old ? null : (r.conversations[0]?.id || null)));
      setError("");
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 4000); return () => clearInterval(t); }, [refresh]);
  useEffect(() => { if (selected) { setNotes(selected.notes || ""); setAssignedTo(selected.assignedTo || ""); api.updateChat(selected.id, { markRead: true }).catch(() => {}); } }, [selectedId]);

  const visible = useMemo(() => chats.filter(c => {
    const customer = c.customer || {};
    const q = search.toLowerCase();
    const matches = [c.name, customer.name, customer.email, customer.phone, lastText(c)].some(v => String(v || "").toLowerCase().includes(q));
    const statusMatch = filter === "all" || (filter === "unread" ? (c.unread || 0) > 0 : filter === "open" ? c.status !== "closed" : c.status === "closed");
    return matches && statusMatch;
  }), [chats, search, filter]);
  const stats = { total: chats.length, unread: chats.reduce((n,c) => n + (c.unread || 0),0), open: chats.filter(c => c.status !== "closed").length, closed: chats.filter(c => c.status === "closed").length };

  async function reply(e) {
    e.preventDefault(); if ((!draft.trim() && !image) || !selected) return;
    try { const r = image ? await api.uploadAdminChatImage(selected.id, image, draft.trim()) : await api.replyChat(selected.id, draft.trim()); setDraft(""); setImage(null); setChats(old => old.map(c => c.id === selected.id ? r.conversation : c)); }
    catch (e) { setError(e.message); }
  }
  async function update(patch) {
    if (!selected) return;
    setSaving(true); try { const r = await api.updateChat(selected.id, patch); setChats(old => old.map(c => c.id === selected.id ? r.conversation : c)); }
    catch (e) { setError(e.message); } finally { setSaving(false); }
  }

  return <div className="page admin-page support-desk"><AdminNav />
    <div className="support-heading"><div><span className="support-eyebrow">CUSTOMER CARE</span><h1>Support inbox</h1><p>One shared place for every customer conversation.</p></div><button className="secondary" onClick={refresh}>↻ Refresh</button></div>
    <div className="support-stats"><div><span>All conversations</span><strong>{stats.total}</strong></div><div><span>Unread messages</span><strong>{stats.unread}</strong></div><div><span>Open chats</span><strong>{stats.open}</strong></div><div><span>Resolved</span><strong>{stats.closed}</strong></div></div>
    {error && <p className="error">{error}</p>}
    <div className="support-workspace">
      <aside className="support-sidebar"><div className="support-sidebar-top"><h2>Messages</h2><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search customers or messages…" /></div>
        <div className="support-filters">{[["all","All"],["unread","Unread"],["open","Open"],["closed","Resolved"]].map(([v,label]) => <button key={v} className={filter===v?"active":""} onClick={()=>setFilter(v)}>{label}</button>)}</div>
        <div className="support-conversation-list">{visible.length ? visible.map(c => { const person=c.customer||{}; return <button key={c.id} onClick={()=>setSelectedId(c.id)} className={`support-conversation ${selectedId===c.id?"chosen":""}`}><span className="support-avatar">{(person.name||c.name||"V").trim().charAt(0).toUpperCase()}</span><span className="support-conversation-copy"><span className="support-conversation-line"><strong>{person.name||c.name||"Visitor"}</strong><time>{stamp(c.updatedAt)}</time></span><span className="support-preview">{lastText(c)}</span><span className="support-subline">{person.email||person.phone||"Customer"} · {c.status==="closed"?"Resolved":"Open"}</span></span>{c.unread>0&&<b className="support-unread">{c.unread}</b>}</button>; }) : <p className="support-no-chats">No conversations match this view.</p>}</div>
      </aside>
      <main className="support-thread">{selected ? <>
        <header className="support-thread-head"><span className="support-avatar large">{(selected.customer?.name||selected.name||"V").trim().charAt(0).toUpperCase()}</span><div><h2>{selected.customer?.name||selected.name||"Visitor"}</h2><p>{selected.customer?.email||"No email provided"}</p></div><span className={`support-status ${selected.status}`}>{selected.status==="closed"?"Resolved":"Open"}</span><button className="secondary" onClick={()=>update({status:selected.status==="closed"?"open":"closed"})}>{selected.status==="closed"?"Reopen":"Resolve chat"}</button></header>
        <div className="support-thread-date">Conversation started {dateLabel(selected.createdAt)}</div>
        <div className="support-thread-messages">{(selected.messages||[]).map(m=><div key={m.id} className={`chat-bubble chat-bubble--${m.sender}`}><span>{m.sender==="admin"?"Support team":"Customer"}</span>{m.text && <p>{m.text}</p>}{m.attachment && <a className="chat-image-link" href={assetUrl(m.attachment.url)} target="_blank" rel="noreferrer"><img src={assetUrl(m.attachment.url)} alt={m.attachment.name || "Uploaded image"}/><small>View image · {m.attachment.name}</small></a>}<time>{stamp(m.createdAt)}</time></div>)}</div>
        <form className="support-reply" onSubmit={reply}><label className="chat-attach-button" title="Attach image">＋<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={e=>setImage(e.target.files?.[0]||null)} disabled={selected.status==="closed"}/></label><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder={selected.status==="closed"?"Reopen this chat to reply":"Write a message…"} maxLength={2000} disabled={selected.status==="closed"}/><button disabled={(!draft.trim()&&!image)||selected.status==="closed"}>Send reply</button></form>{image && <div className="chat-selected-file">{image.name} <button type="button" onClick={()=>setImage(null)}>Remove</button></div>}
      </> : <div className="support-empty"><strong>Your inbox is ready</strong><p>Select a customer conversation to read and reply.</p></div>}</main>
      <aside className="support-details"><h3>Customer details</h3>{selected ? <><div className="support-profile"><span className="support-avatar large">{(selected.customer?.name||selected.name||"V").trim().charAt(0).toUpperCase()}</span><strong>{selected.customer?.name||selected.name||"Visitor"}</strong><small>Customer</small></div><dl><dt>Email</dt><dd>{selected.customer?.email||"Not provided"}</dd><dt>Phone</dt><dd>{selected.customer?.phone||"Not provided"}</dd><dt>First contact</dt><dd>{dateLabel(selected.createdAt)}</dd><dt>Conversation</dt><dd>{selected.id.slice(0,8)}</dd></dl><label className="support-field">Assigned to<input value={assignedTo} onChange={e=>setAssignedTo(e.target.value)} placeholder="Agent name" onBlur={()=>update({assignedTo})}/></label><label className="support-field">Private notes<textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Notes for your support team only…" rows={5}/></label><button className="secondary support-save" disabled={saving} onClick={()=>update({notes,assignedTo})}>{saving?"Saving…":"Save customer notes"}</button></> : <p className="support-details-empty">Customer information will appear here.</p>}</aside>
    </div>
    <p className="support-footnote">Messages refresh automatically. Replies sent from the website remain in the same conversation thread as Telegram support.</p>
  </div>;
}
