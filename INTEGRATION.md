# Adding Gemini (or any LLM) and a database

This is what to do **after** the app is working as-is. Read the first section
before you buy or generate anything — it explains why the published artifact
cannot call Gemini at all, and what has to change first.

---

## 0. The one thing that blocks everything

The app currently runs as a **published Claude artifact**. That page is served
under a content security policy where `fetch`, `XMLHttpRequest` and WebSocket
calls **to other hosts are blocked by the browser**. Google's endpoint is
another host. So:

> A Gemini API key will not work inside the artifact. The request never leaves
> the page. This is not a bug you can code around.

The AI assistant works today because it uses the artifact platform's own
`sample` capability, which runs on the viewer's Claude session and needs no key.

To use Gemini (or OpenAI, or the Claude API directly) you must **host the app
yourself**. That is step 1.

### Second thing, just as important

**Never put an API key in front-end code.** Anything shipped to the browser is
readable by anyone who opens devtools, and the bill lands on your account.
Google actively enforces this now: new keys are created as auth keys, and keys
detected as leaked are shut off automatically.

The key lives on a server. Always. Every design below follows that rule.

---

## 1. Run it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build into dist/
npm run preview    # serve the production build
```

Requires Node 18+. `three` is pinned to **0.149.0** on purpose — the temple
renderer uses `outputEncoding` and `THREE.sRGBEncoding`, which were removed
after r152. Do not upgrade three without rewriting that file.

---

## 2. Get a Gemini API key

You create this yourself; nobody can generate one for you.

1. Go to **Google AI Studio** → the **API Keys** page.
2. If you are new, AI Studio creates a default Google Cloud project and a key
   once you accept the terms. If you already have a Google Cloud account, it
   does not — import an existing project first.
3. Copy the key once. Treat it like a password.

Put it in a local `.env` file and **make sure `.env` is in `.gitignore`**:

```bash
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.0-flash
```

> Model names change often. Check the current list in the Gemini API docs and
> set `GEMINI_MODEL` accordingly — the code below never hardcodes it.

---

## 3. Add a server route that holds the key

### Option A — Vercel (easiest for a project like this)

Create `api/chat.ts` at the repo root. Vercel turns any file in `/api` into a
serverless function automatically.

```bash
npm install @google/genai
```

```ts
// api/chat.ts
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
const MODEL = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";

// The house rules travel with every request. The model is stateless, so this
// cannot be left to the client — a caller could simply omit it.
const SYSTEM = `
You are a careful financial education assistant.
- Never guarantee or promise a return. Speak in ranges and estimates.
- Never call a market-linked investment safe or risk-free.
- Separate past performance from future estimates.
- Mention lock-in, fees, taxes and the possibility of loss where relevant.
- You are not a licensed financial adviser; say so when a decision needs one.
- Plain language, short paragraphs, under 200 words.
`.trim();

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const { question, context } = await req.json();
  if (typeof question !== "string" || question.length > 2000) {
    return new Response(JSON.stringify({ error: "Bad request" }), { status: 400 });
  }

  try {
    const result = await ai.models.generateContent({
      model: MODEL,
      contents: `${SYSTEM}\n\nUser's situation:\n${String(context ?? "").slice(0, 6000)}\n\nQuestion: ${question}`,
    });
    return new Response(JSON.stringify({ text: result.text }), {
      headers: { "content-type": "application/json" },
    });
  } catch (err) {
    console.error("gemini failed", err);          // never echo the error to the client
    return new Response(JSON.stringify({ error: "Assistant unavailable" }), { status: 502 });
  }
}
```

Then in the Vercel dashboard: **Settings → Environment Variables →** add
`GEMINI_API_KEY` and `GEMINI_MODEL`. They stay server-side.

### Option B — a small Express server

```bash
npm install express cors dotenv @google/genai
```

```js
// server/index.js
import express from "express";
import cors from "cors";
import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const app = express();
app.use(cors({ origin: process.env.ALLOWED_ORIGIN ?? "http://localhost:5173" }));
app.use(express.json({ limit: "64kb" }));

app.post("/api/chat", async (req, res) => {
  const { question, context } = req.body ?? {};
  if (typeof question !== "string") return res.status(400).json({ error: "Bad request" });
  try {
    const out = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL ?? "gemini-2.0-flash",
      contents: `${SYSTEM}\n\n${context ?? ""}\n\nQuestion: ${question}`,
    });
    res.json({ text: out.text });
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: "Assistant unavailable" });
  }
});

app.listen(8787, () => console.log("api on :8787"));
```

In dev, proxy it from Vite so the browser sees one origin — add to
`vite.config.ts`:

```ts
server: {
  proxy: { "/api": "http://localhost:8787" },
},
```

### Rate limiting — do not skip this

An open `/api/chat` is someone else's free LLM. At minimum, cap requests per IP:

```js
import rateLimit from "express-rate-limit";
app.use("/api/", rateLimit({ windowMs: 60_000, max: 20 }));
```

On Vercel, use their rate-limit middleware or Upstash. Without this, a single
script can run up a real bill overnight.

---

## 4. Point the app at your route

Open `src/advisor/Assistant.tsx`. It currently resolves the Claude capability:

```ts
const fn = (await window.claude?.use("sample")) as SampleFn;
```

Replace the `ask` call with a `fetch` to your own route. The simplest change is
to swap the body of `ask()`:

```ts
const res = await fetch("/api/chat", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ question, context }),
});
if (!res.ok) throw new Error("Assistant unavailable");
const { text } = await res.json();
setMsgs((cur) => {
  const copy = [...cur];
  copy[copy.length - 1] = { role: "assistant", content: text };
  return copy;
});
```

Then set `setSample` / the availability check to simply `true`, since there is
no capability to probe any more.

**Swapping providers** is a one-file change, because the route is the only
thing that knows the provider:

| Provider | Package | Call |
| --- | --- | --- |
| Gemini | `@google/genai` | `ai.models.generateContent({ model, contents })` |
| OpenAI | `openai` | `client.chat.completions.create({ model, messages })` |
| Claude | `@anthropic-ai/sdk` | `client.messages.create({ model, max_tokens, messages })` |

The front end never changes again — it only ever talks to `/api/chat`.

---

## 5. Adding a database

### Think about this before you build it

Right now the app stores **nothing**. Everything is computed in the browser and
disappears when the tab closes. That is a genuine privacy feature, and the page
says so.

The moment you add a database, you are holding other people's income, savings,
debts and goals. That is sensitive personal data. It needs real auth, real
access rules, and in many places it carries legal obligations. Do not add a
database just to make the project look bigger — add it because users actually
need to save and return to their plans.

### Recommended: Supabase (Postgres + auth + row-level security)

Free tier, and the row-level security is what stops user A reading user B's
finances.

```bash
npm install @supabase/supabase-js
```

Schema:

```sql
create table profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  age int,
  country text,
  monthly_income numeric,
  monthly_expenses numeric,
  existing_savings numeric,
  dependents int,
  lumpsum numeric,
  monthly_capacity numeric,
  duration_years int,
  risk_tolerance text,
  liquidity_need text,
  return_style text,
  preferences text[]
);

create table goals (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  label text not null,
  target_amount numeric not null,
  years int not null
);

-- a generated plan, kept as a snapshot so a saved plan never silently
-- changes when you later edit the engine or the assumptions
create table plans (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  assumptions jsonb not null,
  allocation jsonb not null,
  recommendations jsonb not null,
  blended_return numeric
);

alter table profiles enable row level security;
alter table goals    enable row level security;
alter table plans    enable row level security;

create policy "own profile" on profiles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own goals" on goals
  for all using (exists (select 1 from profiles p where p.id = goals.profile_id and p.user_id = auth.uid()));

create policy "own plans" on plans
  for all using (exists (select 1 from profiles p where p.id = plans.profile_id and p.user_id = auth.uid()));
```

Client:

```ts
// src/lib/db.ts
import { createClient } from "@supabase/supabase-js";

// The anon key is designed to be public — row-level security is what protects
// the data. The service-role key must NEVER reach the browser.
export const db = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);

export async function savePlan(profile: unknown, plan: unknown, assumptions: unknown) {
  const { data: { user } } = await db.auth.getUser();
  if (!user) throw new Error("Sign in to save a plan");

  const { data: p, error: e1 } = await db
    .from("profiles")
    .insert({ user_id: user.id, ...(profile as object) })
    .select("id")
    .single();
  if (e1) throw e1;

  const { error: e2 } = await db.from("plans").insert({
    profile_id: p.id,
    assumptions,
    allocation: (plan as any).slices,
    recommendations: (plan as any).recs,
  });
  if (e2) throw e2;
  return p.id;
}
```

### Alternatives

| Option | Good for | Watch out for |
| --- | --- | --- |
| **Supabase** | Postgres, auth and RLS in one free tier | You must actually write the RLS policies |
| **Firebase / Firestore** | Fastest auth setup | Security rules are easy to get wrong; querying is limited |
| **Postgres + Prisma** | Full control, clean typed schema | You build auth and host the DB yourself |
| **localStorage** | One device, no accounts, no server | Not a database; cleared easily, no sharing |

If you only want "come back to my plan on this laptop", use `localStorage` and
skip all of the above. It is honest, costs nothing, and holds no one's data but
their own.

### Rules worth following

- Store the **assumptions snapshot** with every saved plan. Otherwise a plan
  saved today silently means something different after you change a rate.
- Never log financial fields to your server console or an analytics tool.
- Do not send profile data to the LLM route unless the user turned the
  assistant on — the app already treats that as an explicit choice.
- Add a delete-my-data button. It is a few lines, and it is the right default.

---

## 6. Deploying

```bash
npm run build
```

- **Vercel / Netlify** — connect the repo, framework preset *Vite*, build
  `npm run build`, output `dist`. Add env vars in the dashboard.
- **Any static host** — upload `dist/`. Static hosting alone cannot run
  `/api/chat`, so you still need a serverless function or a small server for
  the AI part.

Set `base` in `vite.config.ts` back to `"/"` if you deploy at a domain root;
it is currently `"./"` so the build works from any sub-path.

---

## 7. Suggested order of work

1. Run it locally and confirm the build is clean.
2. Add `/api/chat` with Gemini, keep the key server-side, add rate limiting.
3. Only then decide whether you genuinely need a database.
4. If yes: Supabase, auth first, RLS policies before any insert code.
5. Deploy, then test with the key rotated once to be sure nothing is hardcoded.
