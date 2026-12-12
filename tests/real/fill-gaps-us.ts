/**
 * Rellena en la base REAL los huecos de una empresa de EE. UU. que el mapeo
 * actual de etiquetas ya sabe leer, con su companyfacts de la SEC descargado:
 *
 *   node fill-gaps-us.mjs <base.db> <TICKER> <companyfacts.json> [aplicar]
 *
 * Solo AÑADE cifras en los conceptos registrados como hueco (concept_gaps) de
 * los informes ya guardados; no borra ni cambia ninguna cifra. Sin «aplicar»,
 * solo las enseña. No llama a ninguna API.
 *
 * Se empaqueta con `npm run build:real` (vite.real.config.ts).
 */
import { readFileSync } from "node:fs";
import { openAppDb, securityByIsin } from "./app-files";
import { companyFactsSchema } from "@/data/sec-edgar/schemas";
import { normalizeCompanyFacts } from "@/domain/fundamentals/normalize";

const [dbPath, ticker, file, mode] = process.argv.slice(2);
if (!dbPath || !ticker || !file) throw new Error("Uso: node fill-gaps-us.mjs <base.db> <TICKER> <companyfacts.json> [aplicar]");

const db = openAppDb(dbPath);
const security = await securityByIsin(db, ticker);
const [row] = await db.select<{ cik: string | null }>("SELECT cik FROM securities WHERE id = ?", [security.id]);
const facts = companyFactsSchema.parse(JSON.parse(readFileSync(file, "utf8")));
if (Number(row?.cik) !== Number(facts.cik)) throw new Error(`El archivo es del CIK ${facts.cik}, no del de ${ticker} (${row?.cik}).`);

const filings = await db.select<{ id: number; accession_no: string; form_type: string; period_type: "annual" | "interim"; period_end: string; filed_at: string | null }>(
  "SELECT id, accession_no, form_type, period_type, period_end, filed_at FROM filings WHERE security_id = ? AND source = 'sec-edgar' ORDER BY period_end",
  [security.id],
);
const { facts: found } = normalizeCompanyFacts(
  facts,
  filings.map((f) => ({ accession: f.accession_no, form: f.form_type, periodType: f.period_type, reportDate: f.period_end, filingDate: f.filed_at ?? "", primaryDocument: "" })),
);
let added = 0;
if (mode === "aplicar") await db.execute("BEGIN IMMEDIATE");
try {
  for (const filing of filings) {
    const gaps = await db.select<{ concept: string }>("SELECT concept FROM concept_gaps WHERE filing_id = ?", [filing.id]);
    for (const { concept } of gaps) {
      const rows = found.filter((f) => f.accession === filing.accession_no && f.concept === concept);
      for (const f of rows) {
        console.log([filing.id, filing.form_type, filing.period_end, concept, f.value, f.unit, f.periodStart ?? "-", f.periodEnd, f.sourceTag].join(" | "));
        if (mode !== "aplicar") continue;
        await db.execute(
          `INSERT INTO financial_facts (security_id, filing_id, concept, source_tag, value, unit, period_start, period_end, fetched_at, origin, page)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'xbrl', NULL)`,
          [security.id, filing.id, concept, f.sourceTag, f.value, f.unit, f.periodStart, f.periodEnd, new Date().toISOString()],
        );
        added++;
      }
      if (rows.length > 0 && mode === "aplicar") await db.execute("DELETE FROM concept_gaps WHERE filing_id = ? AND concept = ?", [filing.id, concept]);
    }
  }
  if (mode === "aplicar") await db.execute("COMMIT");
} catch (e) {
  if (mode === "aplicar") await db.execute("ROLLBACK");
  throw e;
}
console.log(JSON.stringify({ valor: security.name, cifrasAñadidas: added }));
db.close();
