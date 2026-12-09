import { ArrowDown, ArrowUp, Check, Minus, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { SourceValue } from "@/components/ui/source-value";
import { CHART_PERIODS, dayChange, PERIOD_LABELS, PERIOD_NAMES, seriesForPeriod, type ChartPeriod, type DayChange, type PeriodSeries } from "@/domain/technical/price-chart";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Analysis } from "@/features/watchlist/analysis";
import { KeyStats } from "./KeyStats";
import type { PriceView } from "./load";
import { Timeline } from "./Timeline";
import { PriceChart, SERIES_COLORS, signed, type CompareSeries } from "./PriceChart";
import { useMarketView } from "./queries";

/**
 * Bloque «Cotización» de la ficha, al estilo de los paneles de bolsa: precio y
 * variación de hoy, gráfico por periodos, «Comparar» con los competidores y sus
 * tarjetas. Todo con lo ya guardado: no pide nada a ningún proveedor.
 */

const money = (v: number, currency: string) => (currency === "GBp" ? `${formatNumber(v, 2)} GBp` : formatCurrency(v, currency));

function Trend({ value, className }: { value: number | null; className?: string }) {
  if (value === null) return null;
  const Icon = value > 0 ? ArrowUp : value < 0 ? ArrowDown : Minus;
  return (
    <span
      className={cn(
        "inline-flex size-[18px] items-center justify-center rounded-full text-white [&_svg]:size-3",
        value > 0 ? "bg-positive" : value < 0 ? "bg-negative" : "bg-muted",
        className,
      )}
      aria-hidden
    >
      <Icon strokeWidth={3} />
    </span>
  );
}

const toneText = (v: number | null) => (v === null ? "text-muted" : v > 0 ? "text-positive-text" : v < 0 ? "text-negative-text" : "text-muted");

/** «desde el cierre del 8 dic» (o «del 3 dic» si la app no se abrió en días). */
function sinceText(d: DayChange): string {
  if (!d.previous) return "";
  return `desde el cierre del ${formatDate(d.previous.date).replace(/ \d{4}$/, "")}`;
}

function PriceHeader({ view, day }: { view: PriceView; day: DayChange | null }) {
  if (!day) {
    return <p className="text-[13px] text-muted">Sin dato de precio todavía. Pulsa «Actualizar precios» (⌘R) para pedirlo.</p>;
  }
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <SourceValue
          info={{ source: view.latestSource ?? "Proveedor de precios", period: `Precio del ${formatDate(day.date)}`, fetchedAt: view.fetchedAt }}
          className="font-serif text-[34px] leading-none font-semibold tabular"
        >
          {money(day.price, view.currency)}
        </SourceValue>
        {day.changePct !== null && day.change !== null ? (
          <span className={cn("flex items-center gap-1.5 text-[17px] font-medium tabular", toneText(day.changePct))}>
            <Trend value={day.changePct} />
            {signed(day.changePct)} ({day.change > 0 ? "+" : ""}
            {formatNumber(day.change, 2)}) <span className="text-[13px] font-normal text-muted">{sinceText(day)}</span>
          </span>
        ) : (
          <span className="text-[13px] text-muted">Sin cierre anterior guardado para calcular la variación del día.</span>
        )}
      </div>
      <p className="mt-1.5 text-[12px] text-muted">
        {formatDate(day.date)}
        {view.fetchedAt && <> · pedido a las {new Date(view.fetchedAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}</>} · {view.currency}
        {day.previous && <> · Cierre anterior {money(day.previous.close, view.currency)}</>}
      </p>
    </div>
  );
}

function Sparkline({ series, colorVar }: { series: PeriodSeries; colorVar?: string }) {
  const pts = series.points;
  if (pts.length < 2) return <div className="h-9 w-24" aria-hidden />;
  const min = Math.min(...pts.map((p) => p.close));
  const max = Math.max(...pts.map((p) => p.close));
  const t0 = Date.parse(pts[0]!.date);
  const span = Date.parse(pts.at(-1)!.date) - t0 || 1;
  const d = pts
    .map((p, k) => `${k ? "L" : "M"}${(((Date.parse(p.date) - t0) / span) * 96).toFixed(1)},${(34 - ((p.close - min) / (max - min || 1)) * 32).toFixed(1)}`)
    .join(" ");
  const color = colorVar ? `var(${colorVar})` : (series.change ?? 0) >= 0 ? "var(--positive)" : "var(--negative)";
  return (
    <svg viewBox="0 0 96 36" className="h-9 w-24 shrink-0 overflow-visible" aria-hidden>
      <path d={d} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function PeerCard({ peer, selfDate, colorVar }: { peer: PriceView & { reason: string | null }; selfDate: string | null; colorVar?: string }) {
  const day = dayChange(peer.sources, peer.latestSource);
  const six = seriesForPeriod(peer.sources, "6m");
  return (
    <Link
      to={`/watchlist/${peer.id}`}
      className="group flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3 transition-colors duration-150 hover:border-accent/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      title={peer.reason ?? undefined}
    >
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[13.5px] font-semibold">
          {colorVar && <span className="size-2 shrink-0 rounded-full" style={{ background: `var(${colorVar})` }} aria-hidden />}
          {peer.ticker}
        </p>
        <p className="truncate text-[12px] text-muted">{peer.name}</p>
      </div>
      <Sparkline series={six} />
      <div className="text-right tabular">
        <p className="text-[13.5px] font-medium">{day ? money(day.price, peer.currency) : "Sin dato"}</p>
        {day?.changePct != null && (
          <p className={cn("flex items-center justify-end gap-1 text-[12px]", toneText(day.changePct))}>
            {signed(day.changePct)} <Trend value={day.changePct} className="size-3.5 [&_svg]:size-2.5" />
          </p>
        )}
        {day && selfDate && day.date !== selfDate && <p className="text-[11px] text-muted">precio del {formatDate(day.date).replace(/ \d{4}$/, "")}</p>}
      </div>
    </Link>
  );
}

export function MarketPanel({ securityId, analysis }: { securityId: number; analysis: Analysis | null }) {
  const { data, isLoading } = useMarketView(securityId);
  const [period, setPeriod] = useState<ChartPeriod>("6m");
  const [compareIds, setCompareIds] = useState<number[]>([]);

  const self = data?.self ?? null;
  const peers = useMemo(() => data?.peers ?? [], [data]);
  const series = useMemo(() => (self ? seriesForPeriod(self.sources, period) : null), [self, period]);
  const day = useMemo(() => (self ? dayChange(self.sources, self.latestSource) : null), [self]);
  /** Color fijo por competidor (por su orden en la lista), aunque se quite otro. */
  const colorOf = (id: number): string => SERIES_COLORS[Math.min(peers.findIndex((p) => p.id === id) + 1, SERIES_COLORS.length - 1)] ?? SERIES_COLORS[1];
  const compare: CompareSeries[] = useMemo(
    () =>
      peers
        .filter((p) => compareIds.includes(p.id))
        .slice(0, SERIES_COLORS.length - 1)
        .map((p) => ({ ticker: p.ticker, colorVar: colorOf(p.id), series: seriesForPeriod(p.sources, period) })),
    [peers, compareIds, period],
  );

  if (isLoading) return <div className="h-[420px] animate-pulse rounded-[var(--radius-card)] bg-surface" />;
  if (!self || !series) return null;

  const hasChart = series.points.length >= 2;
  const toggle = (id: number) => setCompareIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <div>
      <PriceHeader view={self} day={day} />

      <div className="mt-5 rounded-[var(--radius-card)] border border-border bg-surface/60 p-4">
        {peers.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Comparar con competidores">
            <span className="mr-1 text-[12.5px] font-medium text-muted">Comparar:</span>
            {peers.slice(0, SERIES_COLORS.length - 1).map((p) => {
              const on = compareIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(p.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors duration-150",
                    on ? "border-text/30 bg-bg text-text" : "border-border text-muted hover:text-text",
                  )}
                >
                  {on ? <Check className="size-3" aria-hidden /> : <Plus className="size-3" aria-hidden />}
                  <span className="size-2 rounded-full" style={{ background: `var(${colorOf(p.id)})` }} aria-hidden />
                  {p.ticker}
                </button>
              );
            })}
            {compareIds.length > 0 && (
              <button type="button" onClick={() => setCompareIds([])} className="text-[12px] text-muted underline-offset-2 hover:text-text hover:underline">
                Quitar comparación
              </button>
            )}
          </div>
        )}

        <p className="mb-1 text-[13px]">
          {series.change !== null ? (
            <>
              <span className={cn("font-semibold tabular", toneText(series.change))}>{signed(series.change)}</span>{" "}
              <span className="text-muted">{PERIOD_NAMES[period]}</span>
              {compare.length > 0 && <span className="text-muted"> · líneas en % desde el inicio del periodo</span>}
            </>
          ) : (
            <span className="text-muted">Sin datos suficientes para este periodo.</span>
          )}
        </p>

        {hasChart ? (
          <PriceChart ticker={self.ticker} currency={self.currency} series={series} compare={compare} />
        ) : (
          <div className="flex h-[210px] items-center justify-center text-[13px] text-muted">Aún no hay precios guardados para dibujar este periodo.</div>
        )}

        <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label="Periodo del gráfico">
          {CHART_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-[12.5px] font-medium tabular transition-colors duration-150",
                period === p ? "bg-sand/70 text-text" : "text-muted hover:bg-bg hover:text-text",
              )}
            >
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>
        {(series.usesWeekly || series.hasGaps) && (
          <p className="mt-2 text-[11.5px] text-muted">
            {series.usesWeekly && "Algunos tramos usan el cierre semanal: este valor no tiene cierres diarios guardados para esas fechas. "}
            {series.hasGaps && "Hay días sin precio guardado (la app no se abrió esos días); la línea los une."}
          </p>
        )}
        <p className="mt-2 text-[11.5px] text-muted">
          Sin consultas nuevas: precios que la app ya guarda al abrirse y con su histórico. No es precio en tiempo real.
        </p>
      </div>

      <div className="mt-6">
        <h3 className="mb-1 text-[14px] font-semibold">Datos clave</h3>
        <KeyStats view={self} day={day} analysis={analysis} />
        <p className="mt-2 text-[11.5px] text-muted">Capitalización, PER, dividendo y BPA calculados con sus informes y el último precio; pasa el ratón para ver de dónde sale cada cifra.</p>
      </div>

      {peers.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-2 text-[14px] font-semibold">Comparables</h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {peers.map((p) => (
              <PeerCard key={p.id} peer={p} selfDate={day?.date ?? null} colorVar={compareIds.includes(p.id) ? colorOf(p.id) : undefined} />
            ))}
          </div>
          <p className="mt-2 text-[11.5px] text-muted">Precio de cada competidor tal como se guardó la última vez (se renueva como mucho cada 7 días) y su evolución de 6 meses.</p>
        </div>
      )}

      <div className="mt-6">
        <h3 className="mb-1 text-[14px] font-semibold">Eventos</h3>
        <Timeline view={data!} />
      </div>
    </div>
  );
}
