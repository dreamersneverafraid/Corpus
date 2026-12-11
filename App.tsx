import { useState } from "react";
import { Scene } from "./Scene";
import { SakuraScene } from "./sakura/SakuraScene";
import { Advisor } from "./advisor/Advisor";

/* Add a `role` to any member and the card renders it; leave it off and the
   card stays a clean monogram. Colours are per-person so each card reads as
   its own thing rather than four of the same tile. */
export type Member = { name: string; role?: string; from: string; to: string };

export const TEAM: Member[] = [
  { name: "Bhavya", from: "#f7b7c6", to: "#d2607f" },
  { name: "Shobhit", from: "#f6cf92", to: "#d9893f" },
  { name: "Samaira", from: "#c9b4f3", to: "#8661d4" },
  { name: "Aradhya", from: "#9fe0d2", to: "#4da392" },
];

function Monogram({ member, size = 54 }: { member: Member; size?: number }) {
  return (
    <span
      className="monogram"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(155deg, ${member.from}, ${member.to})`,
        fontSize: size * 0.4,
      }}
      aria-hidden="true"
    >
      {member.name.slice(0, 1)}
    </span>
  );
}

type World = "sakura" | "temple";

export function App() {
  const [world, setWorld] = useState<World>("sakura");

  return (
    <>
      <header className="hero">
        {/* Two worlds share the hero. Sakura is original work for this
            project; the temple is the registered ThreeUI scene, used exactly
            as configured. Only the chosen one is mounted, so only one WebGL
            context is ever alive. */}
        {world === "sakura" ? <SakuraScene /> : <Scene />}

        <div className="hero-veil" aria-hidden="true" />

        <div className="hero-copy">
          <div className="bubble-pill eyebrow-pill">
            <span className="dot" />
            DNA Studios
          </div>

          <h1>
            Know where your
            <br />
            money should go.
          </h1>

          <p className="lede">
            Tell it your age, budget, timeline and how much risk you can stomach. It builds the allocation from your whole
            situation — not your age alone — and shows the reasoning at every step.
          </p>

          <div className="hero-actions">
            <a className="btn btn--primary" href="#profile">
              Build my plan
            </a>
            <a className="btn btn--glass" href="#calculators">
              Just the calculators
            </a>
          </div>

          <p className="hero-note">Educational tool · runs in your browser · not financial advice</p>
        </div>

        {/* world switcher — a floating glass segment, Apple-ish */}
        <div className="world-switch" role="group" aria-label="Background scene">
          <button
            className={world === "sakura" ? "is-on" : ""}
            onClick={() => setWorld("sakura")}
            aria-pressed={world === "sakura"}
          >
            Sakura dusk
          </button>
          <button
            className={world === "temple" ? "is-on" : ""}
            onClick={() => setWorld("temple")}
            aria-pressed={world === "temple"}
          >
            Temple night
          </button>
        </div>

        <a className="hero-scroll" href="#profile" aria-label="Scroll to the planner">
          <span />
        </a>
      </header>

      <main>
        <Advisor />

        <section className="advisor team-wrap" aria-labelledby="team-title">
          <section className="panel team-panel">
            <header className="panel-head">
              <div className="bubble-pill team-pill">
                <span className="dot" />
                DNA Studios
              </div>
              <h2 id="team-title">The people behind it</h2>
              <p>Built as a team project — design, the allocation engine, the 3D worlds and the write-up.</p>
            </header>

            <ul className="team-grid">
              {TEAM.map((m) => (
                <li className="team-card" key={m.name}>
                  <span className="team-glow" style={{ background: m.to }} aria-hidden="true" />
                  <Monogram member={m} />
                  <div className="team-meta">
                    <strong>{m.name}</strong>
                    {m.role ? <span>{m.role}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </section>
      </main>

      <footer className="site-foot">
        <div className="made-with">
          <div className="made-mark">
            <span className="made-dna">DNA</span>
            <span className="made-studios">STUDIOS</span>
          </div>
          <div className="made-text">
            <strong>Made with care by DNA Studios</strong>
            <ul className="made-names">
              {TEAM.map((m) => (
                <li key={m.name}>
                  <Monogram member={m} size={26} />
                  {m.name}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="foot-legal">
          Estimates only. No live market data. Not a substitute for a licensed financial adviser who knows your full
          circumstances.
        </p>
      </footer>
    </>
  );
}
