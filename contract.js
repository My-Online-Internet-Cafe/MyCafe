const $ = (id) => document.getElementById(id);
const theme = localStorage.getItem("mycafe-theme");
if (theme) document.documentElement.dataset.theme = theme;

const PACKAGES = {
  starter: { label: "Starter", price: 800, monthly: 0, scope: "Business website and digital menu.\nWhatsApp connection.\nNo monthly care plan. Changes after launch: R100 each." },
  best: { label: "Best Value", price: 1300, monthly: 200, scope: "Business website, digital menu and WhatsApp connection.\nOne poster for WhatsApp Status and Facebook.\nTraining to change your prices.\nFirst month of care free, then updates, photos and fixes for R200 per month." },
  full: { label: "Full Hustler", price: 1800, monthly: 200, scope: "Everything in Best Value.\nThree months of care included.\nTwo posters and a Facebook cover.\nNew menu items added for you for 3 months.\nCare after the included period: R200 per month, if needed." },
  assistant: { label: "WhatsApp assistant (add-on)", price: 1500, monthly: 200, scope: "WhatsApp assistant that replies to common questions about prices, hours and location.\nPasses the chat to the owner when a customer is ready to order.\nOnce-off setup fee plus R200 per month." },
  custom: { label: "Custom quote", price: 0, monthly: 0, scope: "Describe the agreed services here." }
};
const money = (n) => "R" + Number(n || 0).toLocaleString("en-ZA");
const longDate = (d) => d.toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" });

// Reference number and dates
const now = new Date();
$("ref").textContent = "MOIC-" + now.toISOString().slice(0, 10).replace(/-/g, "") + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();
$("today").textContent = $("provDate").textContent = longDate(now);

// Package picker fills the scope and fees, which stay editable
$("pkg").innerHTML = Object.entries(PACKAGES).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join("");
function applyPackage() {
  const p = PACKAGES[$("pkg").value];
  $("scope").innerText = p.scope;
  $("fPrice").value = p.price || "";
  $("fMonthly").value = p.monthly || "";
  $("fDeposit").value = p.price ? Math.round(p.price / 2) : "";
  feeText();
}
function feeText() {
  const price = +$("fPrice").value, dep = +$("fDeposit").value, mon = +$("fMonthly").value;
  let t = `The Client will pay a once-off fee of ${money(price)}`;
  t += dep > 0 && dep < price ? `, of which ${money(dep)} is due before work starts and ${money(price - dep)} on delivery.` : dep >= price && price > 0 ? ", due before work starts." : ".";
  t += mon > 0 ? ` Monthly care is ${money(mon)} per month once any free or included period in section 2 ends.` : " There is no monthly care fee.";
  $("feeText").textContent = t + " Payment is by EFT or another method agreed in writing.";
}
$("pkg").addEventListener("change", applyPackage);
["fPrice", "fDeposit", "fMonthly"].forEach((id) => $(id).addEventListener("input", feeText));
applyPackage();

// Signature pad
const pad = $("pad"), ctx = pad.getContext("2d");
let drawing = false, hasSig = false;
function fit() {
  const r = pad.getBoundingClientRect(), d = window.devicePixelRatio || 1;
  pad.width = r.width * d; pad.height = r.height * d;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#1b1d24";
}
const pos = (e) => { const r = pad.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
pad.addEventListener("pointerdown", (e) => { drawing = true; pad.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + .1, y + .1); ctx.stroke(); hasSig = true; });
pad.addEventListener("pointermove", (e) => { if (!drawing) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); });
["pointerup", "pointercancel"].forEach((ev) => pad.addEventListener(ev, () => { drawing = false; }));
$("clear").addEventListener("click", () => { fit(); hasSig = false; });
addEventListener("resize", () => { if (!hasSig) fit(); });
fit();

// Check the form, sign, lock it, then open the print dialog
const msg = (t) => { $("msg").textContent = t; };
function firstProblem() {
  if (!$("cName").value.trim()) return ["cName", "Enter the client name or business."];
  if (!/^\S+@\S+\.\S+$/.test($("cEmail").value.trim())) return ["cEmail", "Enter a valid client email address."];
  if (!$("cPhone").value.trim()) return ["cPhone", "Enter the client's phone or WhatsApp number."];
  if (!(+$("fPrice").value > 0)) return ["fPrice", "Enter the once-off fee."];
  if (!$("scope").innerText.trim()) return ["scope", "Describe what is included in section 2."];
  if (!$("sName").value.trim()) return ["sName", "Type the client's full name under the signature."];
  if (!hasSig) return ["pad", "The client needs to sign in the signature box."];
  if (!$("agree").checked) return ["agree", "Tick the box to confirm the client agrees."];
  return null;
}
function lock() {
  $("signedAt").textContent = new Date().toLocaleString("en-ZA", { dateStyle: "long", timeStyle: "short" });
  $("sigImg").src = pad.toDataURL("image/png");
  $("sheet").classList.add("signed");
  $("clear").hidden = true;
  document.querySelectorAll("#sheet input, #sheet select").forEach((el) => { el.disabled = true; });
  document.querySelectorAll(".box").forEach((el) => { el.contentEditable = "false"; });
  $("save").textContent = "Save as PDF again";
  document.title = `Agreement ${$("ref").textContent} ${$("cName").value.trim()}`;
}
$("save").addEventListener("click", () => {
  if (!$("sheet").classList.contains("signed")) {
    const p = firstProblem();
    if (p) { msg(p[1]); const el = $(p[0]); el.scrollIntoView({ behavior: "smooth", block: "center" }); if (el.focus) el.focus(); return; }
    lock();
  }
  msg("");
  window.print();
});
$("restart").addEventListener("click", () => { if (confirm("Start over? The signature and everything typed will be cleared.")) location.reload(); });
