export type RiskTolerance = "low" | "moderate" | "high";
export type LiquidityNeed = "high" | "medium" | "low";
export type ReturnStyle = "fixed" | "mixed" | "market";

export type CountryCode = "IN" | "US" | "GB" | "AE" | "SG" | "OTHER";

export type Country = {
  code: CountryCode;
  name: string;
  currency: string;
  symbol: string;
  /* Rough minor-unit step used when rounding suggested amounts. */
  round: number;
};

export const COUNTRIES: Country[] = [
  { code: "IN", name: "India", currency: "INR", symbol: "₹", round: 500 },
  { code: "US", name: "United States", currency: "USD", symbol: "$", round: 50 },
  { code: "GB", name: "United Kingdom", currency: "GBP", symbol: "£", round: 50 },
  { code: "AE", name: "United Arab Emirates", currency: "AED", symbol: "AED ", round: 100 },
  { code: "SG", name: "Singapore", currency: "SGD", symbol: "S$", round: 50 },
  { code: "OTHER", name: "Elsewhere", currency: "", symbol: "", round: 50 },
];

export type Goal = {
  id: string;
  label: string;
  targetAmount: number;
  years: number;
};

export type Profile = {
  age: number;
  country: CountryCode;
  monthlyIncome: number | null;
  monthlyExpenses: number;
  existingSavings: number | null;
  dependents: number;
  lumpsum: number;
  monthlyCapacity: number;
  durationYears: number;
  goals: Goal[];
  riskTolerance: RiskTolerance;
  liquidityNeed: LiquidityNeed;
  returnStyle: ReturnStyle;
  preferences: string[];
};

/* Every rate the engine uses is declared here rather than hidden in the
   product table, so the assumptions panel can expose all of them and the
   report can print exactly what the numbers were built on. No value here is
   fetched live — the page cannot reach a market data source. */
export type Assumptions = {
  asOf: string;
  inflation: number;
  savingsRate: number;
  liquidFund: number;
  bankFD: number;
  corporateFD: number;
  recurringDeposit: number;
  tBill: number;
  govBond: number;
  debtFund: number;
  ppf: number;
  nps: number;
  gold: number;
  equityIndex: number;
  equityDiversified: number;
  equityMidSmall: number;
  /* Width of the plausible band around a market-linked expectation, as a
     fraction of the central estimate. Fixed-return products use a much
     narrower band set per product. */
  equityBand: number;
};

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  asOf: "",
  inflation: 6,
  savingsRate: 3,
  liquidFund: 6.5,
  bankFD: 7,
  corporateFD: 8,
  recurringDeposit: 6.8,
  tBill: 6.6,
  govBond: 7.1,
  debtFund: 7,
  ppf: 7.1,
  nps: 9.5,
  gold: 8,
  equityIndex: 11,
  equityDiversified: 11.5,
  equityMidSmall: 13,
  equityBand: 0.45,
};

export type AssetClass =
  | "cash"
  | "debt_short"
  | "debt_long"
  | "gold"
  | "equity_core"
  | "equity_growth";

export const ASSET_META: Record<AssetClass, { label: string; color: string; blurb: string }> = {
  cash: { label: "Cash & liquid", color: "#7fd1c1", blurb: "Money you can reach within a day or two." },
  debt_short: { label: "Short-term debt", color: "#6fa8dc", blurb: "Deposits and short bonds for near-term needs." },
  debt_long: { label: "Long-term debt", color: "#8d7fe0", blurb: "Longer deposits, government paper, retirement debt." },
  gold: { label: "Gold", color: "#e3b341", blurb: "A diversifier, not an engine of growth." },
  equity_core: { label: "Core equity", color: "#e05c5c", blurb: "Broad index and large-cap exposure." },
  equity_growth: { label: "Growth equity", color: "#f08a6b", blurb: "Higher risk, higher dispersion equity." },
};

export type RiskBand = "conservative" | "moderately_conservative" | "balanced" | "growth" | "aggressive";

export const RISK_BAND_META: Record<RiskBand, { label: string; color: string }> = {
  conservative: { label: "Conservative", color: "#7fd1c1" },
  moderately_conservative: { label: "Moderately conservative", color: "#6fa8dc" },
  balanced: { label: "Balanced", color: "#e3b341" },
  growth: { label: "Growth", color: "#f08a6b" },
  aggressive: { label: "Aggressive", color: "#e05c5c" },
};

export type Liquidity = "high" | "medium" | "low";

export type Product = {
  id: string;
  name: string;
  category: string;
  assetClass: AssetClass;
  countries: CountryCode[] | "ALL";
  /* Which assumption drives the central return estimate. */
  rateKey: keyof Assumptions;
  /* Band half-width as a fraction of the central estimate. */
  band: number;
  /* 1 = capital-stable, 5 = highly volatile. */
  risk: 1 | 2 | 3 | 4 | 5;
  liquidity: Liquidity;
  lockInYears: number;
  minHorizonYears: number;
  minInvestment: number;
  marketLinked: boolean;
  taxNote: string;
  fees: string;
  withdrawal: string;
  pros: string[];
  cons: string[];
  availability?: string;
  ageMin?: number;
  ageMax?: number;
};
