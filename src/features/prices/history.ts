import type { PriceProvider } from "@/data/prices/provider";
import type { Db } from "@/db/client";
import { getPriceHistoryMeta, replaceDailyBars, replacePriceBars, replaceSplits, savePriceHistoryMeta } from "@/db/repo";
import { HISTORY_YEARS } from "@/domain/fundamentals/history-filings";
import { aggregateBars } from "@/domain/technical/candles";
import { describeScaleBreaks, repairScaleBreaks } from "@/domain/technical/scale-breaks";

/** Años de cierres diarios que se guardan para el gráfico de la ficha (1 mes … 1 año). */
export const DAILY_YEARS = 2;

/** El histórico mensual apenas cambia: se vuelve a pedir como mucho una vez cada 30 días. */
export const HISTORY_MAX_AGE_DAYS = 30;

export interface HistoryTarget {
  id: number;
  ticker: string;
  currency: string;
  /** Símbolo en el proveedor, si no es el ticker (bolsas europeas). */
  symbol?: string;
  /** Acción, ETF o ETC: en los fondos se corrigen los saltos de escala. */
  kind?: "stock" | "etf" | "etc";
}

export type HistorySyncResult =
  | { status: "skipped" }
  | { status: "updated"; months: number; firstDate: string | null; splitsChecked: boolean; note: string | null };

/** EDGAR usa BRK-B; los proveedores de precios, también con guion. */
export const providerSymbol = (ticker: string) => ticker.replace(/\./g, "-");

export function historyIsFresh(fetchedAt: string | null | undefined, today: Date): boolean {
  if (!fetchedAt) return false;
  return today.getTime() - Date.parse(fetchedAt) < HISTORY_MAX_AGE_DAYS * 86_400_000;
}

/**
 * Descarga ~11 años de cierres diarios, los guarda como velas semanales y
 * mensuales (y los 2 últimos años del diario, para el gráfico de la ficha) y
 * el historial de splits.
 * Si el proveedor no da splits, se sigue adelante y se anota.
 */
export async function syncPriceHistory(
  db: Db,
  provider: PriceProvider,
  target: HistoryTarget,
  { force = false, today = new Date() }: { force?: boolean; today?: Date } = {},
): Promise<HistorySyncResult> {
  const meta = await getPriceHistoryMeta(db, target.id);
  // Un histórico reciente vale aunque sea de otro proveedor (Tiingo o su respaldo, Yahoo):
  // así, alternar entre ellos un día no vuelve a descargar 11 años de precios
  if (!force && meta && historyIsFresh(meta.fetched_at, today)) return { status: "skipped" };

  const symbol = target.symbol ?? providerSymbol(target.ticker);
  const from = `${today.getUTCFullYear() - HISTORY_YEARS}-01-01`;
  const { bars: daily, weekly, monthly: monthlyBars, splits, splitsError } = await provider.history(symbol, from);
  if (daily.length === 0) throw new Error(`${provider.label} no tiene histórico de precios de ${target.ticker}`);
  // Velas del proveedor (con fecha de cierre) o agregadas del diario; siempre con fecha de inicio del periodo
  let monthly = aggregateBars(monthlyBars ?? daily, "1mo");
  let weeklyBars = aggregateBars(weekly ?? daily, "1w");
  // Un fondo no multiplica ni divide su precio por 2,5 de una vela a otra: es un split mal ajustado
  let scaleNote: string | null = null;
  if (target.kind === "etf" || target.kind === "etc") {
    const m = repairScaleBreaks(monthly, splits ?? []);
    const w = repairScaleBreaks(weeklyBars, splits ?? []);
    monthly = m.bars;
    weeklyBars = w.bars;
    scaleNote = describeScaleBreaks(m.breaks.length > 0 ? m.breaks : w.breaks);
  }
  await replacePriceBars(db, target.id, "1mo", monthly, target.currency, provider.id);
  await replacePriceBars(db, target.id, "1w", weeklyBars, target.currency, provider.id);
  // El diario ya ha llegado (Tiingo): se guardan sus 2 últimos años para el gráfico
  // de la ficha. Si el proveedor solo da semanas (Alpha Vantage, Yahoo), no hay diario.
  if (!weekly) {
    const since = `${today.getUTCFullYear() - DAILY_YEARS}-${today.toISOString().slice(5, 10)}`;
    await replaceDailyBars(db, target.id, daily.filter((b) => b.date >= since), target.currency, provider.id);
  }

  const splitsChecked = splits !== null;
  const note = [splitsChecked ? null : `No se pudo consultar el historial de splits (${splitsError ?? "el proveedor no lo da"}).`, scaleNote].filter(Boolean).join(" ") || null;
  if (splits) await replaceSplits(db, target.id, splits, provider.id);
  const firstDate = daily[0]!.date;
  await savePriceHistoryMeta(db, target.id, {
    source: provider.id,
    first_date: firstDate,
    last_date: daily[daily.length - 1]!.date,
    splits_checked: splitsChecked ? 1 : 0,
    note,
  });
  return { status: "updated", months: monthly.length, firstDate, splitsChecked, note };
}
