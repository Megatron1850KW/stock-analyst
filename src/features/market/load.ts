import type { Db } from "@/db/client";
import { listCorporateEvents, nextEarnings } from "@/db/calendar-repo";
import { listPeers } from "@/db/peers-repo";
import { getDailyBars, getFilings, getLatestQuote, getPriceBars, getSplits } from "@/db/repo";
import { providerLabel } from "@/data/prices/provider";
import { expectedNextReport } from "@/domain/calendar/expected";
import { describeEvent } from "@/domain/events/sec-events";
import { regimeOf } from "@/features/calendar/check";
import type { PriceSources } from "@/domain/technical/price-chart";
import { formatDate } from "@/lib/format";

/**
 * Datos del bloque «Cotización» de la ficha: todo sale de lo ya guardado en
 * SQLite (cotizaciones de cada día, cierres diarios del histórico, velas
 * semanales y mensuales). No hace ninguna consulta a proveedores de precios.
 */

export interface PriceView {
  id: number;
  ticker: string;
  name: string;
  currency: string;
  inWatchlist: boolean;
  sources: PriceSources;
  /** Origen del último precio, en llano (p. ej. «Tiingo (precio durante la sesión, IEX)»). */
  latestSource: string | null;
  /** Cuándo se pidió el último precio. */
  fetchedAt: string | null;
}

export interface TimelineItem {
  date: string;
  kind: "upcoming" | "report" | "event";
  title: string;
  detail: string | null;
  serious: boolean;
  url: string | null;
}

export interface MarketView {
  self: PriceView | null;
  peers: (PriceView & { reason: string | null })[];
  /** Próximos resultados, informes publicados y hechos relevantes, del más reciente al más antiguo. */
  timeline: TimelineItem[];
  /** Si es de EE. UU. (hay hechos relevantes de la SEC) y cuándo se guardaron por última vez. */
  eventsSource: { us: boolean; fetchedAt: string | null };
}

const PERIOD_TEXT = (type: "annual" | "interim", end: string) => `${type === "annual" ? "Ejercicio" : "Periodo"} cerrado el ${formatDate(end)}`;

/** Línea de tiempo de la ficha: todo de SQLite (calendario estimado, informes y 8-K/6-K guardados). */
export async function loadTimeline(db: Db, securityId: number, today = new Date()): Promise<{ items: TimelineItem[]; fetchedAt: string | null }> {
  const iso = today.toISOString().slice(0, 10);
  const [next, filings, events, fetched] = await Promise.all([
    nextEarnings(db, securityId, iso),
    getFilings(db, securityId),
    listCorporateEvents(db, securityId),
    db.select<{ at: string | null }>("SELECT MAX(fetched_at) AS at FROM corporate_events WHERE security_id = ?", [securityId]),
  ]);
  const items: TimelineItem[] = [];
  if (!next) {
    // Sin fecha guardada (el calendario aún no se ha abierto): se estima aquí, igual que en el calendario
    const [sec] = await db.select<{ market: string | null; filer_type: "domestic" | "foreign" | null; kind: string }>("SELECT market, filer_type, kind FROM securities WHERE id = ?", [securityId]);
    const e =
      sec && sec.kind === "stock"
        ? expectedNextReport(
            filings.map((f) => ({ periodType: f.period_type, periodEnd: f.period_end, filedAt: f.filed_at?.slice(0, 10) ?? null })),
            regimeOf(sec),
            iso,
          )
        : null;
    if (e) items.push({ date: e.expectedDate, kind: "upcoming", title: `Próximos resultados: ${e.label}`, detail: "Fecha estimada por su calendario habitual de publicación.", serious: false, url: null });
  }
  if (next) {
    let label = "Próximos resultados";
    try {
      label = (JSON.parse(next.fiscal_period ?? "") as { label?: string }).label ?? label;
    } catch {
      if (next.fiscal_period) label = next.fiscal_period;
    }
    items.push({
      date: next.expected_date,
      kind: "upcoming",
      title: `Próximos resultados: ${label}`,
      detail: next.source === "inferred" ? "Fecha estimada por su calendario habitual de publicación." : next.confirmed ? "Fecha confirmada." : null,
      serious: false,
      url: null,
    });
  }
  for (const f of filings) {
    if (f.role === "history" || !f.filed_at) continue;
    items.push({
      date: f.filed_at.slice(0, 10),
      kind: "report",
      title: `Publica su ${f.form_type === "ESEF" ? "informe anual" : f.form_type}`,
      detail: PERIOD_TEXT(f.period_type, f.period_end),
      serious: false,
      url: f.url,
    });
  }
  for (const e of events) {
    const d = describeEvent({ form: e.form as "8-K" | "6-K", items: e.items ? e.items.split(",") : [] });
    items.push({ date: e.filed_at, kind: "event", title: d.title, detail: [`Hecho relevante (${e.form})`, ...d.extra].join(" · "), serious: d.serious, url: e.url });
  }
  items.sort((a, b) => b.date.localeCompare(a.date));
  return { items, fetchedAt: fetched[0]?.at ?? null };
}

export async function loadPriceSources(db: Db, securityId: number): Promise<PriceSources> {
  const [daily, quotes, weekly, monthly, splits] = await Promise.all([
    getDailyBars(db, securityId),
    getPriceBars(db, securityId, "1d"),
    getPriceBars(db, securityId, "1w"),
    getPriceBars(db, securityId, "1mo"),
    getSplits(db, securityId),
  ]);
  return { daily, quotes, weekly, monthly, splits };
}

async function loadPriceView(db: Db, securityId: number): Promise<PriceView | null> {
  const [row] = await db.select<{ ticker: string | null; isin: string | null; name: string; currency: string; in_watchlist: number }>(
    "SELECT ticker, isin, name, currency, in_watchlist FROM securities WHERE id = ?",
    [securityId],
  );
  if (!row) return null;
  const [sources, quote] = await Promise.all([loadPriceSources(db, securityId), getLatestQuote(db, securityId)]);
  return {
    id: securityId,
    ticker: row.ticker ?? row.isin ?? "",
    name: row.name,
    currency: row.currency,
    inWatchlist: row.in_watchlist === 1,
    sources,
    latestSource: quote ? providerLabel(quote.source) : null,
    fetchedAt: quote?.fetched_at ?? null,
  };
}

export async function loadMarketView(db: Db, securityId: number): Promise<MarketView> {
  const [self, peers, timeline, market] = await Promise.all([
    loadPriceView(db, securityId),
    listPeers(db, securityId),
    loadTimeline(db, securityId),
    db.select<{ market: string | null }>("SELECT market FROM securities WHERE id = ?", [securityId]),
  ]);
  const peerViews = await Promise.all(
    peers.map(async (p) => {
      const v = await loadPriceView(db, p.peer_id);
      return v ? { ...v, reason: p.reason } : null;
    }),
  );
  return {
    self,
    peers: peerViews.filter((v): v is NonNullable<typeof v> => v !== null),
    timeline: timeline.items,
    eventsSource: { us: market[0]?.market !== "EU", fetchedAt: timeline.fetchedAt },
  };
}
