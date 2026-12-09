import { describe, expect, it } from "vitest";
import { describeEvent, eventsFromColumns } from "./sec-events";

// Listado FICTICIO con la forma de submissions.filings.recent
const cols = {
  accessionNumber: ["a1", "a2", "a3", "a4", "a5"],
  filingDate: ["2026-11-20", "2026-10-30", "2026-10-29", "2026-08-01", "2023-01-10"],
  reportDate: ["", "2026-09-30", "", "", ""],
  form: ["8-K", "10-Q", "8-K", "6-K", "8-K"],
  primaryDocument: ["x.htm", "q.htm", "y.htm", "z.htm", "old.htm"],
  items: ["5.02", "", "2.02,9.01", "", "8.01"],
};

describe("hechos relevantes de la SEC (FICTICIOS)", () => {
  it("solo 8-K y 6-K de los 2 últimos años, del más reciente al más antiguo", () => {
    const ev = eventsFromColumns(cols, new Date("2026-12-09T00:00:00Z"));
    expect(ev.map((e) => [e.accession, e.form, e.items])).toEqual([
      ["a1", "8-K", ["5.02"]],
      ["a3", "8-K", ["2.02", "9.01"]],
      ["a4", "6-K", []],
    ]);
  });

  it("traduce los apartados y marca los delicados", () => {
    expect(describeEvent({ form: "8-K", items: ["2.02", "9.01"] })).toEqual({ title: "Publica resultados", extra: [], serious: false });
    expect(describeEvent({ form: "8-K", items: ["4.02"] })).toMatchObject({ title: "Cuentas anteriores que ya no son fiables", serious: true });
    expect(describeEvent({ form: "8-K", items: ["9.01"] }).title).toBe("Anexos (estados financieros, notas de prensa)");
    expect(describeEvent({ form: "6-K", items: [] }).title).toBe("Comunicación al mercado (6-K)");
  });
});
