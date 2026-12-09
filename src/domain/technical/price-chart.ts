/**
 * Serie de precios para el gráfico de la ficha (estilo «5 d · 1 m · 6 m · YTD ·
 * 1 a · 5 a · Máx»), hecha SOLO con lo que ya está guardado: cierres diarios
 * del histórico, cotizaciones de cada día que se abrió la app y velas
 * semanales y mensuales. Sin red ni IA. Donde no hay diario se usa el cierre
 * semanal y se dice.
 */
import { monthsBefore } from "./price-range";

export interface StoredBar {
  date: string;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  close: number;
  volume: number | null;
}

export interface StoredSplit {
  date: string;
  numerator: number;
  denominator: number;
}

/** De dónde sale cada punto: cierre diario del histórico, precio pedido al abrir la app o cierre semanal. */
export type PointKind = "daily" | "quote" | "weekly" | "monthly";

export interface ChartPoint {
  date: string;
  close: number;
  volume: number | null;
  kind: PointKind;
}

export const CHART_PERIODS = ["5d", "1m", "6m", "ytd", "1y", "5y", "max"] as const;
export type ChartPeriod = (typeof CHART_PERIODS)[number];

export const PERIOD_LABELS: Record<ChartPeriod, string> = {
  "5d": "5 d",
  "1m": "1 m",
  "6m": "6 m",
  ytd: "YTD",
  "1y": "1 a",
  "5y": "5 a",
  max: "Máx.",
};

export const PERIOD_NAMES: Record<ChartPeriod, string> = {
  "5d": "en 5 días",
  "1m": "en 1 mes",
  "6m": "en 6 meses",
  ytd: "en lo que va de año",
  "1y": "en 1 año",
  "5y": "en 5 años",
  max: "desde que hay datos",
};

const DAY = 86_400_000;
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/**
 * Factor para llevar un precio de un día a la escala de hoy: las velas guardadas
 * ya vienen ajustadas por splits, pero las cotizaciones de cada día no.
 */
export function splitFactorAfter(date: string, splits: StoredSplit[]): number {
  return splits.filter((s) => s.date > date).reduce((f, s) => f * (s.numerator / s.denominator), 1);
}

export interface PriceSources {
  /** Cierres diarios del histórico (solo con proveedores que dan el diario, p. ej. Tiingo). */
  daily: StoredBar[];
  /** Cotizaciones guardadas al abrir la app o con «Actualizar precios» (sin ajustar por splits). */
  quotes: StoredBar[];
  /** Velas semanales (fecha = lunes de la semana). */
  weekly: StoredBar[];
  /** Velas mensuales (fecha = día 1 del mes). */
  monthly: StoredBar[];
  splits: StoredSplit[];
}

/** Lunes de la semana de una fecha. */
function weekStart(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Todos los cierres conocidos, del más antiguo al más reciente: el diario del
 * histórico, las cotizaciones de cada día (ajustadas por splits) y, en las
 * semanas sin ninguno de los dos, el cierre semanal (fechado el viernes, o el
 * último día con datos si la semana está en curso).
 */
export function mergedCloses(src: PriceSources): ChartPoint[] {
  const byDate = new Map<string, ChartPoint>();
  for (const q of src.quotes) {
    if (!(q.close > 0)) continue;
    const f = splitFactorAfter(q.date, src.splits);
    byDate.set(q.date.slice(0, 10), { date: q.date.slice(0, 10), close: q.close / f, volume: q.volume == null ? null : q.volume * f, kind: "quote" });
  }
  // El cierre oficial del histórico manda sobre el precio guardado ese día,
  // salvo el último día, que puede ser el precio en sesión más reciente
  const lastQuote = [...byDate.keys()].sort().at(-1);
  for (const b of src.daily) {
    if (!(b.close > 0)) continue;
    const date = b.date.slice(0, 10);
    if (date === lastQuote && byDate.has(date)) continue;
    byDate.set(date, { date, close: b.close, volume: b.volume, kind: "daily" });
  }
  const covered = new Set([...byDate.keys()].map(weekStart));
  const last = [...byDate.keys()].sort().at(-1) ?? null;
  for (const w of src.weekly) {
    if (!(w.close > 0)) continue;
    const start = weekStart(w.date);
    if (covered.has(start)) continue;
    let date = addDays(start, 4);
    if (last && date > last && start <= last) date = last;
    if (byDate.has(date)) continue;
    byDate.set(date, { date, close: w.close, volume: w.volume, kind: "weekly" });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface PeriodSeries {
  period: ChartPeriod;
  points: ChartPoint[];
  /** Precio de referencia para la variación del periodo (primer punto o cierre del año anterior en YTD). */
  base: ChartPoint | null;
  /** Variación del periodo (0,12 = +12 %). */
  change: number | null;
  /** Hay tramos con cierres semanales porque no hay diario guardado. */
  usesWeekly: boolean;
  /** Huecos de más de 5 días naturales entre puntos diarios (la app no se abrió esos días). */
  hasGaps: boolean;
}

const pointsFrom = (bars: StoredBar[], kind: PointKind): ChartPoint[] =>
  bars.filter((b) => b.close > 0).map((b) => ({ date: b.date.slice(0, 10), close: b.close, volume: b.volume, kind }));

/**
 * Puntos de un periodo. Los cortos (hasta 1 año) usan los cierres combinados;
 * 5 años, las velas semanales; «Máx.», las mensuales. Todos acaban en el último
 * precio guardado.
 */
export function seriesForPeriod(src: PriceSources, period: ChartPeriod): PeriodSeries {
  const merged = mergedCloses(src);
  const latest = merged.at(-1) ?? null;
  let points: ChartPoint[];
  let base: ChartPoint | null = null;

  if (!latest) return { period, points: [], base: null, change: null, usesWeekly: false, hasGaps: false };

  const withLatest = (pts: ChartPoint[]) => (pts.at(-1)?.date === latest.date ? pts : [...pts.filter((p) => p.date < latest.date), latest]);

  if (period === "5y" || period === "max") {
    const bars = period === "5y" ? src.weekly : src.monthly;
    const from = period === "5y" ? monthsBefore(latest.date, 60) : "";
    // Las velas llevan la fecha de inicio del periodo y el precio de hoy cierra la serie
    points = withLatest(pointsFrom(bars, period === "5y" ? "weekly" : "monthly").filter((p) => p.date >= from));
    if (points.length < 2) points = merged.filter((p) => p.date >= from);
  } else if (period === "5d") {
    points = merged.filter((p) => p.kind !== "weekly" && p.date > addDays(latest.date, -10)).slice(-5);
    // Con la cotización anterior como punto de partida, si es de esos días
    const before = merged.filter((p) => p.date < (points[0]?.date ?? latest.date) && p.date > addDays(latest.date, -14)).at(-1);
    if (before && points.length < 5) points = [before, ...points];
  } else {
    const from = period === "ytd" ? `${latest.date.slice(0, 4)}-01-01` : monthsBefore(latest.date, period === "1m" ? 1 : period === "6m" ? 6 : 12);
    points = merged.filter((p) => p.date >= from);
    if (period === "ytd") {
      // Se compara con el último cierre del año anterior (como mucho 10 días antes del 1 de enero)
      const prev = merged.filter((p) => p.date < from).at(-1);
      if (prev && Date.parse(from) - Date.parse(prev.date) <= 10 * DAY) base = prev;
    }
  }

  base ??= points.length >= 2 ? points[0]! : null;
  const end = points.at(-1);
  const change = base && end && base !== end && base.close > 0 ? end.close / base.close - 1 : null;
  const fine = points.filter((p) => p.kind === "daily" || p.kind === "quote");
  const hasGaps = period !== "5y" && period !== "max" && fine.some((p, k) => k > 0 && Date.parse(p.date) - Date.parse(fine[k - 1]!.date) > 5 * DAY);
  return {
    period,
    points: base && base.date < (points[0]?.date ?? "") ? [base, ...points] : points,
    base,
    change,
    usesWeekly: period !== "5y" && period !== "max" && points.some((p) => p.kind === "weekly"),
    hasGaps,
  };
}

export interface DayChange {
  price: number;
  date: string;
  /** Si el precio es en sesión (Tiingo IEX) o de cierre. */
  source: string | null;
  previous: { close: number; date: string } | null;
  change: number | null;
  changePct: number | null;
}

/**
 * Último precio frente al cierre anterior guardado (diario o cotización; nunca
 * un cierre semanal, que no es «el día anterior»).
 */
export function dayChange(src: PriceSources, latestSource: string | null = null): DayChange | null {
  const merged = mergedCloses(src).filter((p) => p.kind === "daily" || p.kind === "quote");
  const last = merged.at(-1);
  if (!last) return null;
  const prev = merged.at(-2) ?? null;
  const change = prev ? last.close - prev.close : null;
  return {
    price: last.close,
    date: last.date,
    source: latestSource,
    previous: prev ? { close: prev.close, date: prev.date } : null,
    change,
    changePct: prev && prev.close > 0 ? last.close / prev.close - 1 : null,
  };
}
