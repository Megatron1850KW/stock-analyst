import { describe, expect, it } from "vitest";
import { highlights, netCashOf, sortRows, withNetCashInEur, type ComparisonRow } from "./rows";
import type { Fundamentals, Metric } from "@/domain/fundamentals/metrics";

// Filas FICTICIAS
const row = (ticker: string, p: { dev?: number | null; fcf?: number | null; ratio?: number | null; netCash?: boolean; growth?: number | null }): ComparisonRow => ({
  id: ticker.length,
  ticker,
  name: `${ticker} (ficticia)`,
  sector: null,
  kind: "stock",
  price: null,
  valuation: { verdict: p.dev == null ? null : p.dev < -0.15 ? "Barata" : p.dev > 0.15 ? "Cara" : "Justa", score: null, deviation: p.dev ?? null },
  fcfYield: p.fcf ?? null,
  debt: { level: p.ratio === undefined && !p.netCash ? null : "Baja", years: null, netCash: !!p.netCash, ratio: p.ratio ?? null },
  netCash: null,
  growth: { value: p.growth ?? null, basis: "year", period: "último año" },
  operatingMargin: null,
  grossMargin: null, netMargin: null, financial: false,
  revenue: [],
  ai: null,
  quality: null,
  verdict: { outcome: null, reason: "", vsPeers: null, peers: 0 },
});

const rows = [
  row("AAA", { dev: 0.2, fcf: 0.02, ratio: 3, growth: 0.05 }),
  row("BBB", { dev: -0.4, fcf: 0.06, ratio: -2, netCash: true, growth: -0.1 }),
  row("CCC", { dev: null, fcf: null, ratio: -0.5, netCash: true, growth: 0.3 }),
];

describe("comparativa", () => {
  it("ordena por cada pregunta y deja al final las que no tienen dato", () => {
    expect(sortRows(rows, "cheapest").map((r) => r.ticker)).toEqual(["BBB", "AAA", "CCC"]);
    expect(sortRows(rows, "cash").map((r) => r.ticker)).toEqual(["BBB", "AAA", "CCC"]);
    expect(sortRows(rows, "debt").map((r) => r.ticker)).toEqual(["BBB", "CCC", "AAA"]);
    expect(sortRows(rows, "growth").map((r) => r.ticker)).toEqual(["CCC", "AAA", "BBB"]);
    expect(sortRows([rows[2]!, rows[0]!], "ticker").map((r) => r.ticker)).toEqual(["AAA", "CCC"]);
  });

  it("destaca la mejor en cada pregunta solo si hay con quién comparar", () => {
    expect(highlights(rows).map((h) => `${h.key}:${h.row.ticker}`)).toEqual(["cheapest:BBB", "cash:BBB", "debt:BBB", "growth:CCC"]);
    expect(highlights([rows[0]!])).toEqual([]);
  });
});

describe("caja neta (datos FICTICIOS)", () => {
  const m = (value: number | null, unit = "USD"): Metric => ({ label: "", kind: "money", value, formula: "", inputs: value === null ? [] : [{ label: "", value, unit, sources: [] }] });
  const f = (cash: number | null, debt: number | null): Fundamentals =>
    ({ netDebt: m(cash === null ? null : (debt ?? 0) - cash), cash: m(cash), grossDebt: m(debt), revenue: null }) as unknown as Fundamentals;

  it("caja e inversiones a corto − deuda financiera total", () => {
    expect(netCashOf(f(800, 300))).toMatchObject({ value: 500, cash: 800, debt: 300, currency: "USD", debtMissing: false });
    expect(netCashOf(f(100, 400))!.value).toBe(-300);
  });

  it("sin deuda publicada cuenta como 0; sin caja no hay dato", () => {
    expect(netCashOf(f(250, null))).toMatchObject({ value: 250, debt: 0, debtMissing: true });
    expect(netCashOf(f(null, 400))).toBeNull();
  });
});

describe("ordenar por caja neta (datos FICTICIOS)", () => {
  const nc = (value: number, currency: string) => ({ value, cash: 0, debt: 0, currency, debtMissing: false });
  const base = rows[0]!;
  const list: ComparisonRow[] = [
    { ...base, id: 1, ticker: "USD1", netCash: nc(1_000, "USD") },
    { ...base, id: 2, ticker: "EUR1", netCash: nc(1_000, "EUR") },
    { ...base, id: 3, ticker: "DEUD", netCash: nc(-500, "EUR") },
    { ...base, id: 4, ticker: "SIND", netCash: null },
    { ...base, id: 5, ticker: "JPY1", netCash: nc(1_000_000, "JPY") },
  ];
  // 1 € = 1,25 $ (tipo antiguo y uno reciente); no hay tipo del yen
  const rates = [
    { date: "2026-01-02", quote: "USD", rate: 1.0 },
    { date: "2026-11-02", quote: "USD", rate: 1.25 },
  ];

  it("pasa a euros con el último tipo guardado y ordena de más caja a más deuda", () => {
    const eur = withNetCashInEur(list, rates);
    expect(eur.find((r) => r.ticker === "USD1")!.netCash!.eur).toBeCloseTo(800);
    expect(eur.find((r) => r.ticker === "EUR1")!.netCash!.eur).toBe(1_000);
    expect(eur.find((r) => r.ticker === "JPY1")!.netCash!.eur).toBeNull();
    expect(sortRows(eur, "netCash").map((r) => r.ticker)).toEqual(["EUR1", "USD1", "DEUD", "JPY1", "SIND"]);
  });
});
