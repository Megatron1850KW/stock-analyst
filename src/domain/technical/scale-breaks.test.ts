import { describe, expect, it } from "vitest";
import { priceCagr } from "@/domain/portfolio/scenarios";
import { describeScaleBreaks, detectScaleBreaks, repairScaleBreaks } from "./scale-breaks";

// Velas con los cierres REALES de CSW (Amundi MSCI Switzerland, LU1681044720) que
// guardó la app desde Yahoo: hasta febrero de 2018 en la escala anterior al split 40:1
const bar = (date: string, close: number, open = close) => ({ date, open, high: close, low: close, close, volume: 100 });
const CSW = [
  bar("2016-12-01", 241.93),
  bar("2017-12-01", 259.52),
  bar("2018-01-01", 260.78),
  bar("2018-02-01", 249.39),
  { date: "2018-03-01", open: 245.59, high: 6.08, low: 5.91, close: 6.065, volume: 100 },
  bar("2018-04-01", 6.139),
  bar("2022-09-01", 9.355),
  bar("2026-11-01", 15.018),
];
// Yahoo da el split con fecha equivocada (27-09-2022)
const YAHOO_SPLIT = [{ date: "2022-09-27", numerator: 40, denominator: 1 }];

describe("saltos de escala en el histórico de un fondo", () => {
  it("detecta el salto de CSW y usa el 40:1 del proveedor aunque esté mal fechado", () => {
    expect(detectScaleBreaks(CSW, YAHOO_SPLIT)).toEqual([{ date: "2018-03-01", factor: 40 }]);
  });

  it("sin split del proveedor, redondea a un entero cercano o usa el cociente observado", () => {
    expect(detectScaleBreaks([bar("2020-01-01", 100), bar("2020-02-01", 10.1)])).toEqual([{ date: "2020-02-01", factor: 10 }]);
    expect(detectScaleBreaks([bar("2020-01-01", 10), bar("2020-02-01", 100.5)])).toEqual([{ date: "2020-02-01", factor: 0.1 }]);
    const [b] = detectScaleBreaks([bar("2020-01-01", 100), bar("2020-02-01", 30)]);
    expect(b!.factor).toBeCloseTo(100 / 30);
  });

  it("reescala lo anterior y la apertura antigua de la vela del salto", () => {
    const { bars } = repairScaleBreaks(CSW, YAHOO_SPLIT);
    expect(bars[0]!.close).toBeCloseTo(241.93 / 40);
    expect(bars[3]!.close).toBeCloseTo(249.39 / 40);
    expect(bars[3]!.volume).toBe(4000);
    expect(bars[4]).toMatchObject({ close: 6.065, high: 6.08, low: 5.91 });
    expect(bars[4]!.open).toBeCloseTo(245.59 / 40);
    expect(bars.slice(5).map((b) => b.close)).toEqual([6.139, 9.355, 15.018]);
  });

  it("el crecimiento anual de CSW pasa de −24 % a positivo", () => {
    expect(priceCagr(CSW)!).toBeLessThan(-0.2);
    const g = priceCagr(repairScaleBreaks(CSW, YAHOO_SPLIT).bars)!;
    expect(g).toBeGreaterThan(0.08);
    expect(g).toBeLessThan(0.11);
  });

  it("movimientos normales de un fondo no se tocan", () => {
    const normal = [bar("2025-02-01", 6.758), bar("2025-03-01", 5.136), bar("2025-04-01", 5.801)];
    const r = repairScaleBreaks(normal);
    expect(r.breaks).toEqual([]);
    expect(r.bars).toBe(normal);
    expect(describeScaleBreaks([])).toBeNull();
  });

  it("explica la corrección en llano", () => {
    expect(describeScaleBreaks([{ date: "2018-03-01", factor: 40 }])).toMatch(/2018-03, precios anteriores ÷40/);
  });
});

describe("velas antiguas sin máximo ni mínimo", () => {
  it("abarcan al menos la apertura y el cierre", async () => {
    const { aggregateBars } = await import("./candles");
    const [b] = aggregateBars([{ date: "2018-02-01", open: 6.493, high: null, low: null, close: 6.235, volume: null }], "1mo");
    expect(b).toMatchObject({ open: 6.493, high: 6.493, low: 6.235, close: 6.235 });
  });
});
