import { describe, expect, it } from "vitest";
import type { CurrentMultiples } from "@/domain/valuation/multiples";
import { dividendYieldMetric, epsMetric } from "./key-stats";

// Cifras FICTICIAS
const m = {
  price: { value: 50, date: "2026-12-09", currency: "USD", source: "test", fetchedAt: null },
  marketCap: { label: "Capitalización", kind: "money", value: 5000, formula: "", inputs: [{ label: "Precio", value: 50, unit: "USD", sources: [] }, { label: "Acciones", value: 100, unit: "shares", sources: [] }] },
} as unknown as CurrentMultiples;
const ni = { label: "Beneficio neto", value: 400, unit: "USD", sources: [] };

describe("datos clave (FICTICIOS)", () => {
  it("BPA = beneficio ÷ acciones", () => {
    expect(epsMetric(ni, m).value).toBe(4);
    expect(epsMetric(null, m).value).toBeNull();
    expect(epsMetric(ni, null).value).toBeNull();
  });
  it("rentabilidad por dividendo con el importe en positivo, y sin dividendos lo dice", () => {
    expect(dividendYieldMetric({ label: "Dividendos", value: -100, unit: "USD", sources: [] }, m).value).toBeCloseTo(0.02);
    const none = dividendYieldMetric(null, m);
    expect(none.value).toBeNull();
    expect(none.note).toMatch(/no muestran dividendos/);
  });
});
