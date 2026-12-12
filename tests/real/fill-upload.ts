/**
 * Rellena las cifras de un PDF que ya está subido en la app (informe «sin
 * procesar»), desde el Mac y con la app CERRADA. Hace lo mismo que «Leer con
 * Claude.ai» + «Guardar» en la bandeja, sin llamar a ninguna API y sin volver
 * a registrar el archivo:
 *
 *   node fill-upload.mjs <base.db> <ISIN> list                     → informes subidos y cuántas cifras tiene cada uno
 *   node fill-upload.mjs <base.db> <ISIN> <filingId> prompt        → instrucciones y esquema para leer el PDF
 *   node fill-upload.mjs <base.db> <ISIN> <filingId> respuesta.json → valida y guarda las cifras como «extraída de PDF»
 *
 * Se empaqueta con `npm run build:real` (vite.real.config.ts).
 */
import { readFileSync } from "node:fs";
import { openAppDb, securityByIsin } from "./app-files";
import { buildManualPdfPrompt, saveManualPdf } from "@/features/document-requests/manual-pdf";

const [dbPath, isin, filingArg, what] = process.argv.slice(2);
if (!dbPath || !isin || !filingArg) {
  throw new Error("Uso: node fill-upload.mjs <base.db> <ISIN> <list | filingId prompt | filingId respuesta.json>");
}

const db = openAppDb(dbPath);
const security = await securityByIsin(db, isin);

if (filingArg === "list") {
  const rows = await db.select<Record<string, unknown>>(
    `SELECT f.id, f.form_type, f.period_end, f.filed_at, f.role, f.local_path,
            (SELECT COUNT(*) FROM financial_facts x WHERE x.filing_id = f.id) AS cifras
       FROM filings f WHERE f.security_id = ? ORDER BY f.period_end`,
    [security.id],
  );
  console.log(JSON.stringify({ valor: security.name, id: security.id, informes: rows }, null, 2));
} else {
  const filingId = Number(filingArg);
  if (!Number.isInteger(filingId) || !what) throw new Error("Falta <filingId> y <prompt|respuesta.json>.");
  if (what === "prompt") {
    console.log(await buildManualPdfPrompt(db, security.id, filingId));
  } else {
    const saved = await saveManualPdf({ db, readPdf: async (p) => readFileSync(p) }, security.id, filingId, readFileSync(what, "utf8"));
    console.log(JSON.stringify({ valor: security.name, filingId, ...saved }));
  }
}
db.close();
