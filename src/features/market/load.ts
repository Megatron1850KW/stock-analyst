import type { Db } from "@/db/client";
import { listPeers } from "@/db/peers-repo";
import { getDailyBars, getLatestQuote, getPriceBars, getSplits } from "@/db/repo";
import { providerLabel } from "@/data/prices/provider";
import type { PriceSources } from "@/domain/technical/price-chart";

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

export interface MarketView {
  self: PriceView | null;
  peers: (PriceView & { reason: string | null })[];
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
  const [self, peers] = await Promise.all([loadPriceView(db, securityId), listPeers(db, securityId)]);
  const peerViews = await Promise.all(
    peers.map(async (p) => {
      const v = await loadPriceView(db, p.peer_id);
      return v ? { ...v, reason: p.reason } : null;
    }),
  );
  return { self, peers: peerViews.filter((v): v is NonNullable<typeof v> => v !== null) };
}
