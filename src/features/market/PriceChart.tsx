import {
  AreaSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  type ISeriesApi,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ChartPeriod, ChartPoint, PeriodSeries } from "@/domain/technical/price-chart";
import { formatDate, formatMonthYear, formatNumber, formatPercent } from "@/lib/format";

/**
 * Gráfico de área del precio con TradingView Lightweight Charts (Apache 2.0),
 * con el volumen debajo si se conoce. Al comparar con competidores pasa a
 * líneas en % desde el primer día del periodo (una sola escala).
 */

function subscribeTheme(cb: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  mq.addEventListener("change", cb);
  return () => {
    obs.disconnect();
    mq.removeEventListener("change", cb);
  };
}
const themeKey = () => `${document.documentElement.getAttribute("data-theme") ?? ""}|${window.matchMedia("(prefers-color-scheme: dark)").matches}`;
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** Color de un token con transparencia (el lienzo del gráfico no entiende color-mix). */
function alpha(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
const toTime = (iso: string) => (Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 1000) as UTCTimestamp;
const fromTime = (t: Time) => new Date((t as number) * 1000).toISOString().slice(0, 10);

/** Colores de las series en orden fijo: la propia empresa y, después, cada competidor. */
export const SERIES_COLORS = ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"] as const;

export interface CompareSeries {
  ticker: string;
  colorVar: string;
  series: PeriodSeries;
}

export interface PriceChartProps {
  ticker: string;
  currency: string;
  series: PeriodSeries;
  /** Competidores a superponer (en % desde el inicio del periodo). */
  compare: CompareSeries[];
}

const KIND_NOTE: Record<ChartPoint["kind"], string> = {
  daily: "cierre",
  quote: "precio guardado ese día",
  weekly: "cierre semanal",
  monthly: "cierre mensual",
};

/** Fechas en el eje y en la ayuda: día en los periodos cortos, mes en los largos. */
const shortPeriod = (p: ChartPeriod) => p === "5d" || p === "1m" || p === "6m" || p === "ytd" || p === "1y";

/** Variación de un punto frente a la base del periodo. */
const pct = (s: PeriodSeries, close: number) => (s.base && s.base.close > 0 ? close / s.base.close - 1 : null);

export function PriceChart({ ticker, currency, series, compare }: PriceChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const theme = useSyncExternalStore(subscribeTheme, themeKey);
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const comparing = compare.length > 0;
  const cur = currency === "GBp" ? "GBp" : currency;
  const money = (v: number) => `${formatNumber(v, v >= 1000 ? 0 : 2)} ${cur}`;
  const withVolume = !comparing && shortPeriod(series.period) && series.points.some((p) => p.volume !== null && p.kind !== "weekly");

  useEffect(() => {
    const el = ref.current;
    if (!el || series.points.length === 0) return;
    const text = token("--text-muted");
    const grid = token("--chart-grid");
    const up = (series.change ?? 0) >= 0;
    const tone = token(up ? "--positive" : "--negative");
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: text, fontFamily: "Inter, system-ui, sans-serif", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: grid } },
      rightPriceScale: { borderVisible: false, mode: comparing ? PriceScaleMode.Percentage : PriceScaleMode.Normal, scaleMargins: { top: 0.08, bottom: withVolume ? 0.22 : 0.06 } },
      timeScale: {
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        tickMarkFormatter: (t: Time) => (shortPeriod(series.period) ? formatDate(fromTime(t)).replace(/ \d{4}$/, "") : formatMonthYear(fromTime(t))),
      },
      localization: {
        locale: "es-ES",
        priceFormatter: (p: number) => formatNumber(p, p >= 1000 ? 0 : 2),
        percentageFormatter: (p: number) => `${p > 0 ? "+" : ""}${formatNumber(p, Math.abs(p) >= 100 ? 0 : 1)} %`,
        timeFormatter: (t: Time) => formatDate(fromTime(t)),
      },
      crosshair: { horzLine: { visible: !comparing } },
      handleScroll: false,
      handleScale: false,
    });

    const main: ISeriesApi<SeriesType> = comparing
      ? chart.addSeries(LineSeries, { color: token(SERIES_COLORS[0]), lineWidth: 2, priceLineVisible: false, lastValueVisible: true })
      : chart.addSeries(AreaSeries, {
          lineColor: tone,
          topColor: alpha(tone, 0.28),
          bottomColor: alpha(tone, 0.02),
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
        });
    main.setData(series.points.map((p) => ({ time: toTime(p.date), value: p.close })));
    if (!comparing && series.base) {
      main.createPriceLine({ price: series.base.close, color: text, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: "" });
    }

    if (withVolume) {
      const vol = chart.addSeries(HistogramSeries, { priceScaleId: "volumen", priceLineVisible: false, lastValueVisible: false, color: alpha(text, 0.35) });
      chart.priceScale("volumen").applyOptions({ scaleMargins: { top: 0.84, bottom: 0 }, visible: false });
      vol.setData(series.points.filter((p) => p.volume !== null && p.kind !== "weekly").map((p) => ({ time: toTime(p.date), value: p.volume! })));
    }

    const from = series.points[0]?.date ?? "";
    for (const c of compare) {
      const line = chart.addSeries(LineSeries, { color: token(c.colorVar), lineWidth: 2, priceLineVisible: false, lastValueVisible: true });
      line.setData(c.series.points.filter((p) => p.date >= from).map((p) => ({ time: toTime(p.date), value: p.close })));
    }

    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove((param) => setHoverDate(param.time ? fromTime(param.time) : null));
    return () => chart.remove();
  }, [series, compare, comparing, withVolume, theme]);

  // Lo que se lee arriba: el punto bajo el ratón o, si no, el último
  const at = (s: PeriodSeries, date: string | null) => (date ? s.points.filter((p) => p.date <= date).at(-1) : s.points.at(-1)) ?? null;
  const point = at(series, hoverDate);
  const label = (p: ChartPoint) => (shortPeriod(series.period) || p.kind === "weekly" ? formatDate(p.date) : formatMonthYear(p.date));

  return (
    <figure className="m-0">
      <div className="mb-2 flex min-h-[20px] flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted tabular" aria-live="polite">
        {point && !comparing && (
          <span>
            <span className="text-text">{label(point)}</span> · {KIND_NOTE[point.kind]} <span className="font-medium text-text">{money(point.close)}</span>
            {pct(series, point.close) !== null && <> ({signed(pct(series, point.close)!)})</>}
            {point.volume !== null && point.kind !== "weekly" && withVolume && <> · volumen {formatVolume(point.volume)}</>}
          </span>
        )}
        {point && comparing && (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-text">{label(point)}</span>
            {[{ ticker, colorVar: SERIES_COLORS[0], series }, ...compare].map((c) => {
              const p = at(c.series, point.date);
              const v = p ? pct(c.series, p.close) : null;
              return (
                <span key={c.ticker} className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 rounded" style={{ background: `var(${c.colorVar})` }} aria-hidden />
                  <span className="font-medium text-text">{c.ticker}</span> {v === null ? "Sin dato" : signed(v)}
                </span>
              );
            })}
          </span>
        )}
      </div>
      <div
        ref={ref}
        className="h-[210px] w-full"
        role="img"
        aria-label={comparing ? `Evolución en % de ${ticker} frente a ${compare.map((c) => c.ticker).join(", ")}` : `Precio de ${ticker} ${series.period}`}
      />
      <figcaption className="sr-only">Gráfico del precio; la variación del periodo está escrita encima.</figcaption>
    </figure>
  );
}

export const signed = (v: number) => `${v > 0 ? "+" : ""}${formatPercent(v, 2)}`;

export function formatVolume(v: number): string {
  if (v >= 1e6) return `${formatNumber(v / 1e6, 1)} M`;
  if (v >= 1e3) return `${formatNumber(v / 1e3, 0)} mil`;
  return formatNumber(v, 0);
}
