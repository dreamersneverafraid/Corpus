import { useMemo, useState } from "react";
import { Assistant } from "./Assistant";
import { Calculators } from "./Calculators";
import { Bar, Counter, Donut, ProjectionChart, Radar, RiskGauge, useFormatters } from "./charts";
import { alternativesFor, analyseGoals, assessRisk, planAllocation, portfolioReturn, productReturn, recommend } from "./engine";
import { excludedProducts } from "./catalog";
import { projectionSeries, realValue } from "./calculators";
import {
  ASSET_META,
  COUNTRIES,
  DEFAULT_ASSUMPTIONS,
  RISK_BAND_META,
  type Assumptions,
  type CountryCode,
  type Goal,
  type Product,
  type Profile,
} from "./types";

const PREFERENCES = [
  { id: "tax_saving", label: "Tax efficiency" },
  { id: "government", label: "Government-backed" },
  { id: "no_lockin", label: "No lock-in" },
  { id: "low_cost", label: "Low fees" },
  { id: "esg", label: "Ethical screening" },
];

const DEFAULT_PROFILE: Profile = {
  age: 26,
  country: "IN",
  monthlyIncome: 80000,
  monthlyExpenses: 40000,
  existingSavings: 150000,
  dependents: 0,
  lumpsum: 500000,
  monthlyCapacity: 20000,
  durationYears: 10,
  goals: [{ id: "g1", label: "House deposit", targetAmount: 2000000, years: 10 }],
  riskTolerance: "moderate",
  liquidityNeed: "medium",
  returnStyle: "mixed",
  preferences: ["low_cost"],
};

const todayISO = () => new Date().toISOString().slice(0, 10);

export function Advisor() {
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [assumptions, setAssumptions] = useState<Assumptions>({ ...DEFAULT_ASSUMPTIONS, asOf: todayISO() });
  const [submitted, setSubmitted] = useState(false);
  const [openRec, setOpenRec] = useState<string | null>(null);
  const [compare, setCompare] = useState<string[]>([]);
  const [showAssumptions, setShowAssumptions] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);

  const country = COUNTRIES.find((c) => c.code === profile.country) ?? COUNTRIES[0];
  const symbol = country.symbol || "";
  const f = useFormatters(symbol);

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => setProfile((p) => ({ ...p, [key]: value }));

  const analysis = useMemo(() => {
    const risk = assessRisk(profile);
    const plan = planAllocation(profile, risk);
    const recs = recommend(profile, assumptions, risk, plan);
    const ret = portfolioReturn(recs);
    const goals = analyseGoals(profile, assumptions, ret, plan);
    return { risk, plan, recs, ret, goals };
  }, [profile, assumptions]);

  const { risk, plan, recs, ret, goals } = analysis;
  const bandMeta = RISK_BAND_META[risk.effectiveBand];

  const series = useMemo(() => {
    const mk = (rate: number) =>
      projectionSeries({
        lumpsum: plan.investableLumpsum,
        monthly: plan.monthlyInvestable,
        annualPercent: rate,
        years: profile.durationYears,
      });
    return { low: mk(ret.low), base: mk(ret.base), high: mk(ret.high) };
  }, [plan, ret, profile.durationYears]);

  const finalValue = series.base[series.base.length - 1]?.value ?? 0;
  const totalInvested = series.base[series.base.length - 1]?.invested ?? 0;

  const compareProducts: Product[] = useMemo(
    () => recs.filter((r) => compare.includes(r.product.id)).map((r) => r.product),
    [compare, recs],
  );

  const toggleCompare = (id: string) =>
    setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 3 ? c : [...c, id]));

  const contextForAssistant = useMemo(() => {
    const lines = [
      `Currency: ${country.currency || "unspecified"} (${symbol || "no symbol"}). Country: ${country.name}.`,
      `Age ${profile.age}, ${profile.dependents} dependants.`,
      `Monthly income ${profile.monthlyIncome ?? "not given"}, monthly expenses ${profile.monthlyExpenses}.`,
      `Lump sum available ${profile.lumpsum}, monthly capacity ${profile.monthlyCapacity}, horizon ${profile.durationYears} years.`,
      `Stated risk tolerance ${profile.riskTolerance}; liquidity need ${profile.liquidityNeed}; prefers ${profile.returnStyle} returns.`,
      `Assessed risk capacity ${risk.capacityScore}/100 → effective profile: ${bandMeta.label}.`,
      `Emergency buffer held back: ${plan.emergencyFromLumpsum}; investable lump sum: ${plan.investableLumpsum}.`,
      `Allocation: ${plan.slices.map((s) => `${ASSET_META[s.assetClass].label} ${s.percent.toFixed(0)}%`).join(", ")}.`,
      `Recommended holdings: ${recs.map((r) => `${r.product.name} (${f.full(r.amount)} lump + ${f.full(r.monthly)}/mo)`).join("; ")}.`,
      `Blended expected return ${ret.base.toFixed(1)}% (range ${ret.low.toFixed(1)}–${ret.high.toFixed(1)}%).`,
      `Assumptions as of ${assumptions.asOf}: inflation ${assumptions.inflation}%, FD ${assumptions.bankFD}%, equity index ${assumptions.equityIndex}%.`,
      `Goals: ${profile.goals.map((g) => `${g.label} — ${g.targetAmount} in ${g.years}y`).join("; ") || "none stated"}.`,
      "All rates are user-editable assumptions. No live market data is available to this page.",
    ];
    return lines.join("\n");
  }, [profile, risk, plan, recs, ret, assumptions, country, symbol, bandMeta, f]);

  const addGoal = () =>
    set("goals", [...profile.goals, { id: `g${Date.now()}`, label: "New goal", targetAmount: 500000, years: 5 }]);
  const updateGoal = (id: string, patch: Partial<Goal>) =>
    set("goals", profile.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const removeGoal = (id: string) => set("goals", profile.goals.filter((g) => g.id !== id));

  const excluded = excludedProducts(profile.country, profile.age);

  const downloadReport = async () => {
    const report = buildReport({ profile, assumptions, risk, plan, recs, ret, goals, country, f });
    try {
      const downloads = (await window.claude?.use("downloads")) as
        | { save: (a: { filename: string; data: string | Blob }) => Promise<unknown> }
        | null;
      if (downloads) {
        await downloads.save({ filename: "investment-plan.md", data: report });
        return;
      }
    } catch {
      /* fall through to clipboard */
    }
    try {
      await navigator.clipboard.writeText(report);
      alertless("Report copied to the clipboard.");
    } catch {
      alertless("Could not save or copy the report in this view.");
    }
  };

  const [toast, setToast] = useState("");
  const alertless = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(""), 3200);
  };

  return (
    <div className="advisor" id="plan">
      {/* ------------------------------------------------------- profile */}
      <section className="panel" id="profile">
        <header className="panel-head">
          <h2>Your financial profile</h2>
          <p>Nothing here leaves your browser. There is no account and no server storing any of it.</p>
        </header>

        <div className="grid grid--3">
          <label className="field">
            <span>Age</span>
            <input type="number" min={18} max={90} value={profile.age} onChange={(e) => set("age", Number(e.target.value))} />
          </label>
          <label className="field">
            <span>Country</span>
            <select value={profile.country} onChange={(e) => set("country", e.target.value as CountryCode)}>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} {c.currency ? `(${c.currency})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Dependants</span>
            <input type="number" min={0} max={10} value={profile.dependents} onChange={(e) => set("dependents", Number(e.target.value))} />
          </label>

          <label className="field">
            <span>Monthly income <em>optional</em></span>
            <input
              type="number"
              min={0}
              value={profile.monthlyIncome ?? ""}
              placeholder="—"
              onChange={(e) => set("monthlyIncome", e.target.value === "" ? null : Number(e.target.value))}
            />
          </label>
          <label className="field">
            <span>Monthly expenses</span>
            <input type="number" min={0} value={profile.monthlyExpenses} onChange={(e) => set("monthlyExpenses", Number(e.target.value))} />
          </label>
          <label className="field">
            <span>Existing savings <em>optional</em></span>
            <input
              type="number"
              min={0}
              value={profile.existingSavings ?? ""}
              placeholder="—"
              onChange={(e) => set("existingSavings", e.target.value === "" ? null : Number(e.target.value))}
            />
          </label>

          <label className="field">
            <span>Lump sum to invest</span>
            <input type="number" min={0} value={profile.lumpsum} onChange={(e) => set("lumpsum", Number(e.target.value))} />
          </label>
          <label className="field">
            <span>Monthly investment capacity</span>
            <input type="number" min={0} value={profile.monthlyCapacity} onChange={(e) => set("monthlyCapacity", Number(e.target.value))} />
          </label>
          <label className="field">
            <span>Investment duration (years)</span>
            <input type="number" min={1} max={40} value={profile.durationYears} onChange={(e) => set("durationYears", Number(e.target.value))} />
          </label>
        </div>

        <div className="grid grid--3 grid--choices">
          <div className="field">
            <span>Risk tolerance</span>
            <div className="seg">
              {(["low", "moderate", "high"] as const).map((r) => (
                <button key={r} className={profile.riskTolerance === r ? "is-on" : ""} onClick={() => set("riskTolerance", r)}>
                  {r[0].toUpperCase() + r.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>How quickly might you need the money?</span>
            <div className="seg">
              {([["high", "At short notice"], ["medium", "Maybe partly"], ["low", "Not until the end"]] as const).map(([v, l]) => (
                <button key={v} className={profile.liquidityNeed === v ? "is-on" : ""} onClick={() => set("liquidityNeed", v)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Fixed returns or market-linked growth?</span>
            <div className="seg">
              {([["fixed", "Fixed"], ["mixed", "A mix"], ["market", "Market-linked"]] as const).map(([v, l]) => (
                <button key={v} className={profile.returnStyle === v ? "is-on" : ""} onClick={() => set("returnStyle", v)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="field">
          <span>Preferences</span>
          <div className="chips">
            {PREFERENCES.map((p) => (
              <button
                key={p.id}
                className={profile.preferences.includes(p.id) ? "chip is-on" : "chip"}
                onClick={() =>
                  set(
                    "preferences",
                    profile.preferences.includes(p.id)
                      ? profile.preferences.filter((x) => x !== p.id)
                      : [...profile.preferences, p.id],
                  )
                }
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Goals &amp; future requirements</span>
          <div className="goals">
            {profile.goals.map((g) => (
              <div className="goal-row" key={g.id}>
                <input value={g.label} onChange={(e) => updateGoal(g.id, { label: e.target.value })} aria-label="Goal name" />
                <input
                  type="number"
                  value={g.targetAmount}
                  onChange={(e) => updateGoal(g.id, { targetAmount: Number(e.target.value) })}
                  aria-label="Target amount in today's money"
                />
                <input
                  type="number"
                  value={g.years}
                  min={1}
                  max={40}
                  onChange={(e) => updateGoal(g.id, { years: Number(e.target.value) })}
                  aria-label="Years"
                />
                <button className="ghost" onClick={() => removeGoal(g.id)} aria-label={`Remove ${g.label}`}>
                  ×
                </button>
              </div>
            ))}
            <button className="ghost add" onClick={addGoal}>
              + Add a goal
            </button>
          </div>
          <small className="hint">Target amounts are in today's money — inflation is applied for you.</small>
        </div>

        <button className="cta" onClick={() => { setSubmitted(true); document.getElementById("analysis")?.scrollIntoView({ behavior: "smooth" }); }}>
          Analyse my profile
        </button>
      </section>

      {submitted ? (
        <>
          {/* ---------------------------------------------------- analysis */}
          <section className="panel" id="analysis">
            <header className="panel-head">
              <h2>Risk assessment</h2>
              <p>Built from five factors. Age is deliberately the smallest of them.</p>
            </header>

            <div className="risk-layout">
              <RiskGauge
                score={risk.capacityScore}
                label={RISK_BAND_META[risk.capacityBand].label}
                color={RISK_BAND_META[risk.capacityBand].color}
              />
              <div className="factors">
                {risk.factors.map((fac) => (
                  <div className="factor" key={fac.label}>
                    <div className="factor-top">
                      <strong>{fac.label}</strong>
                      <span className="weight">weight {fac.weight}%</span>
                    </div>
                    <Bar value={fac.score * 100} max={100} color={RISK_BAND_META[risk.capacityBand].color} />
                    <small>{fac.detail}</small>
                  </div>
                ))}
              </div>
            </div>

            <div className="band-compare">
              <div>
                <span>Capacity to take risk</span>
                <strong style={{ color: RISK_BAND_META[risk.capacityBand].color }}>{RISK_BAND_META[risk.capacityBand].label}</strong>
              </div>
              <div>
                <span>Your stated comfort</span>
                <strong style={{ color: RISK_BAND_META[risk.toleranceBand].color }}>{RISK_BAND_META[risk.toleranceBand].label}</strong>
              </div>
              <div className="band-final">
                <span>Plan is built for</span>
                <strong style={{ color: bandMeta.color }}>{bandMeta.label}</strong>
              </div>
            </div>

            {risk.notes.length ? (
              <ul className="notes">
                {risk.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            ) : null}
          </section>

          {/* -------------------------------------------------- allocation */}
          <section className="panel" id="allocation">
            <header className="panel-head">
              <h2>Portfolio allocation</h2>
              <p>
                {f.full(plan.investableLumpsum)} of lump sum
                {plan.monthlyInvestable > 0 ? ` plus ${f.full(plan.monthlyInvestable)} a month` : ""}, spread by asset class.
              </p>
            </header>

            {plan.emergencyFromLumpsum > 0 ? (
              <div className="callout callout--warn">
                <strong>Emergency buffer first.</strong> You have {f.full(plan.emergencyExisting)} set aside and a target of{" "}
                {f.full(plan.emergencyTarget)} ({plan.emergencyTargetMonths} months of expenses). The plan holds back{" "}
                {f.full(plan.emergencyFromLumpsum)} as accessible cash before investing anything else.
              </div>
            ) : (
              <div className="callout callout--ok">
                <strong>Emergency buffer is covered.</strong> Your existing savings already meet the{" "}
                {plan.emergencyTargetMonths}-month target of {f.full(plan.emergencyTarget)}, so the whole lump sum is available to invest.
              </div>
            )}

            <div className="alloc-layout">
              <Donut
                data={plan.slices.map((s) => ({
                  label: ASSET_META[s.assetClass].label,
                  value: s.percent,
                  color: ASSET_META[s.assetClass].color,
                }))}
                centre={
                  <>
                    <strong>{f.compact(plan.investableLumpsum)}</strong>
                    <span>to allocate</span>
                  </>
                }
              />
              <table className="alloc-table">
                <thead>
                  <tr>
                    <th>Asset class</th>
                    <th>Share</th>
                    <th>Lump sum</th>
                    <th>Monthly</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.slices.map((s) => (
                    <tr key={s.assetClass}>
                      <td>
                        <i className="swatch" style={{ background: ASSET_META[s.assetClass].color }} />
                        <div>
                          <strong>{ASSET_META[s.assetClass].label}</strong>
                          <small>{ASSET_META[s.assetClass].blurb}</small>
                        </div>
                      </td>
                      <td>{s.percent.toFixed(1)}%</td>
                      <td>{f.full(s.amount)}</td>
                      <td>{s.monthly > 0 ? f.full(s.monthly) : "—"}</td>
                    </tr>
                  ))}
                  <tr className="total">
                    <td>Total</td>
                    <td>100%</td>
                    <td>{f.full(plan.slices.reduce((a, s) => a + s.amount, 0))}</td>
                    <td>{f.full(plan.slices.reduce((a, s) => a + s.monthly, 0))}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {plan.unallocated > 0 ? (
              <p className="hint">
                {f.full(plan.unallocated)} is left unallocated by rounding — allocations are rounded down so the total can never
                exceed what you have.
              </p>
            ) : null}

            {plan.constraints.length ? (
              <ul className="notes">
                {plan.constraints.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            ) : null}
          </section>

          {/* --------------------------------------------- recommendations */}
          <section className="panel" id="recommendations">
            <header className="panel-head">
              <h2>Recommended investments</h2>
              <p>Ranked by how much of your money they take, then by how well they fit. Tick up to three to compare.</p>
            </header>

            <div className="recs">
              {recs.map((r) => {
                const open = openRec === r.product.id;
                const alts = alternativesFor(r.assetClass, profile, assumptions, risk, [r.product.id]).slice(0, 3);
                return (
                  <article className={`rec ${open ? "is-open" : ""}`} key={r.product.id + r.assetClass}>
                    <div className="rec-head">
                      <div className="rec-rank">{r.rank}</div>
                      <div className="rec-title">
                        <h3>{r.product.name}</h3>
                        <span className="tag">{r.product.category}</span>
                        <span className="tag tag--class" style={{ color: ASSET_META[r.assetClass].color }}>
                          {ASSET_META[r.assetClass].label}
                        </span>
                      </div>
                      <div className="rec-amount">
                        <strong>{f.full(r.amount)}</strong>
                        {r.monthly > 0 ? <span>+ {f.full(r.monthly)}/mo</span> : null}
                      </div>
                    </div>

                    <div className="rec-stats">
                      <div>
                        <span>Expected return</span>
                        <b>
                          {r.returnLow.toFixed(1)}–{r.returnHigh.toFixed(1)}%
                        </b>
                        <small>not guaranteed</small>
                      </div>
                      <div>
                        <span>Risk</span>
                        <b className={`risk-${r.product.risk}`}>{"●".repeat(r.product.risk)}<em>{"●".repeat(5 - r.product.risk)}</em></b>
                        <small>{r.product.marketLinked ? "market-linked" : "fixed return"}</small>
                      </div>
                      <div>
                        <span>Liquidity</span>
                        <b>{r.product.liquidity}</b>
                        <small>{r.product.lockInYears ? `${r.product.lockInYears}y lock-in` : "no lock-in"}</small>
                      </div>
                      <div>
                        <span>Duration</span>
                        <b>{profile.durationYears}y</b>
                        <small>min {r.product.minHorizonYears}y</small>
                      </div>
                      <div>
                        <span>Projected</span>
                        <b>{f.compact(r.projected.base)}</b>
                        <small>
                          {f.compact(r.projected.low)}–{f.compact(r.projected.high)}
                        </small>
                      </div>
                    </div>

                    <div className="rec-actions">
                      <button className="ghost" onClick={() => setOpenRec(open ? null : r.product.id)}>
                        {open ? "Hide detail" : "Why this, pros & cons"}
                      </button>
                      <label className="cmp">
                        <input
                          type="checkbox"
                          checked={compare.includes(r.product.id)}
                          onChange={() => toggleCompare(r.product.id)}
                          disabled={!compare.includes(r.product.id) && compare.length >= 3}
                        />
                        Compare
                      </label>
                    </div>

                    {open ? (
                      <div className="rec-detail">
                        <div className="why">
                          <h4>Why this matches your profile</h4>
                          <ul>
                            {r.reasons.length ? r.reasons.map((x) => <li key={x}>{x}</li>) : <li>Fits the {ASSET_META[r.assetClass].label.toLowerCase()} part of your allocation.</li>}
                          </ul>
                          {r.cautions.length ? (
                            <>
                              <h4 className="warn">Watch out for</h4>
                              <ul className="warn">
                                {r.cautions.map((x) => (
                                  <li key={x}>{x}</li>
                                ))}
                              </ul>
                            </>
                          ) : null}
                        </div>
                        <div className="proscons">
                          <div>
                            <h4>Advantages</h4>
                            <ul>{r.product.pros.map((p) => <li key={p}>{p}</li>)}</ul>
                          </div>
                          <div>
                            <h4>Disadvantages</h4>
                            <ul>{r.product.cons.map((p) => <li key={p}>{p}</li>)}</ul>
                          </div>
                        </div>
                        <dl className="facts">
                          <div><dt>Tax</dt><dd>{r.product.taxNote}</dd></div>
                          <div><dt>Fees</dt><dd>{r.product.fees}</dd></div>
                          <div><dt>Withdrawal</dt><dd>{r.product.withdrawal}</dd></div>
                          <div><dt>Indicative minimum</dt><dd>{r.product.minInvestment ? f.full(r.product.minInvestment) : "None"}</dd></div>
                        </dl>
                        {alts.length ? (
                          <div className="alts">
                            <h4>Alternatives in the same slot</h4>
                            <ul>
                              {alts.map((a) => (
                                <li key={a.product.id}>
                                  <strong>{a.product.name}</strong> — about {a.returnBase.toFixed(1)}% central estimate,{" "}
                                  {a.product.lockInYears ? `${a.product.lockInYears}y lock-in` : "no lock-in"}, {a.product.liquidity} liquidity.
                                  {a.cautions[0] ? ` ${a.cautions[0]}` : ""}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>

            {excluded.length ? (
              <details className="excluded">
                <summary>{excluded.length} products were excluded for you</summary>
                <ul>
                  {excluded.map((e) => (
                    <li key={e.product.id}>
                      <strong>{e.product.name}</strong> — {e.reason}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>

          {/* --------------------------------------------------- comparison */}
          <section className="panel" id="compare">
            <header className="panel-head">
              <h2>Compare side by side</h2>
              <p>Tick up to three recommendations above to line them up here.</p>
            </header>

            {compareProducts.length < 2 ? (
              <p className="empty">Select at least two investments to compare.</p>
            ) : (
              <div className="compare-layout">
                <div className="compare-table-wrap">
                  <table className="compare-table">
                    <thead>
                      <tr>
                        <th>Criterion</th>
                        {compareProducts.map((p) => (
                          <th key={p.id}>{p.name}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ["Potential return", (p: Product) => {
                          const r = productReturn(p, assumptions);
                          return `${r.low.toFixed(1)}–${r.high.toFixed(1)}%`;
                        }],
                        ["Risk level", (p: Product) => `${p.risk}/5 ${p.marketLinked ? "(market-linked)" : "(fixed)"}`],
                        ["Lock-in", (p: Product) => (p.lockInYears ? `${p.lockInYears} years` : "None")],
                        ["Withdrawal", (p: Product) => p.withdrawal],
                        ["Fees & charges", (p: Product) => p.fees],
                        ["Taxation", (p: Product) => p.taxNote],
                        ["Liquidity", (p: Product) => p.liquidity],
                        ["Indicative minimum", (p: Product) => (p.minInvestment ? f.full(p.minInvestment) : "None")],
                        ["Suits a horizon of", (p: Product) => `${p.minHorizonYears}+ years`],
                        ["Main advantage", (p: Product) => p.pros[0] ?? "—"],
                        ["Main drawback", (p: Product) => p.cons[0] ?? "—"],
                      ].map(([label, get]) => (
                        <tr key={label as string}>
                          <th scope="row">{label as string}</th>
                          {compareProducts.map((p) => (
                            <td key={p.id}>{(get as (x: Product) => string)(p)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="compare-side">
                  <Radar
                    axes={["Return", "Safety", "Liquidity", "Tax ease", "Low cost"]}
                    series={compareProducts.map((p, i) => {
                      const r = productReturn(p, assumptions);
                      return {
                        name: p.name,
                        color: ["#e3b341", "#6fa8dc", "#e05c5c"][i],
                        values: [
                          Math.min(1, r.base / 15),
                          1 - (p.risk - 1) / 4,
                          { high: 1, medium: 0.6, low: 0.25 }[p.liquidity],
                          /\b(exempt|tax-free|80C|80CCD)\b/i.test(p.taxNote) ? 0.95 : 0.45,
                          /(0\.1|0\.2|0\.3|lowest|Negligible|None)/i.test(p.fees) ? 0.9 : 0.5,
                        ],
                      };
                    })}
                  />
                  <div className="radar-key">
                    {compareProducts.map((p, i) => (
                      <span key={p.id}>
                        <i style={{ background: ["#e3b341", "#6fa8dc", "#e05c5c"][i] }} />
                        {p.name}
                      </span>
                    ))}
                  </div>
                  <div className="verdict">
                    <h4>Which suits your stated goals</h4>
                    <p>{compareVerdict(compareProducts, profile, assumptions)}</p>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* --------------------------------------------------- projection */}
          <section className="panel" id="projection">
            <header className="panel-head">
              <h2>Where this could end up</h2>
              <p>
                Blended expected return {ret.base.toFixed(1)}% a year, with a plausible range of {ret.low.toFixed(1)}% to{" "}
                {ret.high.toFixed(1)}%. These are estimates from your assumptions, not forecasts.
              </p>
            </header>

            <div className="kpis">
              <div className="kpi">
                <span>Total invested over {profile.durationYears} years</span>
                <strong><Counter value={totalInvested} format={f.compact} /></strong>
              </div>
              <div className="kpi kpi--accent">
                <span>Projected value</span>
                <strong><Counter value={finalValue} format={f.compact} /></strong>
              </div>
              <div className="kpi">
                <span>In today's money</span>
                <strong><Counter value={realValue(finalValue, assumptions.inflation, profile.durationYears)} format={f.compact} /></strong>
              </div>
              <div className="kpi">
                <span>Range of outcomes</span>
                <strong>
                  {f.compact(series.low[series.low.length - 1]?.value ?? 0)} – {f.compact(series.high[series.high.length - 1]?.value ?? 0)}
                </strong>
              </div>
            </div>

            <ProjectionChart base={series.base} low={series.low} high={series.high} format={f.compact} />

            {goals.length ? (
              <div className="goal-verdicts">
                <h3>Are your goals realistic?</h3>
                {goals.map((g) => (
                  <div className={`goal-verdict ${g.achievable ? "ok" : "short"}`} key={g.goal.label}>
                    <div className="goal-verdict-head">
                      <strong>{g.goal.label}</strong>
                      <span>{g.achievable ? "On track" : "Shortfall"}</span>
                    </div>
                    <div className="goal-nums">
                      <span>Needs {f.full(g.inflatedTarget)} in {g.goal.years}y <em>(inflation-adjusted)</em></span>
                      <span>Plan reaches {f.full(g.projected)}</span>
                      {!g.achievable ? <span className="need">Monthly needed: {f.full(g.requiredMonthly)}</span> : null}
                    </div>
                    <p>{g.verdict}</p>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          {/* -------------------------------------------------- assumptions */}
          <section className="panel" id="assumptions">
            <header className="panel-head">
              <h2>Assumptions behind every number</h2>
              <p className="warn-text">
                This page cannot reach a market data feed, so none of these are live. They are starting estimates — change them
                to today's real figures and everything above recalculates.
              </p>
            </header>

            <button className="ghost" onClick={() => setShowAssumptions((s) => !s)}>
              {showAssumptions ? "Hide rates" : "Edit rates"}
            </button>

            <div className="asof">
              <label className="field">
                <span>Figures accurate as of</span>
                <input type="date" value={assumptions.asOf} onChange={(e) => setAssumptions({ ...assumptions, asOf: e.target.value })} />
              </label>
              <p className="hint">Set this to the date you checked the rates, so the report says when the numbers were true.</p>
            </div>

            {showAssumptions ? (
              <div className="grid grid--4 assumption-grid">
                {(
                  [
                    ["inflation", "Inflation"],
                    ["savingsRate", "Savings account"],
                    ["liquidFund", "Liquid fund"],
                    ["bankFD", "Bank FD"],
                    ["corporateFD", "Corporate FD"],
                    ["recurringDeposit", "Recurring deposit"],
                    ["tBill", "Treasury bill"],
                    ["govBond", "Government bond"],
                    ["debtFund", "Debt fund"],
                    ["ppf", "PPF"],
                    ["nps", "NPS"],
                    ["gold", "Gold"],
                    ["equityIndex", "Index fund"],
                    ["equityDiversified", "Diversified equity"],
                    ["equityMidSmall", "Mid & small cap"],
                  ] as [keyof Assumptions, string][]
                ).map(([key, label]) => (
                  <label className="field" key={key}>
                    <span>{label}</span>
                    <input
                      type="number"
                      step={0.1}
                      value={assumptions[key] as number}
                      onChange={(e) => setAssumptions({ ...assumptions, [key]: Number(e.target.value) })}
                    />
                  </label>
                ))}
              </div>
            ) : null}
          </section>

          {/* ------------------------------------------------------- report */}
          <section className="panel" id="report">
            <header className="panel-head">
              <h2>Your recommendation report</h2>
              <p>A complete written summary of everything above.</p>
            </header>
            <button className="cta" onClick={downloadReport}>
              Download the report
            </button>
            {toast ? <p className="toast">{toast}</p> : null}
            <pre className="report-preview">
              {buildReport({ profile, assumptions, risk, plan, recs, ret, goals, country, f }).slice(0, 1400)}…
            </pre>
          </section>
        </>
      ) : null}

      {/* ---------------------------------------------------- calculators */}
      <section className="panel" id="calculators">
        <header className="panel-head">
          <h2>Calculators</h2>
          <p>Independent of the plan above — change anything and see the effect immediately.</p>
        </header>
        <Calculators symbol={symbol} inflation={assumptions.inflation} />
      </section>

      {/* ------------------------------------------------------- assistant */}
      <section className="panel" id="assistant">
        <header className="panel-head panel-head--row">
          <div>
            <h2>Ask about your plan</h2>
            <p>
              Optional. Everything above is worked out by plain arithmetic in your browser — this is the one part that
              sends text to an AI model.
            </p>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={aiEnabled}
              onChange={(e) => setAiEnabled(e.target.checked)}
              aria-label="Enable the AI assistant"
            />
            <span className="switch-track" aria-hidden="true"><span className="switch-knob" /></span>
            <span className="switch-label">{aiEnabled ? "AI on" : "AI off"}</span>
          </label>
        </header>
        {aiEnabled ? (
          <Assistant context={contextForAssistant} />
        ) : (
          <div className="ai-off">
            <p>
              Turn this on to ask questions in plain language. Your profile and the allocation above are sent with each
              question so the answers are specific to you. Nothing is sent while this is off.
            </p>
          </div>
        )}
      </section>

      <section className="panel panel--disclaimer">
        <h2>Before you act on any of this</h2>
        <ul>
          <li>Every return figure here is an <strong>estimate</strong> produced from assumptions you can edit. Nothing is guaranteed.</li>
          <li>Market-linked investments can lose money, including for long stretches. A 30–50% fall in equities has happened before and will happen again.</li>
          <li>Past performance does not predict future returns, and no recommendation here is made because something performed well recently.</li>
          <li>Tax rules, scheme availability and interest rates change. Verify the current position before investing.</li>
          <li>This page has no live market data. The rates shown are the ones you entered, as of the date you set.</li>
          <li>This is an educational tool, not financial advice, and it is not a substitute for a qualified, licensed financial adviser who knows your full circumstances.</li>
          <li>Your inputs stay in your browser. Nothing is transmitted or stored, except the text you choose to send to the assistant.</li>
        </ul>
      </section>
    </div>
  );
}

function compareVerdict(products: Product[], profile: Profile, assumptions: Assumptions): string {
  if (products.length < 2) return "";
  const scored = products.map((p) => {
    const r = productReturn(p, assumptions);
    const horizonOk = p.minHorizonYears <= profile.durationYears && p.lockInYears <= profile.durationYears;
    const liquidityOk = profile.liquidityNeed !== "high" || p.liquidity !== "low";
    return { p, r, horizonOk, liquidityOk };
  });

  const viable = scored.filter((s) => s.horizonOk && s.liquidityOk);
  const blocked = scored.filter((s) => !s.horizonOk || !s.liquidityOk);

  if (!viable.length) {
    return `None of these sits comfortably with a ${profile.durationYears}-year horizon and your stated liquidity needs. Shorten the lock-in or lengthen the horizon.`;
  }

  const best = viable.sort((a, b) => {
    if (profile.returnStyle === "fixed") return a.p.risk - b.p.risk || b.r.base - a.r.base;
    if (profile.riskTolerance === "low") return a.p.risk - b.p.risk;
    return b.r.base - a.r.base;
  })[0];

  const parts: string[] = [];
  parts.push(
    profile.returnStyle === "fixed" || profile.riskTolerance === "low"
      ? `For your profile, ${best.p.name} is the better fit: you asked for predictability, and it carries the lower risk of these at ${best.r.base.toFixed(1)}% central estimate.`
      : `For your profile, ${best.p.name} is the better fit on expected return at about ${best.r.base.toFixed(1)}% a year over ${profile.durationYears} years — accepting that it can fall in the short run.`,
  );
  for (const b of blocked) {
    parts.push(
      !b.horizonOk
        ? `${b.p.name} does not suit this horizon: it wants ${Math.max(b.p.minHorizonYears, b.p.lockInYears)}+ years.`
        : `${b.p.name} is hard to exit quickly, which conflicts with needing the money at short notice.`,
    );
  }
  parts.push("Higher expected return always travels with a wider range of outcomes — including worse ones.");
  return parts.join(" ");
}

function buildReport(args: {
  profile: Profile;
  assumptions: Assumptions;
  risk: ReturnType<typeof assessRisk>;
  plan: ReturnType<typeof planAllocation>;
  recs: ReturnType<typeof recommend>;
  ret: { low: number; base: number; high: number };
  goals: ReturnType<typeof analyseGoals>;
  country: (typeof COUNTRIES)[number];
  f: { full: (n: number) => string; compact: (n: number) => string };
}): string {
  const { profile, assumptions, risk, plan, recs, ret, goals, country, f } = args;
  const L: string[] = [];
  const band = RISK_BAND_META[risk.effectiveBand].label;

  L.push("# Personal investment plan");
  L.push("");
  L.push(`Generated ${new Date().toLocaleString()} · rates as of ${assumptions.asOf || "not set"} · ${country.name}`);
  L.push("");
  L.push("> Educational estimate, not financial advice. No live market data was used. All returns are estimates and are not guaranteed.");
  L.push("");

  L.push("## 1. Financial profile");
  L.push("");
  L.push(`- Age ${profile.age}, ${profile.dependents} dependant(s)`);
  L.push(`- Monthly income: ${profile.monthlyIncome === null ? "not provided" : f.full(profile.monthlyIncome)}`);
  L.push(`- Monthly expenses: ${f.full(profile.monthlyExpenses)}`);
  L.push(`- Existing savings: ${profile.existingSavings === null ? "not provided" : f.full(profile.existingSavings)}`);
  L.push(`- Lump sum: ${f.full(profile.lumpsum)}; monthly capacity: ${f.full(profile.monthlyCapacity)}`);
  L.push(`- Horizon: ${profile.durationYears} years`);
  L.push(`- Stated risk tolerance: ${profile.riskTolerance}; liquidity need: ${profile.liquidityNeed}; preference: ${profile.returnStyle} returns`);
  L.push("");

  L.push("## 2. Risk assessment");
  L.push("");
  L.push(`Risk capacity score: ${risk.capacityScore}/100 — ${RISK_BAND_META[risk.capacityBand].label}.`);
  L.push(`Stated comfort: ${RISK_BAND_META[risk.toleranceBand].label}. Plan built for: **${band}**.`);
  L.push("");
  for (const fac of risk.factors) L.push(`- ${fac.label} (weight ${fac.weight}%): ${fac.detail}`);
  if (risk.notes.length) {
    L.push("");
    for (const n of risk.notes) L.push(`> ${n}`);
  }
  L.push("");

  L.push("## 3. Top investment options");
  L.push("");
  for (const r of recs.slice(0, 5)) {
    L.push(`### ${r.rank}. ${r.product.name} (${r.product.category})`);
    L.push(`- Suggested: ${f.full(r.amount)} lump sum${r.monthly ? ` + ${f.full(r.monthly)} monthly` : ""}`);
    L.push(`- Expected return: ${r.returnLow.toFixed(1)}–${r.returnHigh.toFixed(1)}% a year (estimate, not guaranteed)`);
    L.push(`- Risk ${r.product.risk}/5 · liquidity ${r.product.liquidity} · ${r.product.lockInYears ? `${r.product.lockInYears}y lock-in` : "no lock-in"}`);
    L.push(`- Tax: ${r.product.taxNote}`);
    L.push(`- Advantages: ${r.product.pros.join("; ")}`);
    L.push(`- Disadvantages: ${r.product.cons.join("; ")}`);
    if (r.reasons.length) L.push(`- Why it fits: ${r.reasons.join(" ")}`);
    if (r.cautions.length) L.push(`- Caution: ${r.cautions.join(" ")}`);
    L.push("");
  }

  L.push("## 4. Recommended allocation");
  L.push("");
  if (plan.emergencyFromLumpsum > 0) {
    L.push(`Emergency buffer held back first: ${f.full(plan.emergencyFromLumpsum)} (target ${plan.emergencyTargetMonths} months = ${f.full(plan.emergencyTarget)}).`);
    L.push("");
  }
  L.push("| Asset class | Share | Lump sum | Monthly |");
  L.push("| --- | --- | --- | --- |");
  for (const s of plan.slices) {
    L.push(`| ${ASSET_META[s.assetClass].label} | ${s.percent.toFixed(1)}% | ${f.full(s.amount)} | ${s.monthly ? f.full(s.monthly) : "—"} |`);
  }
  L.push(`| **Total** | **100%** | **${f.full(plan.slices.reduce((a, s) => a + s.amount, 0))}** | **${f.full(plan.slices.reduce((a, s) => a + s.monthly, 0))}** |`);
  L.push("");

  L.push("## 5. Estimated future value");
  L.push("");
  const yrs = profile.durationYears;
  const fv = (rate: number) =>
    projectionSeries({ lumpsum: plan.investableLumpsum, monthly: plan.monthlyInvestable, annualPercent: rate, years: yrs }).slice(-1)[0];
  const b = fv(ret.base);
  L.push(`- Total invested over ${yrs} years: ${f.full(b.invested)}`);
  L.push(`- Projected value: ${f.full(b.value)} (range ${f.full(fv(ret.low).value)} – ${f.full(fv(ret.high).value)})`);
  L.push(`- In today's money: ${f.full(realValue(b.value, assumptions.inflation, yrs))} at ${assumptions.inflation}% inflation`);
  L.push("");

  L.push("## 6. Risk and liquidity");
  L.push("");
  for (const c of plan.constraints) L.push(`- ${c}`);
  L.push(`- Blended expected return: ${ret.base.toFixed(1)}% (range ${ret.low.toFixed(1)}–${ret.high.toFixed(1)}%)`);
  L.push("- Market-linked holdings can fall sharply and stay down for years. The range above is plausible, not a worst case.");
  L.push("");

  L.push("## 7. Goals");
  L.push("");
  if (!goals.length) L.push("No goals were entered.");
  for (const g of goals) {
    L.push(`### ${g.goal.label}`);
    L.push(`- Target ${f.full(g.goal.targetAmount)} today → ${f.full(g.inflatedTarget)} in ${g.goal.years} years after inflation`);
    L.push(`- Plan projects ${f.full(g.projected)} — ${g.achievable ? "on track" : `short by ${f.full(g.shortfall)}`}`);
    if (!g.achievable) L.push(`- Monthly investment needed: ${f.full(g.requiredMonthly)}`);
    L.push(`- ${g.verdict}`);
    L.push("");
  }

  L.push("## 8. Assumptions used");
  L.push("");
  L.push(`All rates below are estimates entered in the tool, accurate as of ${assumptions.asOf || "an unset date"}. None were fetched live.`);
  L.push("");
  for (const [k, v] of Object.entries(assumptions)) {
    if (k === "asOf" || k === "equityBand") continue;
    L.push(`- ${k}: ${v}%`);
  }
  L.push("");

  L.push("## 9. Warnings");
  L.push("");
  L.push("- No return here is guaranteed, and market-linked investments are never risk-free.");
  L.push("- Historical returns are not a forecast; nothing was recommended because of past performance alone.");
  L.push("- Check fees, lock-in, exit penalties and current tax treatment before investing.");
  L.push("- Scheme availability and rates change; verify everything independently.");
  L.push("- This is educational material, not a personal recommendation, and not a substitute for a licensed financial adviser.");

  return L.join("\n");
}
