import type { FilingColumns } from "@/data/sec-edgar/schemas";

/**
 * Hechos relevantes de la SEC (8-K y, en emisores extranjeros, 6-K) sacados
 * del listado de presentaciones que la app ya descarga para buscar informes.
 * No hace falta ninguna consulta más. Los apartados del 8-K se traducen a
 * lenguaje llano.
 */

export interface SecEvent {
  accession: string;
  form: "8-K" | "6-K";
  filedAt: string;
  items: string[];
  primaryDocument: string;
}

/** Cuántos hechos relevantes se guardan por empresa (los más recientes). */
export const MAX_EVENTS = 40;
/** Y de qué antigüedad como mucho. */
export const EVENT_YEARS = 2;

export function eventsFromColumns(cols: FilingColumns, today: Date): SecEvent[] {
  const since = `${today.getUTCFullYear() - EVENT_YEARS}-${today.toISOString().slice(5, 10)}`;
  const out: SecEvent[] = [];
  for (let k = 0; k < cols.accessionNumber.length; k++) {
    const form = cols.form[k];
    if (form !== "8-K" && form !== "6-K") continue;
    const filedAt = cols.filingDate[k] ?? "";
    if (!filedAt || filedAt < since) continue;
    const items = (cols.items?.[k] ?? "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    out.push({ accession: cols.accessionNumber[k]!, form, filedAt, items, primaryDocument: cols.primaryDocument[k] ?? "" });
  }
  return out.sort((a, b) => b.filedAt.localeCompare(a.filedAt)).slice(0, MAX_EVENTS);
}

/** Apartados del formulario 8-K (https://www.sec.gov/files/form8-k.pdf), en llano. */
export const ITEM_LABELS: Record<string, string> = {
  "1.01": "Firma un acuerdo importante",
  "1.02": "Termina un acuerdo importante",
  "1.03": "Concurso de acreedores o quiebra",
  "1.04": "Incidencias de seguridad en minas",
  "1.05": "Incidente de ciberseguridad importante",
  "2.01": "Compra o venta de activos importante",
  "2.02": "Publica resultados",
  "2.03": "Nueva deuda u obligación financiera",
  "2.04": "Se adelanta el pago de una deuda",
  "2.05": "Costes de reestructuración o cierre",
  "2.06": "Deterioro (pérdida de valor) de activos",
  "3.01": "Aviso de exclusión de cotización",
  "3.02": "Emite acciones fuera de bolsa",
  "3.03": "Cambian los derechos de los accionistas",
  "4.01": "Cambio de auditor",
  "4.02": "Cuentas anteriores que ya no son fiables",
  "5.01": "Cambio de control de la empresa",
  "5.02": "Cambios en directivos o consejeros",
  "5.03": "Cambio de estatutos o de ejercicio fiscal",
  "5.05": "Cambio del código ético",
  "5.07": "Votaciones de la junta de accionistas",
  "5.08": "Nominaciones de consejeros por accionistas",
  "7.01": "Información al mercado (presentación, nota)",
  "8.01": "Otros hechos relevantes",
  "9.01": "Anexos (estados financieros, notas de prensa)",
};

/** Apartados que conviene mirar con atención (nunca se ocultan). */
export const SERIOUS_ITEMS = new Set(["1.03", "1.05", "2.06", "3.01", "4.01", "4.02", "5.01"]);

export interface EventDescription {
  title: string;
  /** Otros apartados del mismo hecho. */
  extra: string[];
  serious: boolean;
}

export function describeEvent(e: Pick<SecEvent, "form" | "items">): EventDescription {
  if (e.form === "6-K") return { title: "Comunicación al mercado (6-K)", extra: [], serious: false };
  // Los anexos (9.01) acompañan a otro apartado: solo se nombran si van solos
  const main = e.items.filter((i) => i !== "9.01");
  const labels = (main.length ? main : e.items).map((i) => ITEM_LABELS[i] ?? `Apartado ${i}`);
  return {
    title: labels[0] ?? "Hecho relevante (8-K)",
    extra: labels.slice(1),
    serious: e.items.some((i) => SERIOUS_ITEMS.has(i)),
  };
}
