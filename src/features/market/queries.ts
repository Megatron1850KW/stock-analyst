import { useQuery } from "@tanstack/react-query";
import { appDb } from "@/platform/database";
import { loadMarketView } from "./load";

/** Se invalida con «Actualizar precios» (clave bajo «watchlist»). */
export const marketViewKey = (securityId: number) => ["watchlist", "market", securityId] as const;

export function useMarketView(securityId: number) {
  return useQuery({ queryKey: marketViewKey(securityId), queryFn: async () => loadMarketView(await appDb(), securityId) });
}
