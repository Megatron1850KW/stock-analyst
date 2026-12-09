import type { Input, Metric } from "@/domain/fundamentals/metrics";
import type { CurrentMultiples } from "@/domain/valuation/multiples";

/**
 * Datos clave de la ficha (estilo panel de bolsa) calculados con los informes
 * ya guardados y el último precio. Deterministas y con su origen.
 */

const capInput = (m: CurrentMultiples): Input | null =>
  m.marketCap.value === null ? null : { label: "Capitalización", value: m.marketCap.value, unit: m.price.currency, sources: m.marketCap.inputs.flatMap((i) => i.sources) };

/** Beneficio por acción de los últimos doce meses = beneficio ÷ acciones (las mismas que la capitalización). */
export function epsMetric(netIncome: Input | null, m: CurrentMultiples | null): Metric {
  const base = { label: "Beneficio por acción (12 meses)", kind: "money" as const, formula: "Beneficio neto (12 meses) ÷ Acciones diluidas" };
  const shares = m?.marketCap.inputs.find((i) => i.unit === "shares") ?? null;
  if (!netIncome || !m || m.marketCap.value === null || !shares) {
    return { ...base, value: null, inputs: [netIncome, shares].filter((x): x is Input => !!x), note: m?.marketCap.note ?? "Falta el beneficio o el número de acciones." };
  }
  // Las acciones ya ajustadas por splits y ADR: capitalización ÷ precio
  const adjusted = m.marketCap.value / m.price.value;
  return { ...base, value: netIncome.value / adjusted, inputs: [netIncome, { ...shares, value: adjusted }] };
}

/** Rentabilidad por dividendo = dividendos pagados en 12 meses ÷ capitalización. */
export function dividendYieldMetric(dividends: Input | null | undefined, m: CurrentMultiples | null): Metric {
  const base = { label: "Rentabilidad por dividendo", kind: "percent" as const, formula: "Dividendos pagados (12 meses) ÷ Capitalización" };
  const cap = m ? capInput(m) : null;
  if (!dividends) {
    return { ...base, value: null, inputs: cap ? [cap] : [], note: "Los informes no muestran dividendos pagados (puede que no reparta dividendo)." };
  }
  if (!cap || cap.value <= 0) return { ...base, value: null, inputs: [dividends], note: m?.marketCap.note ?? "Falta la capitalización." };
  const paid = { ...dividends, value: Math.abs(dividends.value) };
  return { ...base, value: paid.value / cap.value, inputs: [paid, cap] };
}
