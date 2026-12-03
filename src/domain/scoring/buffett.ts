import { BUFFETT_CONFIG } from "./config";
import type { Verdict } from "./valuation-score";

/**
 * Criterio Buffett «B» (complementa a las estrellas ⭐): determinista, con
 * cada criterio explicado. Marca todas las acciones que lo cumplen hoy, que
 * pueden ser una, varias o ninguna. Ver BUFFETT_CONFIG.
 */

export type BuffettCriterionId = "consistency" | "roe" | "roic" | "moat" | "debt" | "cash" | "dilution" | "price";

export interface BuffettCriterion {
  id: BuffettCriterionId;
  label: string;
  /** true = lo cumple; false = no; null = faltan datos (cuenta como no cumplido). */
  pass: boolean | null;
  text: string;
}

/** Un ejercicio publicado. Los campos opcionales que falten cuentan como «sin dato». */
export interface BuffettYear {
  netIncome: number | null;
  equity: number | null;
  /** Beneficio operativo (EBIT), para el ROIC. */
  operatingIncome?: number | null;
  /** Patrimonio + deuda financiera − caja e inversiones a corto: lo que hay invertido en el negocio. */
  investedCapital?: number | null;
  grossMargin?: number | null;
  operatingMargin?: number | null;
  freeCashFlow?: number | null;
}

export interface BuffettInput {
  id: number;
  ticker: string;
  name: string;
  /** Ejercicios del más antiguo al más reciente. */
  years: BuffettYear[];
  grossMargin: number | null;
  operatingMargin: number | null;
  netMargin?: number | null;
  /** Banco o aseguradora: la caja libre y la deuda no se miden como en una industrial. */
  financial?: boolean;
  netCash: boolean | null;
  debtYears: number | null;
  /** Caja libre ÷ beneficio neto de varios años (la de la nota de calidad). */
  cashConversion: number | null;
  /** Variación anual del nº de acciones. */
  dilution: number | null;
  freeCashFlow: number | null;
  verdict: Verdict | null;
  /** Precio frente a lo que suele valer (mediana de sus múltiplos de 5 y 10 años): −0,2 = un 20 % por debajo. */
  deviation?: number | null;
  /** Caja libre ÷ capitalización. */
  ownerYield: number | null;
  /** PER: en un banco, su beneficio sobre el precio sustituye a la caja libre. */
  pe?: number | null;
}

export interface BuffettRow {
  input: BuffettInput;
  criteria: BuffettCriterion[];
  passed: number;
  /** Cumple todos: lleva la «B». */
  buy: boolean;
}

export interface BuffettPick {
  /** Las que llevan «B», de más barata (mayor rentabilidad del dueño) a menos. */
  picks: BuffettRow[];
  /** Todas, las de «B» primero y después por criterios cumplidos. */
  ranking: BuffettRow[];
  note?: string;
}

type Cfg = typeof BUFFETT_CONFIG;
const pct = (x: number, d = 0) => `${(x * 100).toLocaleString("es-ES", { maximumFractionDigits: d, minimumFractionDigits: d })} %`;
const num = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });
const isNum = (v: number | null | undefined): v is number => typeof v === "number" && !Number.isNaN(v);

/** Los últimos `n` valores con dato de una serie anual. */
function lastValues(xs: (number | null | undefined)[], n: number): number[] {
  return xs.filter(isNum).slice(-n);
}

/** «entre 18 y 25 %» o «del 20 %» si solo hay un valor distinto. */
function rangeText(xs: number[]): string {
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  return Math.round(lo * 100) === Math.round(hi * 100) ? `del ${pct(lo)}` : `entre ${pct(lo)} y ${pct(hi)}`;
}

/** ROIC de un ejercicio: beneficio operativo tras impuestos ÷ capital invertido. */
export function yearRoic(y: BuffettYear, taxRate: number): number | null {
  if (!isNum(y.operatingIncome) || !isNum(y.investedCapital)) return null;
  const nopat = y.operatingIncome * (1 - taxRate);
  // Con más caja que patrimonio + deuda, el negocio funciona sin capital propio: si gana, el ROIC es «infinito»
  if (y.investedCapital <= 0) return nopat > 0 ? Infinity : null;
  return nopat / y.investedCapital;
}

export function buffettCriteria(x: BuffettInput, cfg: Cfg = BUFFETT_CONFIG): BuffettCriterion[] {
  const out: BuffettCriterion[] = [];
  const n = cfg.consistencyYears;

  const profits = lastValues(x.years.map((y) => y.netIncome), cfg.profitYears);
  out.push(
    profits.length < cfg.minYears
      ? { id: "consistency", label: "Beneficios constantes", pass: null, text: `Hacen falta al menos ${cfg.minYears} años de beneficios publicados.` }
      : profits.every((v) => v > 0)
        ? { id: "consistency", label: "Beneficios constantes", pass: true, text: `Ganó dinero los ${profits.length} últimos años.` }
        : { id: "consistency", label: "Beneficios constantes", pass: false, text: `Tuvo pérdidas en ${profits.filter((v) => v <= 0).length} de los ${profits.length} últimos años.` },
  );

  // ROE de cada año (no la media): «consistentemente» por encima del mínimo
  const roes = lastValues(
    x.years.map((y) => (isNum(y.netIncome) && isNum(y.equity) && y.equity > 0 ? y.netIncome / y.equity : null)),
    n,
  );
  out.push(
    roes.length < cfg.minYears
      ? { id: "roe", label: "ROE alto y constante", pass: null, text: `Hace falta el beneficio y el patrimonio de al menos ${cfg.minYears} años.` }
      : {
          id: "roe",
          label: "ROE alto y constante",
          pass: roes.every((r) => r >= cfg.minRoe),
          text: `Por cada 100 € de sus accionistas ganó ${rangeText(roes).replace(/ %/g, " €").replace("del ", "")} al año en los ${roes.length} últimos años (se piden ${num(cfg.minRoe * 100)} € todos los años).`,
        },
  );

  if (x.financial) {
    out.push({ id: "roic", label: "ROIC alto y constante", pass: true, text: "No aplica: en un banco la deuda es su materia prima; se mira su ROE." });
  } else {
    const roics = lastValues(x.years.map((y) => yearRoic(y, cfg.roicTaxRate)), n);
    const shown = roics.map((r) => (r === Infinity ? 9.99 : r));
    out.push(
      roics.length < cfg.minYears
        ? { id: "roic", label: "ROIC alto y constante", pass: null, text: `Hace falta el beneficio operativo, el patrimonio, la deuda y la caja de al menos ${cfg.minYears} años.` }
        : {
            id: "roic",
            label: "ROIC alto y constante",
            pass: roics.every((r) => r >= cfg.minRoic),
            text: roics.every((r) => r === Infinity)
              ? `Tiene más caja que patrimonio y deuda juntos y aun así gana dinero: rinde sin apenas capital (${roics.length} últimos años).`
              : `Del dinero invertido en el negocio (patrimonio + deuda − caja) sacó ${rangeText(shown.filter((r) => r < 9.99))} al año tras impuestos en los ${roics.length} últimos años (se pide un ${pct(cfg.minRoic)} todos los años).`,
          },
    );
  }

  // Foso: la app no puede leer una marca o un efecto red, pero sí su huella: márgenes altos todos los años
  const useGross = x.grossMargin !== null;
  const series = lastValues(x.years.map((y) => (useGross ? y.grossMargin : y.operatingMargin)), n);
  const min = useGross ? cfg.minGrossMargin : cfg.minOperatingMargin;
  const which = useGross ? "bruto" : "operativo";
  const current = useGross ? x.grossMargin : x.operatingMargin;
  if (current !== null) {
    const all = [...series, current];
    const ok = series.length >= cfg.minYears && all.every((m) => m >= min);
    out.push({
      id: "moat",
      label: "Ventaja duradera (foso)",
      pass: series.length < cfg.minYears ? null : ok,
      text:
        series.length < cfg.minYears
          ? `Margen ${which} actual del ${pct(current)}, pero hacen falta al menos ${cfg.minYears} años para ver si es duradero.`
          : `Margen ${which} ${rangeText(all)} en los ${series.length} últimos años y hoy (se pide un ${pct(min)} siempre): ${ok ? "la competencia no le obliga a bajar precios, señal de marca, costes de cambio, red o escala" : "compite sobre todo en precio o sus márgenes no aguantan"}.`,
    });
  } else if (x.financial && x.netMargin != null) {
    out.push({ id: "moat", label: "Ventaja duradera (foso)", pass: x.netMargin >= cfg.minOperatingMargin, text: `Es un banco: de cada 100 € que ingresa le quedan ${num(x.netMargin * 100)} € de beneficio neto (se piden ${num(cfg.minOperatingMargin * 100)} €).` });
  } else {
    out.push({ id: "moat", label: "Ventaja duradera (foso)", pass: null, text: "Faltan sus márgenes." });
  }

  if (x.financial) {
    out.push({ id: "debt", label: "Poca deuda", pass: true, text: "No aplica: en un banco los depósitos y los bonos son su materia prima." });
    out.push({ id: "cash", label: "Caja libre predecible", pass: true, text: "No aplica: la caja de un banco sube y baja con los depósitos." });
  } else {
    out.push(
      x.netCash
        ? { id: "debt", label: "Poca deuda", pass: true, text: "Tiene más caja que deuda." }
        : x.debtYears !== null
          ? { id: "debt", label: "Poca deuda", pass: x.debtYears <= cfg.maxDebtYears, text: `Pagaría su deuda en ${num(x.debtYears)} años con su caja libre (máximo ${cfg.maxDebtYears}).` }
          : { id: "debt", label: "Poca deuda", pass: null, text: "No se puede medir: falta la deuda o no genera caja libre." },
    );

    const fcfs = lastValues(x.years.map((y) => y.freeCashFlow), n);
    const negatives = fcfs.filter((v) => v <= 0).length;
    out.push(
      fcfs.length < cfg.minYears || x.cashConversion === null
        ? { id: "cash", label: "Caja libre predecible", pass: negatives > 0 ? false : null, text: negatives > 0 ? `Quemó caja en ${negatives} de los ${fcfs.length} últimos años.` : `Hacen falta al menos ${cfg.minYears} años de caja libre.` }
        : negatives > 0
          ? { id: "cash", label: "Caja libre predecible", pass: false, text: `Quemó caja en ${negatives} de los ${fcfs.length} últimos años: no es predecible.` }
          : {
              id: "cash",
              label: "Caja libre predecible",
              pass: x.cashConversion >= cfg.minCashConversion,
              text: `Generó caja libre los ${fcfs.length} últimos años y convierte en caja el ${pct(x.cashConversion)} de su beneficio (se pide un ${pct(cfg.minCashConversion)}).`,
            },
    );
  }

  out.push(
    x.dilution === null
      ? { id: "dilution", label: "No diluye al accionista", pass: null, text: "Falta el número de acciones de varios años." }
      : { id: "dilution", label: "No diluye al accionista", pass: x.dilution <= cfg.maxDilution, text: x.dilution <= 0 ? `Recompra acciones: un ${pct(-x.dilution, 1)} menos al año.` : `Emite acciones: un ${pct(x.dilution, 1)} más al año.` },
  );

  // Margen de seguridad: el «valor intrínseco» de la app es lo que suele valer frente a su historia
  const below = isNum(x.deviation) && x.deviation < 0 ? ` (un ${pct(-x.deviation)} por debajo de lo que suele valer)` : "";
  const notCheap = (): BuffettCriterion => ({
    id: "price",
    label: "Margen de seguridad",
    pass: false,
    text: x.verdict === "Cara" ? "Hoy está cara frente a su propia historia: sin margen de seguridad." : "Hoy está a un precio justo, no claramente por debajo de lo que suele valer: falta margen de seguridad.",
  });
  const earningsYield = x.financial && x.pe != null && x.pe > 0 ? 1 / x.pe : null;
  if (x.financial && x.verdict !== null && earningsYield !== null) {
    out.push(
      x.verdict !== "Barata"
        ? notCheap()
        : { id: "price", label: "Margen de seguridad", pass: earningsYield >= cfg.minOwnerYield, text: `Barata frente a su historia${below}; es un banco: por cada 100 € que pagas, gana ${num(earningsYield * 100)} € al año (se piden ${num(cfg.minOwnerYield * 100)} €).` },
    );
    return out;
  }
  out.push(
    x.verdict === null || x.ownerYield === null
      ? { id: "price", label: "Margen de seguridad", pass: null, text: "Falta su valoración o su caja libre frente a lo que vale." }
      : x.verdict !== "Barata"
        ? notCheap()
        : { id: "price", label: "Margen de seguridad", pass: x.ownerYield >= cfg.minOwnerYield, text: `Barata frente a su historia${below}; por cada 100 € que pagas, genera ${num(x.ownerYield * 100)} € de caja al año (se piden ${num(cfg.minOwnerYield * 100)} €).` },
  );
  return out;
}

export function buffettPick(inputs: BuffettInput[], empty: string, cfg: Cfg = BUFFETT_CONFIG): BuffettPick {
  const ranking: BuffettRow[] = inputs.map((input) => {
    const criteria = buffettCriteria(input, cfg);
    const passed = criteria.filter((c) => c.pass === true).length;
    return { input, criteria, passed, buy: passed === criteria.length };
  });
  ranking.sort(
    (a, b) =>
      Number(b.buy) - Number(a.buy) ||
      b.passed - a.passed ||
      (b.input.ownerYield ?? -Infinity) - (a.input.ownerYield ?? -Infinity) ||
      a.input.ticker.localeCompare(b.input.ticker),
  );
  const picks = ranking.filter((r) => r.buy);
  return {
    picks,
    ranking,
    note: inputs.length === 0 ? empty : picks.length === 0 ? "Ninguna cumple hoy todos sus criterios: Buffett esperaría." : undefined,
  };
}

/** 2 o 3 razones en llano para el porqué de una «B». */
export function buffettReasons(row: BuffettRow): string[] {
  const pick = (id: BuffettCriterionId) => row.criteria.find((c) => c.id === id)?.text;
  return [pick(row.input.financial ? "roe" : "roic"), pick("moat"), pick("price")].filter((t): t is string => !!t);
}
