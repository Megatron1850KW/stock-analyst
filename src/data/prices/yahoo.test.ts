import { describe, expect, it } from "vitest";
import { monthlyWithoutGaps, parseYahooChart, yahooBars, yahooQuote, yahooSplits, yahooSymbol } from "./yahoo";

// Respuesta FICTICIA con la forma de /v8/finance/chart de Yahoo Finance
const day = (iso: string) => Date.parse(`${iso}T07:00:00Z`) / 1000;
const RAW = JSON.stringify({
  chart: {
    result: [
      {
        meta: { symbol: "FICT.MC", currency: "EUR", regularMarketPrice: 41.5, regularMarketTime: day("2026-10-24") + 9 * 3600, exchangeTimezoneName: "Europe/Madrid" },
        timestamp: [day("2026-09-01"), day("2026-10-01"), day("2026-10-24")],
        events: { splits: { [day("2026-09-15")]: { date: day("2026-09-15"), numerator: 2, denominator: 1 } } },
        indicators: { quote: [{ open: [38, 39, 41], high: [40, 42, 42], low: [37, null, 40], close: [39, null, 41.2], volume: [1000, 2000, 3000] }] },
      },
    ],
    error: null,
  },
});

describe("Yahoo Finance (datos FICTICIOS)", () => {
  it("símbolo con el sufijo de la bolsa", () => {
    expect(yahooSymbol({ ticker: "itx", name: "x", exchange: "SM", currency: "EUR" })).toBe("ITX.MC");
    expect(yahooSymbol({ ticker: "SXRS", name: "x", exchange: "GR", currency: "EUR" })).toBe("SXRS.DE");
    expect(yahooSymbol({ ticker: "UCG", name: "x", exchange: "IM", currency: "EUR" })).toBe("UCG.MI");
    expect(yahooSymbol({ ticker: "X", name: "x", exchange: "ZZ", currency: "EUR" })).toBeNull();
    // EE. UU.: el propio ticker, con guion en las clases de acciones
    expect(yahooSymbol({ ticker: "GRAB", name: "x", exchange: "Nasdaq", currency: "USD", market: "US" })).toBe("GRAB");
    expect(yahooSymbol({ ticker: "BRK.B", name: "x", exchange: "NYSE", currency: "USD", market: "US" })).toBe("BRK-B");
  });

  it("velas, splits y cotización; descarta las velas sin cierre", () => {
    const c = parseYahooChart(RAW, "FICT.MC");
    expect(yahooBars(c).map((b) => [b.date, b.close])).toEqual([["2026-09-01", 39], ["2026-10-24", 41.2]]);
    expect(yahooSplits(c)).toEqual([{ date: "2026-09-15", numerator: 2, denominator: 1 }]);
    expect(yahooQuote(c)).toMatchObject({ price: 41.5, date: "2026-10-24", open: 41, volume: 3000 });
    // El cierre anterior viene en la misma respuesta
    expect(yahooQuote(c).previousClose).toMatchObject({ price: 39, date: "2026-09-01" });
  });

  it("explica en llano un símbolo que no existe", () => {
    const raw = JSON.stringify({ chart: { result: null, error: { code: "Not Found", description: "No data found, symbol may be delisted" } } });
    expect(() => parseYahooChart(raw, "NADA.MC")).toThrow(/no tiene NADA\.MC/);
    expect(() => parseYahooChart("<html>", "X")).toThrow(/no es JSON/);
  });
});

describe("serie mensual de Yahoo con huecos", () => {
  // Velas FICTICIAS
  const bar = (date: string, close: number) => ({ date, open: close, high: close, low: close, close, volume: null });

  it("si viene un punto cada tres meses, rehace los meses con las semanales", () => {
    const monthly = [bar("2016-01-01", 1), bar("2016-04-01", 2), bar("2016-07-01", 3), bar("2016-10-01", 4)];
    const weekly = [bar("2016-06-27", 10), bar("2016-07-04", 11), bar("2016-07-25", 12), bar("2016-08-01", 13), bar("2016-09-26", 14), bar("2016-10-03", 15)];
    expect(monthlyWithoutGaps(monthly, weekly).map((b) => [b.date, b.close])).toEqual([
      ["2016-01-01", 1],
      ["2016-04-01", 2],
      // La semana del lunes 27-06 termina el viernes 1-07: cuenta en julio
      ["2016-07-01", 12],
      ["2016-08-01", 13],
      ["2016-09-01", 14],
      ["2016-10-01", 15],
    ]);
  });

  it("una semana que empieza en un mes y termina en el siguiente cuenta en el segundo", () => {
    // Como VUSA en 2025: la semana del lunes 31-03 cerró el 4-04, tras la caída por los aranceles
    const monthly = [bar("2024-12-01", 1), bar("2025-03-01", 2)];
    const weekly = [bar("2025-02-24", 107.4), bar("2025-03-24", 97.78), bar("2025-03-31", 89.29), bar("2025-04-28", 94.81)];
    expect(monthlyWithoutGaps(monthly, weekly).map((b) => [b.date, b.close])).toEqual([
      ["2024-12-01", 1],
      ["2025-02-01", 107.4],
      ["2025-03-01", 97.78],
      ["2025-04-01", 89.29],
      ["2025-05-01", 94.81],
    ]);
  });

  it("aunque no tenga huecos, en los meses con semanales manda la semanal", () => {
    const monthly = [bar("2016-01-01", 1), bar("2016-02-01", 2)];
    expect(monthlyWithoutGaps(monthly, [bar("2016-02-01", 9)]).map((b) => [b.date, b.close])).toEqual([
      ["2016-01-01", 1],
      ["2016-02-01", 9],
    ]);
    expect(monthlyWithoutGaps(monthly, [])).toBe(monthly);
  });
});
