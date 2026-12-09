import { describe, expect, it } from "vitest";
import { dayChange, mergedCloses, seriesForPeriod, splitFactorAfter, type PriceSources } from "./price-chart";

// Datos FICTICIOS
const bar = (date: string, close: number, volume: number | null = 100) => ({ date, close, volume });

function weekdays(from: string, to: string, start: number, step: number) {
  const out = [];
  const d = new Date(`${from}T00:00:00Z`);
  let v = start;
  while (d.toISOString().slice(0, 10) <= to) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) {
      out.push(bar(d.toISOString().slice(0, 10), Math.round(v * 100) / 100));
      v += step;
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const empty: PriceSources = { daily: [], quotes: [], weekly: [], monthly: [], splits: [] };

describe("gráfico de la ficha (datos FICTICIOS)", () => {
  it("ajusta por splits las cotizaciones anteriores al split", () => {
    expect(splitFactorAfter("2026-01-01", [{ date: "2026-06-01", numerator: 4, denominator: 1 }])).toBe(4);
    expect(splitFactorAfter("2026-07-01", [{ date: "2026-06-01", numerator: 4, denominator: 1 }])).toBe(1);
    const merged = mergedCloses({ ...empty, quotes: [bar("2026-05-29", 400, 10), bar("2026-06-02", 101, 40)], splits: [{ date: "2026-06-01", numerator: 4, denominator: 1 }] });
    expect(merged.map((p) => [p.date, p.close, p.volume])).toEqual([["2026-05-29", 100, 40], ["2026-06-02", 101, 40]]);
  });

  it("el diario manda sobre la cotización de ese día, salvo el último precio", () => {
    const merged = mergedCloses({
      ...empty,
      daily: [bar("2026-12-07", 10), bar("2026-12-08", 11)],
      quotes: [bar("2026-12-07", 9.9), bar("2026-12-08", 11.5)],
    });
    expect(merged.map((p) => [p.date, p.close, p.kind])).toEqual([["2026-12-07", 10, "daily"], ["2026-12-08", 11.5, "quote"]]);
  });

  it("rellena con el cierre semanal las semanas sin diario, fechado el viernes", () => {
    const merged = mergedCloses({
      ...empty,
      weekly: [bar("2026-11-23", 8), bar("2026-11-30", 9), bar("2026-12-07", 10)],
      quotes: [bar("2026-12-09", 10.4)],
    });
    expect(merged.map((p) => [p.date, p.kind])).toEqual([["2026-11-27", "weekly"], ["2026-12-04", "weekly"], ["2026-12-09", "quote"]]);
  });

  it("1 mes con diario: variación desde el primer cierre del periodo", () => {
    const daily = weekdays("2026-10-01", "2026-12-08", 100, 1);
    const s = seriesForPeriod({ ...empty, daily, quotes: [bar("2026-12-09", 200)] }, "1m");
    expect(s.points[0]!.date).toBe("2026-11-09");
    expect(s.points.at(-1)).toMatchObject({ date: "2026-12-09", close: 200, kind: "quote" });
    expect(s.change).toBeCloseTo(200 / s.points[0]!.close - 1);
    expect(s.usesWeekly).toBe(false);
    expect(s.hasGaps).toBe(false);
  });

  it("YTD frente al último cierre del año anterior", () => {
    const daily = weekdays("2025-12-01", "2026-03-31", 50, 0.5);
    const s = seriesForPeriod({ ...empty, daily }, "ytd");
    expect(s.base!.date).toBe("2025-12-31");
    expect(s.points[0]!.date).toBe("2025-12-31");
    expect(s.change).toBeCloseTo(s.points.at(-1)!.close / s.base!.close - 1);
  });

  it("sin diario (Europa): semanas + precios de cada día, y lo dice", () => {
    const weekly = [bar("2026-10-05", 20), bar("2026-10-12", 21), bar("2026-10-19", 22), bar("2026-10-26", 23), bar("2026-11-02", 24), bar("2026-11-09", 25), bar("2026-11-16", 26), bar("2026-11-23", 27), bar("2026-11-30", 28), bar("2026-12-07", 29)];
    const s = seriesForPeriod({ ...empty, weekly, quotes: [bar("2026-12-08", 29.5), bar("2026-12-09", 30)] }, "1m");
    expect(s.usesWeekly).toBe(true);
    expect(s.points.at(-1)!.close).toBe(30);
    const five = seriesForPeriod({ ...empty, weekly, quotes: [bar("2026-12-08", 29.5), bar("2026-12-09", 30)] }, "5d");
    // Arranca en el cierre del viernes anterior (vela semanal)
    expect(five.points.map((p) => p.date)).toEqual(["2026-12-04", "2026-12-08", "2026-12-09"]);
  });

  it("5 años con semanales y Máx. con mensuales, acabando en el precio de hoy", () => {
    const weekly = Array.from({ length: 400 }, (_, k) => bar(new Date(Date.UTC(2019, 0, 7) + k * 7 * 86_400_000).toISOString().slice(0, 10), 10 + k));
    const monthly = Array.from({ length: 100 }, (_, k) => bar(new Date(Date.UTC(2018, k, 1)).toISOString().slice(0, 10), 5 + k));
    const quotes = [bar("2026-12-09", 999)];
    const five = seriesForPeriod({ ...empty, weekly, monthly, quotes }, "5y");
    expect(five.points[0]!.date >= "2021-12-09").toBe(true);
    expect(five.points.at(-1)!.close).toBe(999);
    const max = seriesForPeriod({ ...empty, weekly, monthly, quotes }, "max");
    expect(max.points[0]!.date).toBe("2018-01-01");
    expect(max.points.at(-1)!.close).toBe(999);
  });

  it("variación de hoy frente al cierre anterior (nunca frente a un semanal)", () => {
    expect(dayChange({ ...empty, daily: [bar("2026-12-08", 665.15)], quotes: [bar("2026-12-09", 733.25)] })).toMatchObject({
      price: 733.25,
      previous: { close: 665.15, date: "2026-12-08" },
    });
    const onlyWeekly = dayChange({ ...empty, weekly: [bar("2026-11-30", 9)], quotes: [bar("2026-12-09", 10)] });
    expect(onlyWeekly).toMatchObject({ price: 10, previous: null, changePct: null });
    expect(dayChange(empty)).toBeNull();
  });
});
