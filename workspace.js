// Theme picker (same behaviour as the main site)
document.querySelectorAll("[data-theme-choice]").forEach((button) => {
  button.addEventListener("click", () => {
    document.documentElement.dataset.theme = button.dataset.themeChoice;
    localStorage.setItem("mycafe-theme", button.dataset.themeChoice);
    document.querySelectorAll("[data-theme-choice]").forEach((s) => s.setAttribute("aria-pressed", String(s === button)));
  });
});
const savedTheme = localStorage.getItem("mycafe-theme");
if (savedTheme) {
  document.documentElement.dataset.theme = savedTheme;
  document.querySelectorAll("[data-theme-choice]").forEach((s) => s.setAttribute("aria-pressed", String(s.dataset.themeChoice === savedTheme)));
}

// Workspace: login, tabs, items, export
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, addDoc, updateDoc, deleteDoc, getDocs, doc, onSnapshot, query, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { firebaseConfig } from "./workspace-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app), db = getFirestore(app);
const $ = (id) => document.getElementById(id);

const TABS = {
  projects: { label: "Projects", ph: ["Project name", "Link (repo or site)", "Status or next step"], status: ["To do", "Doing", "Done"] },
  clients:  { label: "Clients", ph: ["Client name", "Link or WhatsApp (optional)", "Package and what they need"], status: ["Unpaid", "Paid"], date: "Care ends", amount: "Amount (for example R200/month)" },
  github:   { label: "GitHub", ph: ["Repo name", "https://github.com/Izzy-10/...", "What it is"] },
  files:    { label: "Files", ph: ["File name", "Or paste a link (Drive or GitHub)", "What it is"], file: true },
  tools:    { label: "Tools", ph: ["Tool name", "Website or login link", "What you use it for"], amount: "Cost (for example R99/month)", date: "Renews on", verb: "renews" },
  vault:    { label: "Vault", ph: ["Title (for example FNB business account)", "", "Details (account holder, branch, who to call)"], nolink: true, secret: true, status: ["Bank", "ID", "Login", "Document", "Other"] }
};
let uid = null, tab = "projects", unsub = null, idle, editingId = null;


$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("loginErr").textContent = "";
  try { await signInWithEmailAndPassword(auth, $("email").value, $("password").value); }
  catch { $("loginErr").textContent = "Wrong email or password."; }
});
$("out").addEventListener("click", () => signOut(auth));

// Sign out after 15 minutes without activity.
const bump = () => { clearTimeout(idle); if (uid) idle = setTimeout(() => signOut(auth), 15 * 60 * 1000); };
["click", "keydown", "touchstart"].forEach((ev) => addEventListener(ev, bump));

onAuthStateChanged(auth, (user) => {
  uid = user ? user.uid : null;
  $("login").hidden = !!user;
  $("app").hidden = !user;
  $("out").hidden = !user;
  $("password").value = "";
  if (unsub) { unsub(); unsub = null; }
  stopStats(); if (user) { startStats(); show(tab); }
  bump();
});

let counts = {}, follow = 0, statUnsubs = [];
function startStats() {
  stopStats();
  const hr = new Date().getHours();
  $("greeting").textContent = (hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening") + ", Sizwe.";
  $("today").textContent = new Date().toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long" });
  Object.keys(TABS).forEach((t) => {
    statUnsubs.push(onSnapshot(collection(db, "workspace", uid, t), (snap) => {
      counts[t] = snap.size;
      if (t === "clients") follow = snap.docs.filter((d) => { const x = d.data(); return x.date && x.status !== "Paid" && Math.ceil((new Date(x.date) - new Date()) / 864e5) <= 7; }).length;
      drawStats();
    }, () => {}));
  });
}
function stopStats() { statUnsubs.forEach((u) => u()); statUnsubs = []; counts = {}; follow = 0; }
function drawStats() {
  $("stats").innerHTML = Object.entries(TABS).map(([k, v]) => `<button type="button" class="stat${k === tab ? " on" : ""}" data-t="${k}"><b>${counts[k] ?? 0}</b><span>${v.label}</span></button>`).join("");
  $("summary").textContent = follow ? `${follow} client${follow === 1 ? " needs" : "s need"} a follow-up this week.` : "Nothing urgent. Your projects, clients, files and notes are below.";
}
$("stats").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) show(b.dataset.t); });

function resetForm() {
  editingId = null;
  $("addForm").reset();
  $("saveBtn").textContent = "Save item";
  $("cancelEdit").hidden = true;
  $("addHeading").textContent = "Add to " + TABS[tab].label.toLowerCase();
}

function show(t) {
  tab = t; drawStats();
  const c = TABS[t];
  $("fTitle").placeholder = c.ph[0]; $("fUrl").placeholder = c.ph[1]; $("fNote").placeholder = c.ph[2];
  $("fStatus").hidden = !c.status;
  if (c.status) $("fStatus").innerHTML = c.status.map((s) => `<option>${s}</option>`).join("");
  $("fDateWrap").hidden = !c.date;
  if (c.date) $("fDateLabel").textContent = c.date;
  $("fAmount").hidden = !c.amount; if (c.amount) $("fAmount").placeholder = c.amount;
  $("fUrl").hidden = !!c.nolink; $("fSecret").hidden = !c.secret; $("fFileWrap").hidden = !c.file;
  $("hint").hidden = t !== "github";
  resetForm();
  if (unsub) unsub();
  const q = query(collection(db, "workspace", uid, t), orderBy("createdAt", "desc"));
  unsub = onSnapshot(q, (snap) => render(snap.docs),
    () => { $("list").innerHTML = '<li><span class="empty">Could not load. Check your Firestore rules.</span></li>'; });
}

function render(docs) {
  const list = $("list"), c = TABS[tab];
  list.innerHTML = "";
  if (!docs.length) { list.innerHTML = '<li><span class="empty">Nothing here yet. Add your first item below.</span></li>'; return; }
  docs.forEach((d) => {
    const x = d.data(), li = document.createElement("li");
    const head = document.createElement("div");
    const s = document.createElement("strong"); s.textContent = x.title; head.append(s); if (x.status) { const ch = document.createElement("span"); ch.className = "chip s-" + x.status.toLowerCase().replace(/\s+/g, "-"); ch.textContent = x.status; head.append(" ", ch); }
    const bits = [x.amount].filter(Boolean);
    if (x.fileName) bits.push(x.fileName + " (" + Math.max(1, Math.round((x.fileSize || 0) / 1024)) + " KB)");
    if (c.date && x.date) bits.push(c.date + " " + new Date(x.date).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" }));
    if (bits.length) { head.append(document.createElement("br")); const m = document.createElement("span"); m.className = "meta"; m.textContent = bits.join(", "); head.append(m); }
    if (c.date && x.date && x.status !== "Paid") {
      const days = Math.ceil((new Date(x.date) - new Date()) / 864e5);
      if (days <= 7) { const w = document.createElement("span"); w.className = "due"; w.textContent = days < 0 ? (c.verb ? " (renewal date passed)" : " (ended, follow up)") : ` (${c.verb || "ends"} in ${days} day${days === 1 ? "" : "s"})`; head.append(w); }
    }
    if (/^https?:\/\//i.test(x.url || "")) {
      head.append(document.createElement("br"));
      const a = document.createElement("a"); a.href = x.url; a.textContent = x.url; a.target = "_blank"; a.rel = "noopener noreferrer"; head.append(a);
    }
    if (x.secret) {
      const row = document.createElement("div"); row.className = "secretrow";
      const code = document.createElement("code"); code.textContent = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
      const hide = code.textContent;
      const sh2 = document.createElement("button"); sh2.type = "button"; sh2.className = "btn ghost sm"; sh2.textContent = "Show";
      sh2.onclick = () => { const hidden = code.textContent === hide; code.textContent = hidden ? x.secret : hide; sh2.textContent = hidden ? "Hide" : "Show"; };
      const cp = document.createElement("button"); cp.type = "button"; cp.className = "btn ghost sm"; cp.textContent = "Copy";
      cp.onclick = async () => { try { await navigator.clipboard.writeText(x.secret); cp.textContent = "Copied"; setTimeout(() => { cp.textContent = "Copy"; }, 1500); } catch { cp.textContent = "Copy failed"; } };
      row.append(code, sh2, cp); head.append(row);
    }
    const n = document.createElement("div");
    const side = document.createElement("div");
    side.className = "row";
    if (tab === "vault" && x.note) {
      const sh = document.createElement("button"); sh.type = "button"; sh.className = "btn ghost sm"; sh.textContent = "Show";
      sh.onclick = () => { const on = n.classList.toggle("secret"); sh.textContent = on ? "Show" : "Hide"; };
      side.append(sh);
    }
    const ed = document.createElement("button"); ed.type = "button"; ed.className = "btn ghost sm"; ed.textContent = "Edit";
    ed.onclick = () => {
      editingId = d.id;
      $("fTitle").value = x.title || ""; $("fUrl").value = x.url || ""; $("fNote").value = x.note || "";
      if (c.status && x.status) $("fStatus").value = x.status;
      if (c.date) $("fDate").value = x.date || "";
      if (c.amount) $("fAmount").value = x.amount || "";
      if (c.secret) $("fSecret").value = x.secret || "";
      $("saveBtn").textContent = "Save changes"; $("cancelEdit").hidden = false;
      $("addHeading").textContent = "Edit item";
      $("addForm").scrollIntoView({ behavior: "smooth" });
    };
    const del = document.createElement("button"); del.type = "button"; del.className = "btn ghost sm"; del.textContent = "Delete";
    del.onclick = () => { if (confirm("Delete this item?")) deleteDoc(doc(db, "workspace", uid, tab, d.id)); };
    if (x.fileData) {
      const dl = document.createElement("button"); dl.type = "button"; dl.className = "btn ghost sm"; dl.textContent = "Download";
      dl.onclick = async () => { const b = await (await fetch(x.fileData)).blob(); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = x.fileName || x.title; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
      side.append(dl);
    }
    side.append(ed, del);
    const av = document.createElement("div"); av.className = "avatar"; av.textContent = (x.title || "?").trim().charAt(0).toUpperCase(); li.append(av, head, side);
    if (x.note) { n.className = "note" + (tab === "vault" ? " secret" : ""); n.textContent = x.note; li.append(n); }
    list.append(li);
  });
}

// Files are saved inside the database, so they have a size limit (a Firestore document holds about 1 MB).
const MAX_FILE = 650 * 1024;
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read that image."))), "image/jpeg", 0.8);
    };
    img.onerror = () => reject(new Error("Could not read that image."));
    img.src = URL.createObjectURL(file);
  });
}
async function readFile(file) {
  const blob = file.type.startsWith("image/") && file.size > 250 * 1024 ? await shrinkImage(file) : file;
  if (blob.size > MAX_FILE) throw new Error("That file is over 650 KB, which is the most that can be saved here. Make it smaller, or paste a Google Drive link instead.");
  const fileData = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  return { fileName: file.name, fileType: blob.type || file.type, fileSize: blob.size, fileData };
}

$("cancelEdit").addEventListener("click", resetForm);

$("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const c = TABS[tab];
  const data = { title: $("fTitle").value.trim(), url: $("fUrl").value.trim(), note: $("fNote").value.trim() };
  if (c.status) data.status = $("fStatus").value;
  if (c.date) data.date = $("fDate").value;
  if (c.amount) data.amount = $("fAmount").value.trim();
  if (c.secret) data.secret = $("fSecret").value;
  const f = c.file && $("fFile").files[0];
  if (f) { try { Object.assign(data, await readFile(f)); } catch (err) { alert(err.message); return; } }
  if (editingId) await updateDoc(doc(db, "workspace", uid, tab, editingId), data);
  else await addDoc(collection(db, "workspace", uid, tab), { ...data, createdAt: serverTimestamp() });
  resetForm();
});

// Download everything as one JSON file. It includes your Vault notes, so store it somewhere safe.
$("export").addEventListener("click", async () => {
  const out = {};
  for (const t of Object.keys(TABS)) {
    const snap = await getDocs(collection(db, "workspace", uid, t));
    out[t] = snap.docs.map((d) => { const x = d.data(); delete x.createdAt; return { id: d.id, ...x }; });
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
  a.download = "workspace-backup-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
});
