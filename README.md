# DNA Studios — Investment Advisor

A personal investment planning tool with a real-time 3D hero. Built by
**Bhavya, Shobhit, Samaira and Aradhya**.

Everything the planner does runs in the browser: no account, no server, no data
leaves the page. The only exception is the optional AI assistant, which is off
by default.

---

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build into dist/
npm run preview    # serve the built output
```

Node 18+.

---

## What's in here

```
src/
  App.tsx                  homepage: hero, world switcher, team, footer
  Scene.tsx                the registered ThreeUI temple scene, as configured
  main.tsx                 entry point
  app.css                  design system + the Apple-style bubble layer

  sakura/
    sakuraRenderer.js      original cherry-blossom dusk world (Three.js)
    SakuraScene.tsx        React mount for it

  shaders/                 registered ThreeUI source — do not edit
    temple-night/
      TempleNightScene.tsx
      templeNightRenderer.js
    threeui.css
    index.ts               maps the @designcodeio/threeui specifier

  advisor/
    types.ts               profile, assumptions, product and asset-class types
    catalog.ts             the investment product catalogue
    calculators.ts         pure maths — SIP, FD, RD, inflation, retirement…
    engine.ts              risk scoring, allocation, recommendations, goals
    charts.tsx             hand-drawn SVG donut, projection, gauge, radar
    Calculators.tsx        the eight calculators
    Assistant.tsx          optional AI assistant
    Advisor.tsx            the whole planner UI + report builder

INTEGRATION.md             how to add Gemini / another LLM, and a database
```

---

## How the engine works

**Risk capacity** is scored from five weighted factors — time horizon 30%,
monthly surplus 20%, existing safety buffer 20%, liquidity needs 15%, and age
and dependants *last* at 15%. The plan is then built for the **lower** of your
measured capacity and your stated comfort, and the UI says which one bound it.

**Three constraints can never be violated:**

1. The emergency buffer is carved out of the lump sum before anything is
   invested.
2. Allocations round *down*, so the total can never exceed your budget.
3. Equity is capped by horizon — under two years it is forced to zero.

**Nothing is fetched live.** Every rate is an editable assumption with an
"as of" date you set, and the generated report prints exactly what it used.

---

## Editing things

| Want to change | File |
| --- | --- |
| Team names, colours, roles | `TEAM` in `src/App.tsx` |
| Default rates and inflation | `DEFAULT_ASSUMPTIONS` in `src/advisor/types.ts` |
| Add or edit an investment product | `PRODUCTS` in `src/advisor/catalog.ts` |
| Asset-class mixes per risk band | `BASE_MIX` in `src/advisor/engine.ts` |
| Equity caps by horizon | `equityCap()` in `src/advisor/engine.ts` |
| Colours and the glass look | the token block at the top of `src/app.css` |

Add a `role` to any member in `TEAM` and their card renders it automatically.

---

## Deploying with the AI working

GitHub Pages cannot run the server route that holds the API key, so the
assistant is disabled there. Vercel runs both the site and the route.

1. Push this folder to a GitHub repo.
2. On vercel.com: **Add New → Project → import the repo.** The preset is
   detected as *Vite*; leave the build settings alone.
3. **Settings → Environment Variables →** add `GEMINI_API_KEY` (and
   optionally `GEMINI_MODEL`). Redeploy.
4. Done. `api/chat.js` is picked up automatically as a serverless function.

The app resolves its assistant at runtime, so one build works everywhere:

| Where it runs | Assistant uses |
| --- | --- |
| Vercel / Netlify with the key set | your `/api/chat` route (Gemini) |
| Inside a Claude artifact | the platform `sample` capability, no key |
| GitHub Pages or a plain file | nothing — it says so and the rest still works |

Full detail, plus swapping to OpenAI or Claude and adding a database, is in
`INTEGRATION.md`.

## Notes and limits

- `three` is pinned to **0.149.0**. The temple renderer uses `outputEncoding`
  and `THREE.sRGBEncoding`, both removed after r152. Upgrading will break it.
- The three files under `src/shaders/` are registered ThreeUI source, placed
  byte-for-byte at their registered paths. The sibling-variant files
  (Yosemite, Presidio, Lake Louise) are placeholders — only `temple-night` is
  part of this bundle.
- `src/sakura/` is original work written for this project.
- This is an educational tool. It is not financial advice and not a substitute
  for a licensed adviser.
