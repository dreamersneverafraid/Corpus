/* Every function here is pure and takes nominal annual percentages, so the
   assumptions panel and the report can share exactly one implementation. */

export const pct = (annualPercent: number) => annualPercent / 100;

/** Future value of a single amount compounded annually. */
export function lumpsumFV(principal: number, annualPercent: number, years: number): number {
  return principal * Math.pow(1 + pct(annualPercent), years);
}

/** Future value of a monthly contribution made at the start of each month. */
export function sipFV(monthly: number, annualPercent: number, years: number): number {
  const i = pct(annualPercent) / 12;
  const n = Math.round(years * 12);
  if (n <= 0) return 0;
  if (i === 0) return monthly * n;
  return monthly * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
}

/** Monthly contribution needed to reach a target. */
export function sipForTarget(target: number, annualPercent: number, years: number): number {
  const i = pct(annualPercent) / 12;
  const n = Math.round(years * 12);
  if (n <= 0) return target;
  if (i === 0) return target / n;
  return (target * i) / ((Math.pow(1 + i, n) - 1) * (1 + i));
}

/** Compound interest with an explicit compounding frequency. */
export function compoundFV(
  principal: number,
  annualPercent: number,
  years: number,
  perYear: number,
): number {
  const r = pct(annualPercent);
  if (perYear <= 0) return principal * Math.exp(r * years);
  return principal * Math.pow(1 + r / perYear, perYear * years);
}

/** Bank fixed deposit — quarterly compounding is the common convention. */
export function fdMaturity(principal: number, annualPercent: number, years: number): number {
  return compoundFV(principal, annualPercent, years, 4);
}

/**
 * Recurring deposit. Deposits are monthly but interest compounds quarterly,
 * so the monthly rate is the quarterly rate converted to one month rather
 * than a plain r/12 — which would overstate the maturity value.
 */
export function rdMaturity(monthly: number, annualPercent: number, years: number): number {
  const n = Math.round(years * 12);
  if (n <= 0) return 0;
  const quarterly = pct(annualPercent) / 4;
  const i = Math.pow(1 + quarterly, 1 / 3) - 1;
  if (i === 0) return monthly * n;
  return monthly * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
}

/** What a future sum is worth in today's money. */
export function realValue(futureAmount: number, inflationPercent: number, years: number): number {
  return futureAmount / Math.pow(1 + pct(inflationPercent), years);
}

/** What something that costs `today` will cost after `years`. */
export function futureCost(today: number, inflationPercent: number, years: number): number {
  return today * Math.pow(1 + pct(inflationPercent), years);
}

/** Inflation-adjusted ("real") return from a nominal return. */
export function realReturn(nominalPercent: number, inflationPercent: number): number {
  return ((1 + pct(nominalPercent)) / (1 + pct(inflationPercent)) - 1) * 100;
}

/**
 * Retirement corpus needed at the retirement date, as the present value of an
 * inflation-linked withdrawal stream through retirement — a growing annuity,
 * which is more honest than a flat multiple of expenses.
 */
export function retirementCorpus(args: {
  monthlyExpenseToday: number;
  currentAge: number;
  retireAge: number;
  lifeExpectancy: number;
  inflationPercent: number;
  postRetirementReturnPercent: number;
}): number {
  const { monthlyExpenseToday, currentAge, retireAge, lifeExpectancy, inflationPercent, postRetirementReturnPercent } = args;
  const yearsToRetire = Math.max(0, retireAge - currentAge);
  const yearsInRetirement = Math.max(1, lifeExpectancy - retireAge);
  const firstYearSpend = monthlyExpenseToday * 12 * Math.pow(1 + pct(inflationPercent), yearsToRetire);
  const r = pct(postRetirementReturnPercent);
  const g = pct(inflationPercent);
  if (Math.abs(r - g) < 1e-9) return firstYearSpend * yearsInRetirement;
  return (firstYearSpend / (r - g)) * (1 - Math.pow((1 + g) / (1 + r), yearsInRetirement));
}

/** Year-by-year series for the projection chart. */
export function projectionSeries(args: {
  lumpsum: number;
  monthly: number;
  annualPercent: number;
  years: number;
}): { year: number; value: number; invested: number }[] {
  const { lumpsum, monthly, annualPercent, years } = args;
  const out: { year: number; value: number; invested: number }[] = [];
  const whole = Math.max(1, Math.ceil(years));
  for (let y = 0; y <= whole; y++) {
    const t = Math.min(y, years);
    out.push({
      year: y,
      value: lumpsumFV(lumpsum, annualPercent, t) + sipFV(monthly, annualPercent, t),
      invested: lumpsum + monthly * Math.round(t * 12),
    });
  }
  return out;
}
