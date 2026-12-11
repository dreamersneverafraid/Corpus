import { useEffect, useRef, useState } from "react";

type SampleFn = ((input: unknown, opts?: Record<string, unknown>) => Promise<{ text: string }>) | null;

declare global {
  interface Window {
    claude?: { use: (name: string) => Promise<unknown> };
  }
}

const SUGGESTIONS = [
  "Where should I invest my lump sum first?",
  "I need the money after three years — what changes?",
  "Should I choose an FD or a mutual fund?",
  "What happens to this plan if the market falls 30%?",
  "Which of these has the lowest risk, and why?",
  "How much should I invest monthly to reach my goal?",
];

type Msg = { role: "user" | "assistant"; content: string };

/* Thrown when /api/chat simply is not there — i.e. the app is running
   somewhere static (GitHub Pages, a plain file) rather than on a host with
   serverless functions. Distinct from a real failure so we can fall back. */
class NoRoute extends Error {}

/**
 * Two possible back ends, resolved at runtime so one build works everywhere:
 *
 *  - `/api/chat`  — your own server route holding a Gemini/OpenAI/Claude key.
 *                   Used whenever it exists (Vercel, Netlify, your own box).
 *  - the artifact `sample` capability — used inside claude.ai, no key needed.
 *
 * On a static host neither exists, and the panel says so instead of failing.
 */
export function Assistant({ context }: { context: string }) {
  const sampleRef = useRef<SampleFn>(null);
  const routeMissing = useRef(false);
  const [capabilityChecked, setCapabilityChecked] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dead, setDead] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const fn = (await window.claude?.use("sample")) as SampleFn;
        if (alive) sampleRef.current = fn ?? null;
      } catch {
        if (alive) sampleRef.current = null;
      } finally {
        if (alive) setCapabilityChecked(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs, busy]);

  const askRoute = async (question: string): Promise<string> => {
    let res: Response;
    try {
      res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, context }),
      });
    } catch {
      throw new NoRoute("network");
    }
    /* Our own route always answers with JSON. A static host answers a POST
       with an HTML or plain-text error page, and the status it picks varies
       (404, 405, and 501 from some servers), so the content type is the
       reliable signal that no function is deployed here. */
    const isJson = (res.headers.get("content-type") || "").includes("application/json");
    if (!isJson || res.status === 404 || res.status === 405 || res.status === 501 || res.status === 503) {
      throw new NoRoute(String(res.status));
    }
    if (res.status === 429) throw new Error("Too many questions at once — wait a moment and try again.");
    if (!res.ok) throw new Error("The assistant could not answer that just now.");
    const data = await res.json().catch(() => ({}));
    if (!data?.text) throw new Error("The assistant returned an empty answer.");
    return data.text as string;
  };

  const askCapability = async (question: string, onText: (t: string) => void): Promise<string> => {
    const sample = sampleRef.current;
    if (!sample) throw new NoRoute("no capability");

    const system = [
      "You are a careful financial education assistant inside a personal investment planning tool.",
      "Rules you must follow without exception:",
      "- Never guarantee or promise a return. Always speak in ranges and estimates.",
      "- Never call a market-linked investment safe or risk-free.",
      "- Always separate past performance from future estimates.",
      "- Mention relevant lock-in, fees, taxes and the possibility of loss when they matter.",
      "- Do not recommend something only because its past returns were high.",
      "- You are not a licensed financial adviser; say so when the user asks for a decision that needs one.",
      "- Answer in plain language, short paragraphs, no jargon without explaining it.",
      "- Keep answers under about 200 words unless asked for more.",
      "",
      "Here is the user's current profile and generated plan. Use it to make answers specific:",
      context,
    ].join("\n");

    const res = await sample(`${system}\n\n---\n\nUser's question: ${question}`, {
      cache: false,
      modelTier: "default",
      onText: ({ text }: { text: string }) => onText(text),
    });
    return res?.text ?? "";
  };

  const ask = async (question: string) => {
    if (busy || !question.trim() || dead) return;
    setError("");
    setBusy(true);
    const next: Msg[] = [...msgs, { role: "user", content: question }];
    setMsgs([...next, { role: "assistant", content: "" }]);
    setDraft("");

    const stream = (text: string) =>
      setMsgs((cur) => {
        const copy = [...cur];
        copy[copy.length - 1] = { role: "assistant", content: text };
        return copy;
      });

    try {
      let answer = "";
      if (!routeMissing.current) {
        try {
          answer = await askRoute(question);
        } catch (e) {
          if (e instanceof NoRoute) {
            routeMissing.current = true;          // don't retry the route again
          } else throw e;
        }
      }
      if (!answer) answer = await askCapability(question, stream);
      stream(answer);
    } catch (e) {
      setMsgs(next);
      if (e instanceof NoRoute) {
        setDead(true);
      } else {
        const code = (e as { code?: string })?.code;
        setError(
          code === "rate_limited"
            ? "Too many questions at once — wait a moment and try again."
            : code === "not_granted"
              ? "The assistant is not available in this view."
              : (e as Error)?.message || "The assistant could not answer that just now.",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  /* Nothing can answer here: no server route, no capability. */
  const unavailable = dead || (capabilityChecked && !sampleRef.current && routeMissing.current);

  if (unavailable) {
    return (
      <div className="assistant assistant--off">
        <p>
          <strong>No assistant is connected to this copy of the app.</strong> That is expected on a static host such as
          GitHub Pages, which cannot run the server route that holds an API key.
        </p>
        <p>
          Everything else on this page — the analysis, allocation, comparison, projections and calculators — is worked out
          in your browser and works without it. To switch the assistant on, deploy somewhere that runs serverless
          functions and add your key there. See <code>INTEGRATION.md</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="assistant">
      <div className="assistant-log" ref={scroller}>
        {msgs.length === 0 ? (
          <div className="assistant-empty">
            <p>Ask anything about your plan. The assistant can see your profile and the allocation above.</p>
          </div>
        ) : (
          msgs.map((m, i) => (
            <div key={i} className={`bubble bubble--${m.role}`}>
              {m.content || (busy && i === msgs.length - 1 ? <em className="thinking">Thinking…</em> : null)}
            </div>
          ))
        )}
      </div>

      <div className="assistant-chips">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => ask(s)} disabled={busy}>
            {s}
          </button>
        ))}
      </div>

      {error ? <p className="assistant-error">{error}</p> : null}

      <form
        className="assistant-input"
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about your plan…"
          disabled={busy}
          aria-label="Ask the assistant a question"
        />
        <button type="submit" disabled={busy || !draft.trim()}>
          {busy ? "…" : "Ask"}
        </button>
      </form>
      <p className="assistant-foot">
        Answers are generated and may be wrong. They are educational, not personal financial advice.
      </p>
    </div>
  );
}
