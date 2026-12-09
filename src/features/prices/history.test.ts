// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { getDailyBars, getPriceBars, getPriceHistoryMeta, getSplits } from "@/db/repo";
import { importUsTicker } from "@/features/watchlist/import-us";
import { fakePrices } from "../../../tests/helpers/fake-prices";
import { fakeSec } from "../../../tests/helpers/fake-sec";
import { memoryDb } from "../../../tests/helpers/sqlite-db";
import { syncPriceHistory } from "./history";

const today = new Date("2026-10-24T08:00:00Z");

async function setup() {
  const db = memoryDb();
  const r = await importUsTicker(fakeSec(), db, "FICT");
  return { db, target: { id: r.securityId, ticker: "FICT", currency: "USD" } };
}

describe("histórico de precios (datos ficticios)", () => {
  it("pide 11 años, guarda velas mensuales y semanales y los splits", async () => {
    const { db, target } = await setup();
    const calls: string[] = [];
    const res = await syncPriceHistory(db, fakePrices({ calls, splits: [{ date: "2020-08-31", numerator: 4, denominator: 1 }] }), target, { today });
    expect(calls).toEqual(["history:FICT:2015-01-01"]);
    expect(res).toMatchObject({ status: "updated", firstDate: "2015-01-01", splitsChecked: true, note: null });
    const monthly = await getPriceBars(db, target.id, "1mo");
    expect(monthly[0]!.date).toBe("2015-01-01");
    expect(monthly.at(-1)!.date).toBe("2026-10-01");
    expect(monthly).toHaveLength(11 * 12 + 10);
    expect((await getPriceBars(db, target.id, "1w")).length).toBeGreaterThan(560);
    expect(await getSplits(db, target.id)).toEqual([{ date: "2020-08-31", numerator: 4, denominator: 1 }]);
  });

  it("guarda los 2 últimos años del diario que ya llega (sin pedir nada más); sin diario, nada", async () => {
    const { db, target } = await setup();
    const calls: string[] = [];
    await syncPriceHistory(db, fakePrices({ calls }), target, { today });
    expect(calls).toHaveLength(1);
    const daily = await getDailyBars(db, target.id);
    expect(daily[0]!.date >= "2024-10-24").toBe(true);
    expect(daily[0]!.date <= "2024-10-28").toBe(true);
    expect(daily.at(-1)!.date).toBe("2026-10-23");
    // Proveedor que solo da semanas (Alpha Vantage, Yahoo): no hay diario que guardar
    const weeklyOnly = { ...fakePrices(), history: async (s: string, from: string) => {
      const h = await fakePrices().history(s, from);
      return { ...h, weekly: h.bars };
    } };
    const other = await setup();
    await syncPriceHistory(other.db, weeklyOnly, other.target, { today });
    expect(await getDailyBars(other.db, other.target.id)).toEqual([]);
  });

  it("no vuelve a pedirlo hasta que pasan 30 días", async () => {
    const { db, target } = await setup();
    const calls: string[] = [];
    // La fecha de descarga se guarda con el reloj real: se fija en «hoy» del test
    vi.useFakeTimers({ toFake: ["Date"], now: today });
    try {
      await syncPriceHistory(db, fakePrices({ calls }), target, { today });
    } finally {
      vi.useRealTimers();
    }
    expect(await syncPriceHistory(db, fakePrices({ calls }), target, { today: new Date("2026-11-10T00:00:00Z") })).toEqual({ status: "skipped" });
    // Tampoco si lo ofrece otro proveedor (Tiingo ↔ Yahoo de respaldo)
    expect(await syncPriceHistory(db, { ...fakePrices({ calls }), id: "otro" }, target, { today: new Date("2026-11-10T00:00:00Z") })).toEqual({ status: "skipped" });
    expect((await syncPriceHistory(db, fakePrices({ calls }), target, { today: new Date("2026-12-01T00:00:00Z") })).status).toBe("updated");
    expect(calls.filter((c) => c.startsWith("history"))).toHaveLength(2);
  });

  it("si el proveedor no da splits, sigue y lo anota", async () => {
    const { db, target } = await setup();
    const res = await syncPriceHistory(db, fakePrices({ splits: "error" }), target, { today });
    expect(res).toMatchObject({ status: "updated", splitsChecked: false });
    expect((await getPriceHistoryMeta(db, target.id))!.note).toMatch(/Restricted Endpoint/);
  });
});
