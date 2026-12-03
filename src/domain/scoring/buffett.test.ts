import { describe, expect, it } from "vitest";
import { buffettCriteria, buffettPick, buffettReasons, yearRoic, type BuffettInput } from "./buffett";

// Empresas FICTICIAS para comprobar el criterio
const good: BuffettInput = {
  id: 1,
  ticker: "BUEN",
  name: "Buena Ficticia",
  years: [100, 110, 120, 130, 140].map((n) => ({
    netIncome: n,
    equity: 500,
    operatingIncome: n * 1.4,
    investedCapital: 600,
    grossMargin: 0.6,
    operatingMargin: 0.3,
    freeCashFlow: n * 0.9,
  })),
  grossMargin: 0.6,
  operatingMargin: 0.3,
  netCash: true,
  debtYears: null,
  cashConversion: 0.9,
  dilution: -0.02,
  freeCashFlow: 130,
  verdict: "Barata",
  deviation: -0.25,
  ownerYield: 0.05,
};

const pass = (x: Partial<BuffettInput>, id: string) => buffettCriteria({ ...good, ...x }).find((c) => c.id === id)!.pass;
const withYears = (k: number, patch: Partial<BuffettInput["years"][number]>) => good.years.map((y, i) => (i === k ? { ...y, ...patch } : y));

describe("criterio Buffett (datos FICTICIOS)", () => {
  it("marca la que cumple los ocho criterios", () => {
    const r = buffettPick([good], "");
    expect(r.picks.map((p) => p.input.ticker)).toEqual(["BUEN"]);
    expect(r.ranking[0]!.criteria).toHaveLength(8);
    expect(r.ranking[0]!.criteria.every((c) => c.pass)).toBe(true);
  });

  it("un criterio sin dato cuenta como no cumplido", () => {
    const r = buffettPick([{ ...good, dilution: null }], "");
    expect(r.picks).toHaveLength(0);
    expect(r.note).toMatch(/esperaría/);
  });

  it("ROE y ROIC: cada año por encima del 15 %, no solo de media", () => {
    expect(pass({ years: withYears(2, { equity: 2000 }) }, "roe")).toBe(false);
    expect(pass({ years: withYears(4, { investedCapital: 5000 }) }, "roic")).toBe(false);
    expect(pass({ years: good.years.slice(-2) }, "roic")).toBeNull();
  });

  it("ROIC con más caja que capital: si gana, cumple", () => {
    expect(yearRoic({ netIncome: 1, equity: 1, operatingIncome: 10, investedCapital: -50 }, 0.25)).toBe(Infinity);
    expect(yearRoic({ netIncome: 1, equity: 1, operatingIncome: 100, investedCapital: 500 }, 0.25)).toBeCloseTo(0.15);
    expect(pass({ years: good.years.map((y) => ({ ...y, investedCapital: -10 })) }, "roic")).toBe(true);
  });

  it("foso: márgenes altos todos los años, no solo hoy", () => {
    expect(pass({ years: withYears(1, { grossMargin: 0.3 }) }, "moat")).toBe(false);
    expect(pass({ grossMargin: 0.35 }, "moat")).toBe(false);
    // Sin margen bruto (Visa, una aseguradora): mira el operativo de cada año
    expect(pass({ grossMargin: null, operatingMargin: 0.5 }, "moat")).toBe(true);
    expect(pass({ years: good.years.slice(-2) }, "moat")).toBeNull();
  });

  it("caja libre predecible: positiva todos los años", () => {
    expect(pass({ years: withYears(0, { freeCashFlow: -5 }) }, "cash")).toBe(false);
    expect(pass({ cashConversion: 0.5 }, "cash")).toBe(false);
  });

  it("margen de seguridad: tiene que estar «Barata», no basta con «Justa»", () => {
    expect(pass({ verdict: "Justa" }, "price")).toBe(false);
    expect(pass({ verdict: "Cara" }, "price")).toBe(false);
    expect(pass({ ownerYield: 0.02 }, "price")).toBe(false);
  });

  it("descarta pérdidas, deuda alta y dilución", () => {
    expect(pass({ years: withYears(4, { netIncome: -5 }) }, "consistency")).toBe(false);
    expect(pass({ netCash: false, debtYears: 5 }, "debt")).toBe(false);
    expect(pass({ dilution: 0.03 }, "dilution")).toBe(false);
  });

  it("un banco: ROIC, deuda y caja no aplican; se mira su ROE", () => {
    const bank: BuffettInput = { ...good, financial: true, grossMargin: null, operatingMargin: null, netMargin: 0.3, pe: 8, years: good.years.map((y) => ({ netIncome: y.netIncome, equity: y.equity })) };
    const row = buffettPick([bank], "").ranking[0]!;
    expect(row.buy).toBe(true);
    expect(buffettReasons(row)[0]).toMatch(/accionistas/);
  });

  it("varias con «B»: primero la que más caja da por lo que cuesta", () => {
    const r = buffettPick([good, { ...good, id: 2, ticker: "OTRA", ownerYield: 0.08 }], "");
    expect(r.picks.map((p) => p.input.ticker)).toEqual(["OTRA", "BUEN"]);
  });
});
