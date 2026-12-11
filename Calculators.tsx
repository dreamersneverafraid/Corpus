import { useState } from "react";
import {
  compoundFV,
  fdMaturity,
  futureCost,
  lumpsumFV,
  rdMaturity,
  realValue,
  retirementCorpus,
  sipFV,
  sipForTarget,
} from "./calculators";
import { useFormatters } from "./charts";

type Props = { symbol: string; inflation: number };

const TABS = [
  "SIP",
  "Compound interest",
  "Fixed deposit",
  "Recurring deposit",
  "Lump sum",
  "Inflation",
  "Goal",
  "Retirement",
] as const;
type Tab = (typeof TABS)[number];

function Field({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <label className="calc-field">
      <span className="calc-field-top">
        <span>{label}</span>
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          max={max}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        {suffix ? <em>{suffix}</em> : null}
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Result({ rows }: { rows: { label: string; value: string; strong?: boolean; note?: string }[] }) {
  return (
    <div className="calc-result">
      {rows.map((r) => (
        <div key={r.label} className={r.strong ? "calc-row strong" : "calc-row"}>
          <span>{r.label}</span>
          <b>{r.value}</b>
          {r.note ? <small>{r.note}</small> : null}
        </div>
      ))}
    </div>
  );
}

export function Calculators({ symbol, inflation }: Props) {
  const [tab, setTab] = useState<Tab>("SIP");
  const f = useFormatters(symbol);

  const [sip, setSip] = useState({ monthly: 10000, rate: 11, years: 10 });
  const [ci, setCi] = useState({ principal: 100000, rate: 8, years: 10, perYear: 4 });
  const [fd, setFd] = useState({ principal: 200000, rate: 7, years: 5 });
  const [rd, setRd] = useState({ monthly: 5000, rate: 6.8, years: 3 });
  const [ls, setLs] = useState({ principal: 500000, rate: 11, years: 10 });
  const [inf, setInf] = useState({ amount: 100000, rate: inflation, years: 10 });
  const [goal, setGoal] = useState({ target: 1000000, years: 7, rate: 11, existing: 0 });
  const [ret, setRet] = useState({
    expense: 50000,
    age: 30,
    retireAge: 60,
    life: 85,
    inflationPercent: inflation,
    preReturn: 11,
    postReturn: 7,
    saved: 0,
  });

  return (
    <div className="calculators">
      <div className="calc-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "is-on" : ""} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      <div className="calc-body">
        {tab === "SIP" && (
          <>
            <div className="calc-inputs">
              <Field label="Monthly investment" value={sip.monthly} onChange={(v) => setSip({ ...sip, monthly: v })} min={500} max={200000} step={500} suffix={symbol} />
              <Field label="Expected return" value={sip.rate} onChange={(v) => setSip({ ...sip, rate: v })} min={1} max={20} step={0.1} suffix="%" />
              <Field label="Years" value={sip.years} onChange={(v) => setSip({ ...sip, years: v })} min={1} max={40} />
            </div>
            {(() => {
              const fv = sipFV(sip.monthly, sip.rate, sip.years);
              const invested = sip.monthly * sip.years * 12;
              return (
                <Result
                  rows={[
                    { label: "You invest", value: f.full(invested) },
                    { label: "Estimated gain", value: f.full(fv - invested) },
                    { label: "Estimated value", value: f.full(fv), strong: true },
                    { label: "In today's money", value: f.full(realValue(fv, inflation, sip.years)), note: `after ${inflation}% inflation` },
                  ]}
                />
              );
            })()}
          </>
        )}

        {tab === "Compound interest" && (
          <>
            <div className="calc-inputs">
              <Field label="Principal" value={ci.principal} onChange={(v) => setCi({ ...ci, principal: v })} min={1000} max={10000000} step={1000} suffix={symbol} />
              <Field label="Rate" value={ci.rate} onChange={(v) => setCi({ ...ci, rate: v })} min={1} max={20} step={0.1} suffix="%" />
              <Field label="Years" value={ci.years} onChange={(v) => setCi({ ...ci, years: v })} min={1} max={40} />
              <Field label="Compounds per year" value={ci.perYear} onChange={(v) => setCi({ ...ci, perYear: v })} min={1} max={12} />
            </div>
            {(() => {
              const fv = compoundFV(ci.principal, ci.rate, ci.years, ci.perYear);
              return (
                <Result
                  rows={[
                    { label: "Interest earned", value: f.full(fv - ci.principal) },
                    { label: "Maturity value", value: f.full(fv), strong: true },
                    { label: "In today's money", value: f.full(realValue(fv, inflation, ci.years)) },
                  ]}
                />
              );
            })()}
          </>
        )}

        {tab === "Fixed deposit" && (
          <>
            <div className="calc-inputs">
              <Field label="Deposit" value={fd.principal} onChange={(v) => setFd({ ...fd, principal: v })} min={1000} max={10000000} step={1000} suffix={symbol} />
              <Field label="Rate" value={fd.rate} onChange={(v) => setFd({ ...fd, rate: v })} min={1} max={12} step={0.05} suffix="%" />
              <Field label="Years" value={fd.years} onChange={(v) => setFd({ ...fd, years: v })} min={1} max={20} />
            </div>
            {(() => {
              const m = fdMaturity(fd.principal, fd.rate, fd.years);
              return (
                <Result
                  rows={[
                    { label: "Interest", value: f.full(m - fd.principal), note: "compounded quarterly" },
                    { label: "Maturity value", value: f.full(m), strong: true },
                    { label: "In today's money", value: f.full(realValue(m, inflation, fd.years)), note: "interest is taxable at your slab" },
                  ]}
                />
              );
            })()}
          </>
        )}

        {tab === "Recurring deposit" && (
          <>
            <div className="calc-inputs">
              <Field label="Monthly deposit" value={rd.monthly} onChange={(v) => setRd({ ...rd, monthly: v })} min={500} max={100000} step={500} suffix={symbol} />
              <Field label="Rate" value={rd.rate} onChange={(v) => setRd({ ...rd, rate: v })} min={1} max={12} step={0.05} suffix="%" />
              <Field label="Years" value={rd.years} onChange={(v) => setRd({ ...rd, years: v })} min={1} max={10} />
            </div>
            {(() => {
              const m = rdMaturity(rd.monthly, rd.rate, rd.years);
              const paid = rd.monthly * rd.years * 12;
              return (
                <Result
                  rows={[
                    { label: "You deposit", value: f.full(paid) },
                    { label: "Interest", value: f.full(m - paid), note: "quarterly compounding, the usual bank convention" },
                    { label: "Maturity value", value: f.full(m), strong: true },
                  ]}
                />
              );
            })()}
          </>
        )}

        {tab === "Lump sum" && (
          <>
            <div className="calc-inputs">
              <Field label="Amount" value={ls.principal} onChange={(v) => setLs({ ...ls, principal: v })} min={1000} max={50000000} step={5000} suffix={symbol} />
              <Field label="Expected return" value={ls.rate} onChange={(v) => setLs({ ...ls, rate: v })} min={1} max={20} step={0.1} suffix="%" />
              <Field label="Years" value={ls.years} onChange={(v) => setLs({ ...ls, years: v })} min={1} max={40} />
            </div>
            {(() => {
              const fv = lumpsumFV(ls.principal, ls.rate, ls.years);
              return (
                <Result
                  rows={[
                    { label: "Estimated gain", value: f.full(fv - ls.principal) },
                    { label: "Estimated value", value: f.full(fv), strong: true },
                    { label: "In today's money", value: f.full(realValue(fv, inflation, ls.years)) },
                  ]}
                />
              );
            })()}
          </>
        )}

        {tab === "Inflation" && (
          <>
            <div className="calc-inputs">
              <Field label="Amount today" value={inf.amount} onChange={(v) => setInf({ ...inf, amount: v })} min={1000} max={10000000} step={1000} suffix={symbol} />
              <Field label="Inflation" value={inf.rate} onChange={(v) => setInf({ ...inf, rate: v })} min={1} max={15} step={0.1} suffix="%" />
              <Field label="Years" value={inf.years} onChange={(v) => setInf({ ...inf, years: v })} min={1} max={40} />
            </div>
            {(() => {
              const cost = futureCost(inf.amount, inf.rate, inf.years);
              const worth = realValue(inf.amount, inf.rate, inf.years);
              return (
                <Result
                  rows={[
                    { label: `What ${f.full(inf.amount)} will cost`, value: f.full(cost), strong: true, note: `in ${inf.years} years` },
                    { label: `What ${f.full(inf.amount)} will be worth`, value: f.full(worth), note: "in today's purchasing power" },
                    { label: "Purchasing power lost", value: `${((1 - worth / inf.amount) * 100).toFixed(1)}%` },
                  ]}
                />
              );
            })()}
          </>
        )}

        {tab === "Goal" && (
          <>
            <div className="calc-inputs">
              <Field label="Target amount" value={goal.target} onChange={(v) => setGoal({ ...goal, target: v })} min={10000} max={50000000} step={10000} suffix={symbol} />
              <Field label="Already saved" value={goal.existing} onChange={(v) => setGoal({ ...goal, existing: v })} min={0} max={10000000} step={5000} suffix={symbol} />
              <Field label="Years" value={goal.years} onChange={(v) => setGoal({ ...goal, years: v })} min={1} max={30} />
              <Field label="Expected return" value={goal.rate} onChange={(v) => setGoal({ ...goal, rate: v })} min={1} max={20} step={0.1} suffix="%" />
            </div>
            {(() => {
              const inflated = futureCost(goal.target, inflation, goal.years);
              const fromExisting = lumpsumFV(goal.existing, goal.rate, goal.years);
              const need = Math.max(0, inflated - fromExisting);
              const monthly = sipForTarget(need, goal.rate, goal.years);
              return (
                <Result
                  rows={[
                    { label: "Target in future money", value: f.full(inflated), note: `${goal.target.toLocaleString()} today, grown at ${inflation}% inflation` },
                    { label: "Your existing savings grow to", value: f.full(fromExisting) },
                    { label: "Monthly investment needed", value: f.full(monthly), strong: true },
                  ]}
                />
              );
            })()}
          </>
        )}

        {tab === "Retirement" && (
          <>
            <div className="calc-inputs">
              <Field label="Monthly expenses today" value={ret.expense} onChange={(v) => setRet({ ...ret, expense: v })} min={5000} max={1000000} step={1000} suffix={symbol} />
              <Field label="Current age" value={ret.age} onChange={(v) => setRet({ ...ret, age: v })} min={18} max={70} />
              <Field label="Retirement age" value={ret.retireAge} onChange={(v) => setRet({ ...ret, retireAge: v })} min={40} max={75} />
              <Field label="Plan until age" value={ret.life} onChange={(v) => setRet({ ...ret, life: v })} min={70} max={100} />
              <Field label="Return before retirement" value={ret.preReturn} onChange={(v) => setRet({ ...ret, preReturn: v })} min={1} max={18} step={0.1} suffix="%" />
              <Field label="Return after retirement" value={ret.postReturn} onChange={(v) => setRet({ ...ret, postReturn: v })} min={1} max={14} step={0.1} suffix="%" />
              <Field label="Already saved for retirement" value={ret.saved} onChange={(v) => setRet({ ...ret, saved: v })} min={0} max={100000000} step={50000} suffix={symbol} />
            </div>
            {(() => {
              const years = Math.max(0, ret.retireAge - ret.age);
              const corpus = retirementCorpus({
                monthlyExpenseToday: ret.expense,
                currentAge: ret.age,
                retireAge: ret.retireAge,
                lifeExpectancy: ret.life,
                inflationPercent: ret.inflationPercent,
                postRetirementReturnPercent: ret.postReturn,
              });
              const fromSaved = lumpsumFV(ret.saved, ret.preReturn, years);
              const need = Math.max(0, corpus - fromSaved);
              const monthly = years > 0 ? sipForTarget(need, ret.preReturn, years) : need;
              return (
                <Result
                  rows={[
                    { label: "Corpus needed at retirement", value: f.full(corpus), strong: true, note: `funds ${ret.life - ret.retireAge} years of inflation-linked spending` },
                    { label: "Your current savings grow to", value: f.full(fromSaved) },
                    { label: "Monthly investment needed", value: f.full(monthly), note: years > 0 ? `for ${years} years` : "retirement is now" },
                  ]}
                />
              );
            })()}
          </>
        )}
      </div>

      <p className="calc-note">
        Every figure here is an estimate produced by a formula from the numbers you typed. Returns are not guaranteed, and
        actual outcomes will differ.
      </p>
    </div>
  );
}
