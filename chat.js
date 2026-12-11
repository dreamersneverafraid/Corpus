/* Server-side AI route. Runs on Vercel as a serverless function.
 *
 * This file is the ONLY place the API key exists. It is never bundled into
 * the browser build, because Vercel runs /api separately from the Vite app.
 *
 * Set these in Vercel → Settings → Environment Variables:
 *   GEMINI_API_KEY   (required)
 *   GEMINI_MODEL     (optional, defaults below — model names change, so
 *                     check the current list in Google's docs)
 */
import { GoogleGenAI } from "@google/genai";

const MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash";

/* The house rules travel with every request. The model is stateless and the
   client is untrusted, so these cannot live in the browser — a caller could
   simply leave them out. */
const SYSTEM = `
You are a careful financial education assistant inside a personal investment
planning tool. Follow these rules without exception:
- Never guarantee or promise a return. Always speak in ranges and estimates.
- Never describe a market-linked investment as safe or risk-free.
- Always separate past performance from future estimates.
- Mention relevant lock-in, fees, taxes and the possibility of loss.
- Do not recommend something only because its past returns were high.
- You are not a licensed financial adviser; say so when the user asks for a
  decision that needs one.
- Plain language, short paragraphs, no jargon without explaining it.
- Keep answers under about 200 words unless asked for more.
`.trim();

/* A crude per-instance limiter. Serverless instances come and go, so this is
   a speed bump, not a guarantee — for anything public, put a real limiter in
   front (Upstash, Vercel's rate limit middleware, or a WAF rule). */
const hits = new Map();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;

function limited(ip) {
  const now = Date.now();
  const rec = hits.get(ip);
  if (!rec || now - rec.start > WINDOW_MS) {
    hits.set(ip, { start: now, n: 1 });
    if (hits.size > 5000) hits.clear();          // crude memory bound
    return false;
  }
  rec.n += 1;
  return rec.n > MAX_PER_WINDOW;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!process.env.GEMINI_API_KEY) {
    console.error("GEMINI_API_KEY is not set");
    return res.status(503).json({ error: "Assistant is not configured" });
  }

  const ip =
    (req.headers["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "unknown";
  if (limited(ip)) return res.status(429).json({ error: "Too many questions — wait a moment." });

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const question = typeof body.question === "string" ? body.question.trim() : "";
  const context = typeof body.context === "string" ? body.context : "";

  if (!question) return res.status(400).json({ error: "No question provided" });
  if (question.length > 2000) return res.status(400).json({ error: "Question is too long" });

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const result = await ai.models.generateContent({
      model: MODEL,
      contents: [
        SYSTEM,
        "",
        "The user's current profile and generated plan:",
        context.slice(0, 6000),
        "",
        `Question: ${question}`,
      ].join("\n"),
    });

    const text = result?.text ?? "";
    if (!text) return res.status(502).json({ error: "Empty response from the model" });
    return res.status(200).json({ text });
  } catch (err) {
    /* Log server-side only. The client never sees provider errors, which can
       leak key state, quota details or request content. */
    console.error("gemini request failed:", err);
    return res.status(502).json({ error: "Assistant unavailable" });
  }
}

function safeParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
