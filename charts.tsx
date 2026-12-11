import { useEffect, useMemo, useRef, useState } from "react";

/* All charts are hand-drawn SVG: no charting library, so nothing has to load
   from a CDN and every mark can be themed to the temple palette. */

function useReveal<T extends Element>(): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, shown];
}

/** Count a number up once it scrolls into view. */
export function Counter({ value, format }: { value: number; format: (n: number) => string }) {
  const [ref, shown] = useReveal<HTMLSpanElement>();
  const [n, setN] = useState(0);
  const reduced = useRef(false);
  useEffect(() => {
    reduced.current = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);
  useEffect(() => {
    if (!shown) return;
    if (reduced.current) {
      setN(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const dur = 900;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / dur);
      setN(value * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown, value]);
  return <span ref={ref}>{format(shown ? n : 0)}</span>;
}

export type DonutDatum = { label: string; value: number; color: string };

export function Donut({ data, size = 230, thickness = 26, centre }: { data: DonutDatum[]; size?: number; thickness?: number; centre?: React.ReactNode }) {
  const [ref, shown] = useReveal<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;

  let offset = 0;
  const arcs = data.map((d, i) => {
    const frac = d.value / total;
    const arc = { ...d, frac, dash: frac * c, offset: offset * c, i };
    offset += frac;
    return arc;
  });

  return (
    <div className="donut" ref={ref} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Portfolio allocation">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth={thickness} />
        {arcs.map((a) => (
          <circle
            key={a.label}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={a.color}
            strokeWidth={hover === a.i ? thickness + 6 : thickness}
            strokeDasharray={`${shown ? a.dash : 0} ${c}`}
            strokeDashoffset={-a.offset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{
              transition: `stroke-dasharray .9s cubic-bezier(.16,1,.3,1) ${a.i * 90}ms, stroke-width .2s ease`,
              opacity: hover === null || hover === a.i ? 1 : 0.35,
              cursor: "pointer",
            }}
            onMouseEnter={() => setHover(a.i)}
            onMouseLeave={() => setHover(null)}
          >
            <title>{`${a.label}: ${(a.frac * 100).toFixed(1)}%`}</title>
          </circle>
        ))}
      </svg>
      <div className="donut-centre">
        {hover !== null ? (
          <>
            <strong style={{ color: data[hover].color }}>{(arcs[hover].frac * 100).toFixed(1)}%</strong>
            <span>{data[hover].label}</span>
          </>
        ) : (
          centre
        )}
      </div>
    </div>
  );
}

export type Series = { year: number; value: number; invested: number };

export function ProjectionChart({
  base,
  low,
  high,
  format,
  height = 260,
}: {
  base: Series[];
  low: Series[];
  high: Series[];
  format: (n: number) => string;
  height?: number;
}) {
  const [ref, shown] = useReveal<HTMLDivElement>();
  const [idx, setIdx] = useState<number | null>(null);
  const W = 720;
  const H = height;
  const padL = 58;
  const padB = 28;
  const padT = 14;

  const maxY = Math.max(...high.map((d) => d.value), 1);
  const maxX = Math.max(...base.map((d) => d.year), 1);
  const x = (year: number) => padL + (year / maxX) * (W - padL - 14);
  const y = (v: number) => padT + (1 - v / maxY) * (H - padT - padB);

  const line = (s: Series[], pick: (d: Series) => number) =>
    s.map((d, i) => `${i ? "L" : "M"}${x(d.year).toFixed(1)},${y(pick(d)).toFixed(1)}`).join(" ");

  const bandPath =
    high.map((d, i) => `${i ? "L" : "M"}${x(d.year).toFixed(1)},${y(d.value).toFixed(1)}`).join(" ") +
    " " +
    [...low].reverse().map((d) => `L${x(d.year).toFixed(1)},${y(d.value).toFixed(1)}`).join(" ") +
    " Z";

  const ticks = 4;
  const active = idx === null ? null : base[Math.min(idx, base.length - 1)];

  return (
    <div className="chart-wrap" ref={ref}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={`projection ${shown ? "is-shown" : ""}`}
        role="img"
        aria-label="Projected value over time"
        onMouseLeave={() => setIdx(null)}
        onMouseMove={(e) => {
          const box = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - box.left) / box.width) * W;
          const year = Math.round(((px - padL) / (W - padL - 14)) * maxX);
          setIdx(Math.max(0, Math.min(base.length - 1, year)));
        }}
      >
        <defs>
          <linearGradient id="fillBase" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e3b341" stopOpacity=".34" />
            <stop offset="100%" stopColor="#e3b341" stopOpacity="0" />
          </linearGradient>
        </defs>

        {Array.from({ length: ticks + 1 }, (_, i) => {
          const v = (maxY / ticks) * i;
          return (
            <g key={i}>
              <line x1={padL} x2={W - 14} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.07)" />
              <text x={padL - 10} y={y(v) + 4} textAnchor="end" className="axis">
                {format(v)}
              </text>
            </g>
          );
        })}

        <path d={bandPath} fill="rgba(224,92,92,.14)" className="band" />
        <path d={line(base, (d) => d.value) + ` L${x(maxX)},${y(0)} L${padL},${y(0)} Z`} fill="url(#fillBase)" className="area" />
        <path d={line(base, (d) => d.invested)} fill="none" stroke="#6fa8dc" strokeWidth="1.6" strokeDasharray="5 5" className="draw" />
        <path d={line(base, (d) => d.value)} fill="none" stroke="#e3b341" strokeWidth="2.6" className="draw" />

        {base.map((d) =>
          d.year % Math.max(1, Math.round(maxX / 6)) === 0 ? (
            <text key={d.year} x={x(d.year)} y={H - 8} textAnchor="middle" className="axis">
              {d.year}y
            </text>
          ) : null,
        )}

        {active ? (
          <g>
            <line x1={x(active.year)} x2={x(active.year)} y1={padT} y2={H - padB} stroke="rgba(255,255,255,.3)" />
            <circle cx={x(active.year)} cy={y(active.value)} r="5" fill="#e3b341" />
            <circle cx={x(active.year)} cy={y(active.invested)} r="4" fill="#6fa8dc" />
          </g>
        ) : null}
      </svg>
      <div className="chart-legend">
        <span><i style={{ background: "#e3b341" }} /> Projected value</span>
        <span><i style={{ background: "#6fa8dc" }} /> Amount invested</span>
        <span><i style={{ background: "rgba(224,92,92,.4)" }} /> Range of outcomes</span>
      </div>
      {active ? (
        <div className="chart-readout">
          <strong>Year {active.year}</strong>
          <span>Invested {format(active.invested)}</span>
          <span className="pos">Projected {format(active.value)}</span>
          <span className="muted">
            Range {format(low[active.year]?.value ?? 0)} – {format(high[active.year]?.value ?? 0)}
          </span>
        </div>
      ) : (
        <div className="chart-readout muted">Hover the chart to read any year. The range is a plausible span, not a floor or a ceiling.</div>
      )}
    </div>
  );
}

export function RiskGauge({ score, label, color }: { score: number; label: string; color: string }) {
  const [ref, shown] = useReveal<HTMLDivElement>();
  const W = 260;
  const H = 150;
  const cx = W / 2;
  const cy = 128;
  const r = 96;
  const toXY = (frac: number) => {
    const a = Math.PI * (1 - frac);
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  };
  const arc = (from: number, to: number) => {
    const [x1, y1] = toXY(from);
    const [x2, y2] = toXY(to);
    return `M${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 0 1 ${x2.toFixed(1)},${y2.toFixed(1)}`;
  };
  const frac = Math.max(0, Math.min(1, score / 100));
  const shownFrac = shown ? frac : 0;
  const [nx, ny] = toXY(shownFrac);

  return (
    <div className="gauge" ref={ref}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Risk capacity ${score} out of 100`}>
        {[
          ["#7fd1c1", 0, 0.25],
          ["#6fa8dc", 0.25, 0.45],
          ["#e3b341", 0.45, 0.62],
          ["#f08a6b", 0.62, 0.8],
          ["#e05c5c", 0.8, 1],
        ].map(([col, a, b]) => (
          <path key={String(a)} d={arc(a as number, b as number)} stroke={col as string} strokeWidth="11" fill="none" opacity=".3" strokeLinecap="butt" />
        ))}
        <path
          d={arc(0, Math.max(0.001, shownFrac))}
          stroke={color}
          strokeWidth="11"
          fill="none"
          strokeLinecap="round"
          style={{ transition: "d .9s cubic-bezier(.16,1,.3,1)" }}
        />
        <line
          x1={cx}
          y1={cy}
          x2={nx}
          y2={ny}
          stroke="#e8eef2"
          strokeWidth="2.5"
          strokeLinecap="round"
          style={{ transition: "all .9s cubic-bezier(.16,1,.3,1)" }}
        />
        <circle cx={cx} cy={cy} r="6" fill="#e8eef2" />
      </svg>
      <div className="gauge-label">
        <strong style={{ color }}>{label}</strong>
        <span>Risk capacity {score}/100</span>
      </div>
    </div>
  );
}

export function Radar({
  axes,
  series,
}: {
  axes: string[];
  series: { name: string; color: string; values: number[] }[];
}) {
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 42;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / axes.length - Math.PI / 2;
    return [cx + Math.cos(a) * r * v, cy + Math.sin(a) * r * v];
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, Math.max(0.04, Math.min(1, v))).map((n) => n.toFixed(1)).join(",")).join(" ");

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="radar" role="img" aria-label="Comparison across criteria">
      {[0.25, 0.5, 0.75, 1].map((ring) => (
        <polygon
          key={ring}
          points={axes.map((_, i) => pt(i, ring).map((n) => n.toFixed(1)).join(",")).join(" ")}
          fill="none"
          stroke="rgba(255,255,255,.08)"
        />
      ))}
      {axes.map((a, i) => {
        const [x, y] = pt(i, 1.2);
        return (
          <text key={a} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="axis">
            {a}
          </text>
        );
      })}
      {series.map((s) => (
        <g key={s.name}>
          <polygon points={poly(s.values)} fill={s.color} fillOpacity=".16" stroke={s.color} strokeWidth="2" />
        </g>
      ))}
    </svg>
  );
}

export function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const [ref, shown] = useReveal<HTMLDivElement>();
  const w = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="bar" ref={ref}>
      <i style={{ width: shown ? `${w}%` : 0, background: color }} />
    </div>
  );
}

export function useFormatters(symbol: string) {
  return useMemo(() => {
    const compact = (n: number) => {
      const abs = Math.abs(n);
      if (symbol === "₹") {
        if (abs >= 1e7) return `${symbol}${(n / 1e7).toFixed(2)} cr`;
        if (abs >= 1e5) return `${symbol}${(n / 1e5).toFixed(2)} L`;
        if (abs >= 1e3) return `${symbol}${(n / 1e3).toFixed(1)}k`;
        return `${symbol}${Math.round(n)}`;
      }
      if (abs >= 1e9) return `${symbol}${(n / 1e9).toFixed(2)}B`;
      if (abs >= 1e6) return `${symbol}${(n / 1e6).toFixed(2)}M`;
      if (abs >= 1e3) return `${symbol}${(n / 1e3).toFixed(1)}k`;
      return `${symbol}${Math.round(n)}`;
    };
    const full = (n: number) =>
      `${symbol}${Math.round(n).toLocaleString(symbol === "₹" ? "en-IN" : "en-US")}`;
    return { compact, full };
  }, [symbol]);
}
