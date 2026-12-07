import type { PriceBar, Split } from "@/data/prices/provider";

/**
 * Saltos de escala en el histórico de un fondo (ETF/ETC).
 *
 * A veces el proveedor ajusta un split solo en una parte del histórico: Yahoo
 * da CSW (Amundi MSCI Switzerland, split 40:1) a ~250 € hasta febrero de 2018
 * y a ~6 € desde marzo de 2018, y fecha el split en 2022. Sin corregirlo, el
 * fondo parece haber caído un 97 % y su crecimiento anual sale muy negativo.
 *
 * Un fondo no multiplica ni divide su precio por 2,5 de una vela a la
 * siguiente: un salto así es un cambio de escala. Se reescalan las velas
 * anteriores para que encajen con las posteriores. Solo se aplica a fondos;
 * en una acción, una caída del 60 % en un mes puede ser real.
 */

/** Cociente entre dos cierres seguidos a partir del cual se considera un cambio de escala. */
export const SCALE_BREAK_RATIO = 2.5;

export interface ScaleBreak {
  /** Fecha de la primera vela en la escala nueva. */
  date: string;
  /** Las velas anteriores se dividen entre este factor (40 en un split 40:1). */
  factor: number;
}

/**
 * Factor del salto: el de un split del proveedor que se le parezca (aunque
 * esté mal fechado), o un número entero cercano, o el cociente observado.
 */
function breakFactor(observed: number, splits: Split[]): number {
  for (const s of splits) {
    const ratio = s.numerator / s.denominator;
    if (Math.abs(ratio / observed - 1) < 0.1) return ratio;
  }
  if (observed >= 1) {
    const n = Math.round(observed);
    if (Math.abs(n / observed - 1) < 0.03) return n;
  } else {
    const n = Math.round(1 / observed);
    if (Math.abs(n * observed - 1) < 0.03) return 1 / n;
  }
  return observed;
}

export function detectScaleBreaks(bars: PriceBar[], splits: Split[] = []): ScaleBreak[] {
  const breaks: ScaleBreak[] = [];
  for (let k = 1; k < bars.length; k++) {
    const jump = bars[k - 1]!.close / bars[k]!.close;
    if (jump >= SCALE_BREAK_RATIO || jump <= 1 / SCALE_BREAK_RATIO) breaks.push({ date: bars[k]!.date, factor: breakFactor(jump, splits) });
  }
  return breaks;
}

/**
 * Velas con los saltos de escala corregidos. En la vela del salto, el cierre
 * ya está en la escala nueva; la apertura, el máximo o el mínimo que sigan en
 * la antigua (a más de 2,5 veces del cierre) se reescalan también.
 */
export function repairScaleBreaks(bars: PriceBar[], splits: Split[] = []): { bars: PriceBar[]; breaks: ScaleBreak[] } {
  const breaks = detectScaleBreaks(bars, splits);
  if (breaks.length === 0) return { bars, breaks };
  const repaired = bars.map((b) => {
    const factor = breaks.filter((x) => x.date > b.date).reduce((f, x) => f * x.factor, 1);
    const atBreak = breaks.find((x) => x.date === b.date);
    const fix = (v: number | null) => {
      if (v === null) return null;
      const scaled = v / factor;
      if (!atBreak) return scaled;
      const r = scaled / (b.close / factor);
      return r >= SCALE_BREAK_RATIO || r <= 1 / SCALE_BREAK_RATIO ? scaled / atBreak.factor : scaled;
    };
    return {
      date: b.date,
      open: fix(b.open),
      high: fix(b.high),
      low: fix(b.low),
      close: b.close / factor,
      volume: b.volume === null ? null : b.volume * factor,
    };
  });
  return { bars: repaired, breaks };
}

/** Frase en llano para la nota del histórico. */
export function describeScaleBreaks(breaks: ScaleBreak[]): string | null {
  if (breaks.length === 0) return null;
  const fmt = (f: number) => (f >= 1 ? `÷${f.toLocaleString("es-ES", { maximumFractionDigits: 2 })}` : `×${(1 / f).toLocaleString("es-ES", { maximumFractionDigits: 2 })}`);
  return `Se corrigió un cambio de escala en el histórico del proveedor (${breaks.map((b) => `${b.date.slice(0, 7)}, precios anteriores ${fmt(b.factor)}`).join("; ")}).`;
}
