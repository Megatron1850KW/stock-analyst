import type { ReactNode } from "react";
import { SourceValue, type SourceInfo } from "@/components/ui/source-value";
import { priceStats } from "@/domain/technical/price-range";
import type { DayChange } from "@/domain/technical/price-chart";
import { formatDate, formatNumber, formatPercent, SIN_DATO } from "@/lib/format";
import type { Analysis } from "@/features/watchlist/analysis";
import { currencySymbol, formatMetric } from "@/features/watchlist/ficha/format";
import { MetricValue } from "@/features/watchlist/ficha/MetricValue";
import { dividendYieldMetric, epsMetric } from "./key-stats";
import type { PriceView } from "./load";
import { formatVolume } from "./PriceChart";

/** Tabla de datos clave bajo el gráfico (hito 2): precio del día, 52 semanas y cifras de los informes. */

function Cell({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border/70 py-2">
      <dt className="text-[12.5px] text-muted">
        {label}
        {hint && <span className="block text-[11px] text-muted/80">{hint}</span>}
      </dt>
      <dd className="text-right text-[13px] font-medium tabular">{children}</dd>
    </div>
  );
}

export function KeyStats({ view, day, analysis }: { view: PriceView; day: DayChange | null; analysis: Analysis | null }) {
  const cur = view.currency === "GBp" ? "GBp" : currencySymbol(view.currency);
  const num = (v: number | null | undefined) => (v == null ? SIN_DATO : `${formatNumber(v, v >= 1000 ? 0 : 2)} ${cur}`);
  const lastQuote = view.sources.quotes.at(-1);
  const today = day && lastQuote && lastQuote.date === day.date ? lastQuote : null;
  const src: SourceInfo = { source: view.latestSource ?? "Proveedor de precios", period: day ? `Sesión del ${formatDate(day.date)}` : null, fetchedAt: view.fetchedAt };
  const stats = day ? priceStats(view.sources.weekly.map((b) => ({ date: b.date, high: b.high ?? null, low: b.low ?? null, close: b.close })), { value: day.price, date: day.date }) : null;
  const r52 = stats?.range52 ?? null;
  const m = analysis?.multiples ?? null;
  const eps = epsMetric(analysis?.current.netIncome ?? null, m);
  const div = dividendYieldMetric(analysis?.dividendsPaid, m);
  const epsUnit = eps.inputs[0]?.unit ?? "";
  const volume = today?.volume ?? view.sources.daily.find((d) => d.date === day?.date)?.volume ?? null;

  return (
    <dl className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3" aria-label="Datos clave">
      <Cell label="Apertura">
        <SourceValue info={src}>{num(today?.open)}</SourceValue>
      </Cell>
      <Cell label="Máx. / mín. del día">
        <SourceValue info={src}>{today?.high != null && today.low != null ? `${num(today.high)} · ${num(today.low)}` : SIN_DATO}</SourceValue>
      </Cell>
      <Cell label="Cierre anterior">{day?.previous ? num(day.previous.close) : SIN_DATO}</Cell>
      <Cell label="Rango de 52 semanas" hint="mínimo · máximo">
        {r52 ? `${num(r52.low)} · ${num(r52.high)}` : SIN_DATO}
      </Cell>
      <Cell label="Volumen" hint="acciones negociadas">
        {volume != null ? formatVolume(volume) : SIN_DATO}
      </Cell>
      <Cell label="Capitalización" hint="lo que vale en bolsa">
        {m ? <MetricValue metric={m.marketCap}>{formatMetric(m.marketCap, m.price.currency)}</MetricValue> : SIN_DATO}
      </Cell>
      <Cell label="PER" hint="años de beneficio que pagas">
        {m ? <MetricValue metric={m.pe} /> : SIN_DATO}
      </Cell>
      <Cell label="Rentabilidad por dividendo" hint="lo que reparte al año">
        <MetricValue metric={div}>{div.value === null ? SIN_DATO : formatPercent(div.value, 2)}</MetricValue>
      </Cell>
      <Cell label="BPA (12 meses)" hint="beneficio por acción">
        <MetricValue metric={eps}>{eps.value === null ? SIN_DATO : `${formatNumber(eps.value, 2)} ${currencySymbol(epsUnit)}`}</MetricValue>
      </Cell>
    </dl>
  );
}
