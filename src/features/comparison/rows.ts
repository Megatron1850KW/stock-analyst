import { sectorFromSic } from "@/domain/portfolio/sector";
import { isFinancial } from "@/domain/scoring/financial";
import { FxTable, majorUnit, type FxRate } from "@/domain/portfolio/fx";
import type { Fundamentals } from "@/domain/fundamentals/metrics";
import type { DebtLevel } from "@/domain/scoring/debt-level";
import type { Outcome } from "@/domain/scoring/peer-verdict";
import type { Verdict } from "@/domain/scoring/valuation-score";
import type { StoredAnalysis } from "@/features/ai/equity-analysis";
import type { EquityAnalysis } from "@/features/ai/schema";
import type { SecurityDetail } from "@/features/watchlist/load";

/**
 * Fila de la comparativa de la portada: las mismas 4 preguntas de la ficha
 * (§6), ya calculadas, para ver todos los valores de un vistazo.
 */
export interface ComparisonRow {
  id: number;
  ticker: string;
  name: string;
  sector: string | null;
  kind: "stock";
  price: { value: number; currency: string; date: string } | null;
  valuation: { verdict: Verdict | null; score: number | null; deviation: number | null };
  /** Caja libre ÷ capitalización. */
  fcfYield: number | null;
  debt: {
    level: DebtLevel | null;
    years: number | null;
    netCash: boolean;
    /** Deuda neta ÷ caja libre (negativo = caja neta); null sin caja libre positiva. Sirve para ordenar. */
    ratio: number | null;
  };
  /**
   * Caja neta = caja e inversiones a corto − deuda financiera total, del último
   * balance publicado (positivo = caja neta; negativo = deuda neta). Moneda de sus cuentas.
   */
  netCash: {
    value: number;
    cash: number;
    debt: number;
    currency: string;
    debtMissing: boolean;
    /** La misma cifra en euros (último tipo del BCE guardado), solo para ordenar; null sin tipo de cambio. */
    eur?: number | null;
  } | null;
  growth: { value: number | null; basis: "quarter" | "ytd" | "year"; period: string };
  operatingMargin: number | null;
  /** Beneficio bruto ÷ ventas (últimos 12 meses o último año). */
  grossMargin: number | null;
  /** Beneficio neto ÷ ventas: lo que se mira en un banco. */
  netMargin: number | null;
  /**
   * Banco, aseguradora o similar: no publica beneficio bruto ni operativo, y la
   * caja libre y la deuda no se miden como en una industrial («No aplica»).
   */
  financial: boolean;
  /** Ventas de los últimos ejercicios (hasta 6), para la mini línea. */
  revenue: number[];
  ai: { postura: EquityAnalysis["veredicto"]["postura"]; date: string } | null;
  /** Nota de calidad 0–100 (§8.2). */
  quality: number | null;
  /** ¿Oportunidad o trampa? (§8.3) y cómo está frente a sus competidores. */
  verdict: PeerSummary;
}

export interface PeerSummary {
  outcome: Outcome | null;
  reason: string;
  caution?: string;
  vsPeers: Verdict | null;
  peers: number;
}

export function comparisonRow(
  detail: SecurityDetail,
  ai: { stored: StoredAnalysis | null; createdAt: string } | null,
  peers: PeerSummary = { outcome: null, reason: "", vsPeers: null, peers: 0 },
): ComparisonRow | null {
  const s = detail.security;
  const a = detail.analysis;
  if (!s || !a) return null;
  const netDebt = a.current.netDebt.value;
  const financial = isFinancial(a.current, s.sector ?? sectorFromSic(s.sic));
  const fcf = a.current.freeCashFlow.value;
  return {
    id: s.id,
    ticker: s.ticker,
    name: s.name,
    sector: s.sic_description ?? s.sector ?? null,
    kind: "stock",
    price: a.price ? { value: a.price.value, currency: a.price.currency, date: a.price.date } : null,
    valuation: { verdict: a.valuation?.verdict ?? null, score: a.valuation?.score ?? null, deviation: a.valuation?.deviation ?? null },
    fcfYield: a.multiples?.fcfYield.value ?? null,
    debt: { level: a.debt, years: netDebt !== null && netDebt > 0 ? a.current.debtYears.value : null, netCash: netDebt !== null && netDebt <= 0, ratio: netDebt !== null && fcf !== null && fcf > 0 ? netDebt / fcf : null },
    netCash: netCashOf(a.current),
    growth: { value: a.growth.revenue.value, basis: a.growth.basis, period: a.growth.period },
    operatingMargin: a.current.operatingMargin.value,
    grossMargin: a.current.grossMargin.value,
    netMargin: a.current.netMargin.value,
    financial,
    revenue: a.years.slice(-6).map((y) => y.revenue?.value).filter((v): v is number => typeof v === "number"),
    ai: ai?.stored ? { postura: ai.stored.analysis.veredicto.postura, date: ai.createdAt } : null,
    quality: a.quality.score,
    verdict: peers,
  };
}

/** Caja neta con lo que ya calcula la ficha (es la deuda neta con el signo cambiado). */
export function netCashOf(c: Fundamentals): ComparisonRow["netCash"] {
  const nd = c.netDebt.value;
  const cash = c.cash.value;
  if (nd === null || cash === null) return null;
  return {
    value: -nd,
    cash,
    debt: c.grossDebt.value ?? 0,
    currency: c.cash.inputs[0]?.unit ?? c.revenue?.unit ?? "USD",
    debtMissing: c.grossDebt.value === null,
  };
}

/**
 * Pasa la caja neta a euros para poder ordenar empresas que publican en
 * divisas distintas. Usa el último tipo guardado de cada divisa (para ordenar
 * basta; la cifra que se ve sigue en su divisa).
 */
export function withNetCashInEur(rows: ComparisonRow[], rates: FxRate[]): ComparisonRow[] {
  const table = new FxTable(rates);
  const last = new Map<string, string>();
  for (const r of rates) if ((last.get(r.quote) ?? "") < r.date) last.set(r.quote, r.date);
  return rows.map((r) => {
    if (!r.netCash) return r;
    const cur = majorUnit(r.netCash.currency).currency;
    const per = table.eurPer(r.netCash.currency, last.get(cur) ?? "9999-12-31");
    return { ...r, netCash: { ...r.netCash, eur: per ? r.netCash.value * per.value : null } };
  });
}

export type SortKey = "cheapest" | "quality" | "cash" | "netCash" | "debt" | "growth" | "margin" | "ticker";

export const SORT_LABELS: Record<SortKey, string> = {
  cheapest: "Más barata frente a su historia",
  quality: "Mejor negocio (calidad)",
  cash: "Más caja libre",
  netCash: "Más caja neta (de mejor a peor)",
  debt: "Menos deuda",
  growth: "Más crecimiento",
  margin: "Mayor margen neto",
  ticker: "Ticker (A-Z)",
};

/** Deuda comparable: años de caja libre para pagarla (negativo = caja neta, cuanta más mejor); sin caja libre, al final. */
const debtRank = (r: ComparisonRow) => r.debt.ratio ?? (r.debt.netCash ? 0 : Infinity);

/** Ordena sin perder filas: las que no tienen dato van al final. */
export function sortRows(rows: ComparisonRow[], key: SortKey): ComparisonRow[] {
  const value = (r: ComparisonRow): number | null => {
    switch (key) {
      case "cheapest": return r.valuation.deviation;
      case "quality": return r.quality === null ? null : -r.quality;
      case "cash": return r.fcfYield === null ? null : -r.fcfYield;
      case "netCash": return r.netCash?.eur == null ? null : -r.netCash.eur;
      case "debt": return r.debt.level === null ? null : debtRank(r);
      case "growth": return r.growth.value === null ? null : -r.growth.value;
      case "margin": return r.netMargin === null ? null : -r.netMargin;
      case "ticker": return null;
    }
  };
  return [...rows].sort((a, b) => {
    if (key === "ticker") return a.ticker.localeCompare(b.ticker);
    const va = value(a);
    const vb = value(b);
    if (va === null && vb === null) return a.ticker.localeCompare(b.ticker);
    if (va === null) return 1;
    if (vb === null) return -1;
    return va - vb || a.ticker.localeCompare(b.ticker);
  });
}

export interface Highlight {
  key: Exclude<SortKey, "ticker" | "margin" | "netCash">;
  row: ComparisonRow;
}

/** La mejor de la lista en cada pregunta (solo si hay al menos dos con dato). */
export function highlights(rows: ComparisonRow[]): Highlight[] {
  const out: Highlight[] = [];
  for (const key of ["cheapest", "quality", "cash", "debt", "growth"] as const) {
    const sorted = sortRows(rows, key);
    const withData = sorted.filter((r) =>
      key === "cheapest" ? r.valuation.deviation !== null : key === "quality" ? r.quality !== null : key === "cash" ? r.fcfYield !== null : key === "debt" ? r.debt.level !== null : r.growth.value !== null,
    );
    if (withData.length >= 2) out.push({ key, row: withData[0]! });
  }
  return out;
}
