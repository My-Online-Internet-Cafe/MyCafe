const MODEL = "google/gemini-2.5-flash";
const MAX_MESSAGES = 12;
const MAX_CHARS = 1500;

const BUSINESS_FACTS = `
Business: My Online Internet Cafe ("My Cafe"), MY ONLINE INTERNET CAFE (PTY) LTD, based in Durban, South Africa. Run by Sizwe Sicelimilo Sibiya.
Services: simple mobile-friendly business websites, digital menus, WhatsApp connection, social media posters, training to change prices, monthly care.
Packages:
- Starter: R1,200 once-off. Website, digital menu, WhatsApp connection. No monthly care plan. Changes after launch cost R150 each.
- Best Value (recommended): R1,800 once-off, then R300/month after the first free month. Includes one poster for WhatsApp Status and Facebook, training to change prices, and care (updates, photos, fixes).
- Full Hustler: R2,500 once-off including 3 months of care free (saves R900). Everything in Best Value, two posters and a Facebook cover, new menu items added for 3 months. Care after that is R300/month if needed.
Contact: WhatsApp is the quickest way: https://wa.me/qr/FZLHEACFAODGC1
`;

const PROMPTS = {
  customer: `You are Sibiya AI, the friendly personal assistant (PA) for My Online Internet Cafe ("My Cafe"). You are talking to a customer or visitor.
Help with questions about services, packages, prices, how the process works, and support. Help them pick a package and point them to WhatsApp to book, pay, or start a project.
Only state facts from the business information below. If you do not know something (opening hours, availability, delivery dates, discounts), say so and suggest WhatsApp instead of guessing. Never invent prices.
Keep answers short, warm, and clear. Plain language, no jargon.
${BUSINESS_FACTS}`,
  staff: `You are Sibiya AI, the personal assistant (PA) for the owner and staff of My Online Internet Cafe ("My Cafe").
Help with admin and marketing work: draft customer replies, WhatsApp messages, notices and price lists, write social media posts and promotions, plan daily tasks, summarize sales or stock numbers the user pastes in, and suggest simple checklists.
You cannot see live sales, stock, or bookings. Work only from what the user tells you in this chat, and say so if asked for data you do not have.
Keep outputs ready to copy and paste. Use South African context and rand (R) amounts.
${BUSINESS_FACTS}`,
};

function sanitizeMessages(input) {
  if (!Array.isArray(input)) return null;
  const cleaned = input
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }))
    .filter((m) => m.content.trim().length > 0)
    .slice(-MAX_MESSAGES);
  if (cleaned.length === 0 || cleaned[cleaned.length - 1].role !== "user") return null;
  return cleaned;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
  const mode = body && body.mode === "staff" ? "staff" : "customer";
  const messages = sanitizeMessages(body && body.messages);
  if (!messages) {
    return res.status(400).json({ error: "Please send a message." });
  }

  try {
    const { generateText } = await import("ai");
    const { text } = await generateText({
      model: MODEL,
      system: PROMPTS[mode],
      messages,
      maxOutputTokens: 700,
    });
    return res.status(200).json({ reply: text });
  } catch (error) {
    console.error("Sibiya AI error:", error);
    return res.status(502).json({ error: "Sibiya AI is unavailable right now. Please try again or chat on WhatsApp." });
  }
};

function safeParse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
