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
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, addDoc, updateDoc, deleteDoc, getDocs, doc, onSnapshot, query, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { firebaseConfig } from "./workspace-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app), db = getFirestore(app);
const $ = (id) => document.getElementById(id);

const TABS = {
  projects: { label: "Projects", ph: ["Project name", "Link (repo or site)", "Status or next step"], status: ["To do", "Doing", "Done"] },
  clients:  { label: "Clients", ph: ["Client name", "Link or WhatsApp (optional)", "Package and what they need"], status: ["Unpaid", "Paid"], date: "Care ends", amount: true },
  github:   { label: "GitHub", ph: ["Repo name", "https://github.com/Izzy-10/...", "What it is"] },
  files:    { label: "Files", ph: ["File name", "Link (Drive or GitHub)", "What it is"] },
  tools:    { label: "Tools", ph: ["Tool name", "Link", "What you use it for"] },
  vault:    { label: "Vault", ph: ["Title", "Link (optional)", "Confidential note. Don't paste passwords here."] }
};
let uid = null, tab = "projects", unsub = null, idle, editingId = null;

$("tabs").innerHTML = Object.entries(TABS).map(([k, v]) => `<button type="button" data-t="${k}">${v.label}</button>`).join("");
$("tabs").addEventListener("click", (e) => { if (e.target.dataset.t) show(e.target.dataset.t); });

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

const CONFIG_ERROR = "Firebase is not configured on this site yet. Add the Firebase environment variables and redeploy.";
const firebaseReady = Boolean(
  firebaseConfig.apiKey && firebaseConfig.apiKey !== "PASTE" &&
  firebaseConfig.projectId && firebaseConfig.projectId !== "PASTE"
);

const GOOGLE_ERRORS = {
  "auth/popup-blocked": "Your browser blocked the sign-in popup. Allow popups for this site and try again.",
  "auth/operation-not-supported-in-this-environment": "Google sign-in needs cookies and popups enabled in this browser. Open the workspace in its own tab and try again.",
  "auth/web-storage-unsupported": "Google sign-in needs cookies enabled in this browser.",
  "auth/account-exists-with-different-credential": "An account already exists with this email using a different sign-in method. Sign in with your email and password.",
  "auth/operation-not-allowed": "Google sign-in is not switched on yet. Enable Google under Authentication > Sign-in method in the Firebase console.",
  "auth/unauthorized-domain": "This domain is not authorised for Google sign-in. Add it under Authentication > Settings > Authorized domains in the Firebase console.",
  "auth/network-request-failed": "Network error. Check your connection and try again.",
  "auth/invalid-api-key": CONFIG_ERROR,
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": CONFIG_ERROR
};

const errorMessage = (error, fallback) =>
  GOOGLE_ERRORS[error?.code] ?? fallback;

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("loginErr").textContent = "";
  if (!firebaseReady) { $("loginErr").textContent = CONFIG_ERROR; return; }
  try { await signInWithEmailAndPassword(auth, $("email").value, $("password").value); }
  catch (error) {
    $("loginErr").textContent = errorMessage(error, "Wrong email or password.");
  }
});

$("googleBtn").addEventListener("click", async () => {
  const btn = $("googleBtn");
  $("loginErr").textContent = "";
  if (!firebaseReady) { $("loginErr").textContent = CONFIG_ERROR; return; }
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
  $("googleBtnText").textContent = "Opening Google…";
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (error) {
    // Closing the popup is a choice, not an error to shout about.
    if (!["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(error?.code)) {
      $("loginErr").textContent = errorMessage(error, "Could not sign in with Google. Please try again.");
    }
  } finally {
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
    $("googleBtnText").textContent = "Continue with Google";
  }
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
  if (user) {
    const firstName = (user.displayName || "").trim().split(/\s+/)[0];
    $("welcome").textContent = firstName ? `Welcome back, ${firstName}.` : "Welcome back.";
    show(tab);
  }
  bump();
});

function resetForm() {
  editingId = null;
  $("addForm").reset();
  $("saveBtn").textContent = "Save item";
  $("cancelEdit").hidden = true;
  $("addHeading").textContent = "Add to " + TABS[tab].label.toLowerCase();
}

function show(t) {
  tab = t;
  const c = TABS[t];
  document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.t === t));
  $("fTitle").placeholder = c.ph[0]; $("fUrl").placeholder = c.ph[1]; $("fNote").placeholder = c.ph[2];
  $("fStatus").hidden = !c.status;
  if (c.status) $("fStatus").innerHTML = c.status.map((s) => `<option>${s}</option>`).join("");
  $("fDateWrap").hidden = !c.date;
  if (c.date) $("fDateLabel").textContent = c.date;
  $("fAmount").hidden = !c.amount;
  $("hint").hidden = t !== "github";
  resetForm();
  if (unsub) unsub();
  const q = query(collection(db, "users", uid, t), orderBy("createdAt", "desc"));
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
    const s = document.createElement("strong"); s.textContent = x.title; head.append(s);
    const bits = [x.status, x.amount].filter(Boolean);
    if (c.date && x.date) bits.push(c.date + " " + new Date(x.date).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" }));
    if (bits.length) { head.append(document.createElement("br")); const m = document.createElement("span"); m.className = "meta"; m.textContent = bits.join(", "); head.append(m); }
    if (c.date && x.date && x.status !== "Paid") {
      const days = Math.ceil((new Date(x.date) - new Date()) / 864e5);
      if (days <= 7) { const w = document.createElement("span"); w.className = "due"; w.textContent = days < 0 ? " (ended, follow up)" : ` (ends in ${days} day${days === 1 ? "" : "s"})`; head.append(w); }
    }
    if (/^https?:\/\//i.test(x.url || "")) {
      head.append(document.createElement("br"));
      const a = document.createElement("a"); a.href = x.url; a.textContent = x.url; a.target = "_blank"; a.rel = "noopener noreferrer"; head.append(a);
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
      $("saveBtn").textContent = "Save changes"; $("cancelEdit").hidden = false;
      $("addHeading").textContent = "Edit item";
      $("addForm").scrollIntoView({ behavior: "smooth" });
    };
    const del = document.createElement("button"); del.type = "button"; del.className = "btn ghost sm"; del.textContent = "Delete";
    del.onclick = () => { if (confirm("Delete this item?")) deleteDoc(doc(db, "users", uid, tab, d.id)); };
    side.append(ed, del);
    li.append(head, side);
    if (x.note) { n.className = "note" + (tab === "vault" ? " secret" : ""); n.textContent = x.note; li.append(n); }
    list.append(li);
  });
}

$("cancelEdit").addEventListener("click", resetForm);

$("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const c = TABS[tab];
  const data = { title: $("fTitle").value.trim(), url: $("fUrl").value.trim(), note: $("fNote").value.trim() };
  if (c.status) data.status = $("fStatus").value;
  if (c.date) data.date = $("fDate").value;
  if (c.amount) data.amount = $("fAmount").value.trim();
  if (editingId) await updateDoc(doc(db, "users", uid, tab, editingId), data);
  else await addDoc(collection(db, "users", uid, tab), { ...data, createdAt: serverTimestamp() });
  resetForm();
});

// Download everything as one JSON file. It includes your Vault notes, so store it somewhere safe.
$("export").addEventListener("click", async () => {
  const out = {};
  for (const t of Object.keys(TABS)) {
    const snap = await getDocs(collection(db, "users", uid, t));
    out[t] = snap.docs.map((d) => { const x = d.data(); delete x.createdAt; return { id: d.id, ...x }; });
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
  a.download = "workspace-backup-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
});
