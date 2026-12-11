import { availableProducts } from "./catalog";
import { lumpsumFV, pct, sipFV, sipForTarget, futureCost, realValue } from "./calculators";
import type {
  AssetClass,
  Assumptions,
  Liquidity,
  Product,
  Profile,
  RiskBand,
} from "./types";

const BANDS: RiskBand[] = [
  "conservative",
  "moderately_conservative",
  "balanced",
  "growth",
  "aggressive",
];

export type RiskFactor = {
  label: string;
  detail: string;
  score: number;
  weight: number;
};

export type RiskAssessment = {
  factors: RiskFactor[];
  capacityScore: number;
  capacityBand: RiskBand;
  toleranceBand: RiskBand;
  effectiveBand: RiskBand;
  limitedBy: "capacity" | "tolerance" | "style" | "aligned";
  notes: string[];
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const bandFromScore = (s: number): RiskBand =>
  s < 25 ? "conservative" : s < 45 ? "moderately_conservative" : s < 62 ? "balanced" : s < 80 ? "growth" : "aggressive";

/**
 * Risk capacity is built from five independent factors. Age is deliberately
 * the smallest of them: how long the money can stay invested, what the
 * monthly surplus looks like and whether an emergency fund already exists all
 * say more about capacity to absorb a loss than a birth date does.
 */
export function assessRisk(profile: Profile): RiskAssessment {
  const { age, monthlyIncome, monthlyExpenses, existingSavings, durationYears, liquidityNeed, dependents } = profile;

  const horizonScore = clamp01(durationYears / 12);
  const horizonFactor: RiskFactor = {
    label: "Time horizon",
    detail: `${durationYears} year${durationYears === 1 ? "" : "s"} before the money is needed`,
    score: horizonScore,
    weight: 30,
  };

  const income = monthlyIncome ?? 0;
  const surplus = income > 0 ? (income - monthlyExpenses) / income : clamp01(profile.monthlyCapacity / Math.max(1, monthlyExpenses));
  const surplusScore = clamp01(surplus / 0.4);
  const surplusFactor: RiskFactor = {
    label: "Monthly surplus",
    detail:
      income > 0
        ? `${Math.round(surplus * 100)}% of income is left after expenses`
        : "Estimated from investment capacity against expenses (income not given)",
    score: surplusScore,
    weight: 20,
  };

  const monthsCover = monthlyExpenses > 0 ? (existingSavings ?? 0) / monthlyExpenses : 0;
  const bufferScore = clamp01(monthsCover / 6);
  const bufferFactor: RiskFactor = {
    label: "Existing safety buffer",
    detail: `${monthsCover.toFixed(1)} months of expenses already set aside`,
    score: bufferScore,
    weight: 20,
  };

  const liqScore = liquidityNeed === "low" ? 1 : liquidityNeed === "medium" ? 0.55 : 0.12;
  const liqFactor: RiskFactor = {
    label: "Liquidity needs",
    detail:
      liquidityNeed === "high"
        ? "May need the money at short notice"
        : liquidityNeed === "medium"
          ? "Could need part of it at some point"
          : "Unlikely to need it before the end of the term",
    score: liqScore,
    weight: 15,
  };

  const ageScore = clamp01((60 - age) / 35);
  const dependentDrag = Math.min(0.25, dependents * 0.08);
  const ageFactor: RiskFactor = {
    label: "Age & dependants",
    detail: `Age ${age}${dependents ? `, ${dependents} dependant${dependents === 1 ? "" : "s"}` : ", no dependants"}`,
    score: clamp01(ageScore - dependentDrag),
    weight: 15,
  };

  const factors = [horizonFactor, surplusFactor, bufferFactor, liqFactor, ageFactor];
  const capacityScore = Math.round(factors.reduce((sum, f) => sum + f.score * f.weight, 0));
  const capacityBand = bandFromScore(capacityScore);

  const toleranceBand: RiskBand =
    profile.riskTolerance === "low" ? "conservative" : profile.riskTolerance === "moderate" ? "balanced" : "aggressive";

  let idx = Math.min(BANDS.indexOf(capacityBand), BANDS.indexOf(toleranceBand));
  let limitedBy: RiskAssessment["limitedBy"] =
    BANDS.indexOf(capacityBand) === BANDS.indexOf(toleranceBand)
      ? "aligned"
      : BANDS.indexOf(capacityBand) < BANDS.indexOf(toleranceBand)
        ? "capacity"
        : "tolerance";

  if (profile.returnStyle === "fixed" && idx > 1) {
    idx = 1;
    limitedBy = "style";
  }

  const notes: string[] = [];
  if (limitedBy === "capacity") {
    notes.push(
      "Your stated appetite for risk is higher than your current capacity to absorb a loss, so the plan follows the lower of the two.",
    );
  }
  if (limitedBy === "tolerance") {
    notes.push(
      "You could financially afford more risk than you are comfortable with. The plan respects your comfort level — that is the right call, because a plan you abandon in a downturn is worse than a cautious one.",
    );
  }
  if (limitedBy === "style") {
    notes.push("You asked for fixed, predictable returns, so market-linked exposure is kept to a minimum.");
  }
  if (monthsCover < 3) {
    notes.push("Your safety buffer is below three months of expenses, which caps how much risk is sensible right now.");
  }
  if (durationYears < 3) {
    notes.push("Under three years, protecting the capital matters far more than chasing a return.");
  }

  return {
    factors,
    capacityScore,
    capacityBand,
    toleranceBand,
    effectiveBand: BANDS[idx],
    limitedBy,
    notes,
  };
}

/* ------------------------------------------------------------- allocation */

type Mix = Record<AssetClass, number>;

const BASE_MIX: Record<RiskBand, Mix> = {
  conservative:            { cash: 15, debt_short: 45, debt_long: 30, gold: 5,  equity_core: 5,  equity_growth: 0 },
  moderately_conservative: { cash: 10, debt_short: 35, debt_long: 30, gold: 7,  equity_core: 15, equity_growth: 3 },
  balanced:                { cash: 8,  debt_short: 22, debt_long: 25, gold: 10, equity_core: 28, equity_growth: 7 },
  growth:                  { cash: 6,  debt_short: 12, debt_long: 17, gold: 10, equity_core: 40, equity_growth: 15 },
  aggressive:              { cash: 5,  debt_short: 5,  debt_long: 10, gold: 10, equity_core: 45, equity_growth: 25 },
};

/** Hard ceiling on equity by horizon. Short money does not belong in shares. */
function equityCap(years: number): number {
  if (years < 2) return 0;
  if (years < 3) return 15;
  if (years < 5) return 35;
  if (years < 7) return 60;
  if (years < 10) return 75;
  return 85;
}

export type Slice = { assetClass: AssetClass; percent: number; amount: number; monthly: number };

export type AllocationPlan = {
  emergencyTargetMonths: number;
  emergencyTarget: number;
  emergencyExisting: number;
  emergencyGap: number;
  emergencyFromLumpsum: number;
  investableLumpsum: number;
  monthlyInvestable: number;
  slices: Slice[];
  constraints: string[];
  unallocated: number;
};

export function planAllocation(profile: Profile, risk: RiskAssessment): AllocationPlan {
  const constraints: string[] = [];

  const emergencyTargetMonths = profile.dependents > 0 ? 9 : profile.monthlyIncome ? 6 : 6;
  const emergencyTarget = emergencyTargetMonths * profile.monthlyExpenses;
  const emergencyExisting = profile.existingSavings ?? 0;
  const emergencyGap = Math.max(0, emergencyTarget - emergencyExisting);
  const emergencyFromLumpsum = Math.min(profile.lumpsum, emergencyGap);
  const investableLumpsum = Math.max(0, profile.lumpsum - emergencyFromLumpsum);

  if (emergencyFromLumpsum > 0) {
    constraints.push(
      `An emergency buffer of ${emergencyTargetMonths} months of expenses is held back as accessible cash before anything is invested.`,
    );
  }

  const mix: Mix = { ...BASE_MIX[risk.effectiveBand] };

  /* Horizon ceiling on equity, with the excess pushed into the debt bucket
     that matches the horizon rather than into whatever is left over. */
  const cap = equityCap(profile.durationYears);
  const equityNow = mix.equity_core + mix.equity_growth;
  if (equityNow > cap) {
    const excess = equityNow - cap;
    const shrink = cap / equityNow;
    mix.equity_core = Math.round(mix.equity_core * shrink);
    mix.equity_growth = Math.round(mix.equity_growth * shrink);
    if (profile.durationYears < 3) mix.debt_short += excess;
    else mix.debt_long += excess;
    constraints.push(
      `Equity is capped at ${cap}% because the money is needed in ${profile.durationYears} year${profile.durationYears === 1 ? "" : "s"}; the rest moved to debt.`,
    );
  }

  /* A high liquidity need buys flexibility out of the locked buckets. */
  if (profile.liquidityNeed === "high") {
    const move = Math.min(mix.debt_long, 12);
    mix.debt_long -= move;
    mix.cash += move;
    constraints.push("You may need the money at short notice, so long lock-in products are reduced in favour of liquid holdings.");
  }

  if (profile.returnStyle === "fixed") {
    constraints.push("Market-linked products are limited because you asked for predictable returns — expect a lower long-run outcome in exchange.");
  }

  const total = (Object.values(mix) as number[]).reduce((a, b) => a + b, 0);
  const normalised = Object.fromEntries(
    (Object.entries(mix) as [AssetClass, number][]).map(([k, v]) => [k, (v / total) * 100]),
  ) as Mix;

  const entries = (Object.entries(normalised) as [AssetClass, number][]).filter(([, v]) => v >= 1);
  const entryTotal = entries.reduce((a, [, v]) => a + v, 0);

  const slices: Slice[] = entries.map(([assetClass, percent]) => {
    const p = (percent / entryTotal) * 100;
    return {
      assetClass,
      percent: p,
      amount: Math.floor((investableLumpsum * p) / 100),
      monthly: Math.floor((profile.monthlyCapacity * p) / 100),
    };
  });

  /* Rounding down per slice can only ever leave a remainder, never overspend. */
  const allocated = slices.reduce((a, s) => a + s.amount, 0);
  const unallocated = Math.max(0, investableLumpsum - allocated);

  return {
    emergencyTargetMonths,
    emergencyTarget,
    emergencyExisting,
    emergencyGap,
    emergencyFromLumpsum,
    investableLumpsum,
    monthlyInvestable: profile.monthlyCapacity,
    slices,
    constraints,
    unallocated,
  };
}

/* --------------------------------------------------------- recommendations */

export type Recommendation = {
  product: Product;
  assetClass: AssetClass;
  amount: number;
  monthly: number;
  returnLow: number;
  returnBase: number;
  returnHigh: number;
  score: number;
  rank: number;
  reasons: string[];
  cautions: string[];
  projected: { low: number; base: number; high: number };
};

const liquidityRank: Record<Liquidity, number> = { high: 3, medium: 2, low: 1 };

export function productReturn(product: Product, a: Assumptions) {
  const base = a[product.rateKey] as number;
  const half = base * product.band * 0.5;
  return { low: Math.max(0, base - half), base, high: base + half };
}

function scoreProduct(product: Product, profile: Profile, risk: RiskAssessment): { score: number; reasons: string[]; cautions: string[] } {
  const reasons: string[] = [];
  const cautions: string[] = [];
  let score = 50;

  if (product.minHorizonYears <= profile.durationYears) {
    score += 12;
    reasons.push(`Suits a ${profile.durationYears}-year horizon (needs at least ${product.minHorizonYears}).`);
  } else {
    score -= 40;
    cautions.push(`Really wants ${product.minHorizonYears}+ years — your horizon is shorter.`);
  }

  if (product.lockInYears > profile.durationYears) {
    score -= 45;
    cautions.push(`Locks money for ${product.lockInYears} years, beyond when you need it.`);
  } else if (product.lockInYears > 0) {
    score -= 4;
  }

  if (profile.liquidityNeed === "high") {
    score += (liquidityRank[product.liquidity] - 2) * 12;
    if (product.liquidity === "low") cautions.push("Hard to exit quickly, and you said you may need the money at short notice.");
  } else if (profile.liquidityNeed === "medium") {
    score += (liquidityRank[product.liquidity] - 2) * 4;
  }

  const targetRisk = { conservative: 1.5, moderately_conservative: 2.3, balanced: 3, growth: 3.9, aggressive: 4.5 }[
    risk.effectiveBand
  ];
  score -= Math.abs(product.risk - targetRisk) * 7;

  if (profile.returnStyle === "fixed" && product.marketLinked) {
    score -= 18;
    cautions.push("Return is not fixed — the value can move against you.");
  }
  if (profile.returnStyle === "market" && !product.marketLinked) score -= 6;

  if (product.minInvestment > profile.lumpsum && product.minInvestment > profile.monthlyCapacity * 12) {
    score -= 25;
    cautions.push("Indicative minimum is large relative to your budget.");
  }

  for (const pref of profile.preferences) {
    if (pref === "tax_saving" && /80C|exempt|deduction|tax-free/i.test(product.taxNote)) {
      score += 10;
      reasons.push("Carries a tax benefit, which you said matters to you.");
    }
    if (pref === "government" && /Government|Sovereign|sovereign/.test(product.category + product.pros.join(" "))) {
      score += 10;
      reasons.push("Government-backed, which you asked to prioritise.");
    }
    if (pref === "no_lockin" && product.lockInYears === 0) {
      score += 8;
      reasons.push("No lock-in.");
    }
    if (pref === "low_cost" && /0\.1|0\.2|0\.3|lowest|Negligible|None/i.test(product.fees)) {
      score += 8;
      reasons.push("Low running cost.");
    }
    if (pref === "esg" && product.assetClass.startsWith("equity")) {
      cautions.push("If screening matters to you, check the fund's holdings — this tool does not screen for it.");
    }
  }

  if (product.availability) cautions.push(product.availability);

  return { score, reasons, cautions };
}

export function recommend(
  profile: Profile,
  assumptions: Assumptions,
  risk: RiskAssessment,
  plan: AllocationPlan,
): Recommendation[] {
  const pool = availableProducts(profile.country, profile.age);
  const out: Recommendation[] = [];

  for (const slice of plan.slices) {
    const candidates = pool
      .filter((p) => p.assetClass === slice.assetClass)
      .map((p) => ({ product: p, ...scoreProduct(p, profile, risk) }))
      .sort((a, b) => b.score - a.score);

    if (!candidates.length) continue;

    /* Spread a slice over at most two products so the plan stays actionable
       rather than turning into a list of twenty tiny holdings. */
    const take = slice.amount > 0 || slice.monthly > 0 ? Math.min(2, candidates.length) : 1;
    const weights = take === 1 ? [1] : [0.6, 0.4];

    candidates.slice(0, take).forEach((c, i) => {
      const r = productReturn(c.product, assumptions);
      const amount = Math.floor(slice.amount * weights[i]);
      const monthly = Math.floor(slice.monthly * weights[i]);
      out.push({
        product: c.product,
        assetClass: slice.assetClass,
        amount,
        monthly,
        returnLow: r.low,
        returnBase: r.base,
        returnHigh: r.high,
        score: c.score,
        rank: 0,
        reasons: c.reasons,
        cautions: c.cautions,
        projected: {
          low: lumpsumFV(amount, r.low, profile.durationYears) + sipFV(monthly, r.low, profile.durationYears),
          base: lumpsumFV(amount, r.base, profile.durationYears) + sipFV(monthly, r.base, profile.durationYears),
          high: lumpsumFV(amount, r.high, profile.durationYears) + sipFV(monthly, r.high, profile.durationYears),
        },
      });
    });
  }

  out.sort((a, b) => b.amount + b.monthly * 12 - (a.amount + a.monthly * 12) || b.score - a.score);
  out.forEach((r, i) => (r.rank = i + 1));
  return out;
}

/** Alternatives within an asset class that were not the top pick. */
export function alternativesFor(
  assetClass: AssetClass,
  profile: Profile,
  assumptions: Assumptions,
  risk: RiskAssessment,
  chosenIds: string[],
): { product: Product; score: number; returnBase: number; reasons: string[]; cautions: string[] }[] {
  return availableProducts(profile.country, profile.age)
    .filter((p) => p.assetClass === assetClass && !chosenIds.includes(p.id))
    .map((p) => ({ product: p, ...scoreProduct(p, profile, risk), returnBase: productReturn(p, assumptions).base }))
    .sort((a, b) => b.score - a.score);
}

/* ----------------------------------------------------------- portfolio view */

export function portfolioReturn(recs: Recommendation[]) {
  const weight = (r: Recommendation) => r.amount + r.monthly * 12;
  const total = recs.reduce((a, r) => a + weight(r), 0);
  if (!total) return { low: 0, base: 0, high: 0 };
  const w = (pick: (r: Recommendation) => number) => recs.reduce((a, r) => a + pick(r) * weight(r), 0) / total;
  return { low: w((r) => r.returnLow), base: w((r) => r.returnBase), high: w((r) => r.returnHigh) };
}

export type GoalVerdict = {
  goal: { label: string; targetAmount: number; years: number };
  inflatedTarget: number;
  projected: number;
  shortfall: number;
  requiredMonthly: number;
  achievable: boolean;
  verdict: string;
};

export function analyseGoals(
  profile: Profile,
  assumptions: Assumptions,
  ret: { low: number; base: number; high: number },
  plan: AllocationPlan,
): GoalVerdict[] {
  return profile.goals
    .filter((g) => g.targetAmount > 0 && g.years > 0)
    .map((goal) => {
      const inflatedTarget = futureCost(goal.targetAmount, assumptions.inflation, goal.years);
      const projected =
        lumpsumFV(plan.investableLumpsum, ret.base, goal.years) + sipFV(plan.monthlyInvestable, ret.base, goal.years);
      const shortfall = Math.max(0, inflatedTarget - projected);
      const requiredMonthly = sipForTarget(
        Math.max(0, inflatedTarget - lumpsumFV(plan.investableLumpsum, ret.base, goal.years)),
        ret.base,
        goal.years,
      );
      const ratio = inflatedTarget > 0 ? projected / inflatedTarget : 1;
      const achievable = ratio >= 1;
      const verdict = achievable
        ? `On these assumptions the plan reaches this goal with about ${Math.round((ratio - 1) * 100)}% to spare.`
        : ratio > 0.75
          ? "Close, but short. A modest increase in the monthly amount or a slightly longer horizon would close the gap."
          : "Not realistic on the current budget and horizon. Either the target, the timeline or the monthly amount needs to change.";
      return { goal, inflatedTarget, projected, shortfall, requiredMonthly, achievable, verdict };
    });
}

export function realTerms(nominal: number, assumptions: Assumptions, years: number) {
  return realValue(nominal, assumptions.inflation, years);
}

export const _internal = { equityCap, BASE_MIX, bandFromScore, pct };
