import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowDownRight, ArrowUpRight, CircleAlert, CircleCheck, CircleMinus, Layers, Plus, ShoppingCart, Sparkles, WalletCards } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { AnimatedLogo } from "@/app/AnimatedLogo";
import { DISCLAIMER } from "@/app/Disclaimer";
import { EmptyState } from "@/app/EmptyState";
import { BUILT_PHASE, SECTIONS } from "@/app/sections";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import { listLatestAnalyses } from "@/db/ai-repo";
import { getFxRates, listWatchlist } from "@/db/repo";
import { VALUATION_CONFIG } from "@/domain/scoring/config";
import { parseStored } from "@/features/ai/equity-analysis";
import { loadPeerGroup } from "@/features/peers/load";
import { OutcomeBadge } from "@/features/peers/PeerSection";
import { qualityTone, qualityWord } from "@/features/watchlist/ficha/Quality";
import { loadSecurityDetail } from "@/features/watchlist/load";
import { VerdictBadge, yearsText } from "@/features/watchlist/ficha/Indicators";
import { signedPercent } from "@/features/watchlist/ficha/format";
import { formatCurrency, formatMillions, formatNumber, formatPercent, SIN_DATO } from "@/lib/format";
import { BUFFETT_TITLE, BuffettMark } from "@/features/stars/BuffettMark";
import { cn } from "@/lib/cn";
import { fundLineOf, FundsTable, type FundLine } from "@/features/portfolio/FundsTable";
import { useWatchlist, useWatchlistFunds } from "@/features/watchlist/queries";
import { HeatMapPanel } from "@/features/heatmap/HeatMapPanel";
import { PortfolioSummary, VisionBoard } from "@/features/portfolio/PortfolioPage";
import { usePortfolio } from "@/features/portfolio/queries";
import { NextBuyPanel } from "@/features/portfolio/NextBuyPanel";
import { appDb } from "@/platform/database";
import { comparisonRow, highlights, withNetCashInEur, sortRows, SORT_LABELS, type ComparisonRow, type Highlight, type SortKey } from "./rows";

export const comparisonKey = ["comparison"] as const;

function useComparison() {
  return useQuery({
    queryKey: comparisonKey,
    queryFn: async () => {
      const db = await appDb();
      const [all, analyses, rates] = await Promise.all([listWatchlist(db), listLatestAnalyses(db), getFxRates(db)]);
      const list = all.filter((w) => w.kind === "stock");
      const ai = new Map(analyses.map((r) => [r.security_id, { stored: parseStored(r), createdAt: r.created_at }]));
      const rows = await Promise.all(
        list.map(async (w) => {
          const detail = await loadSecurityDetail(db, w.id);
          const group = await loadPeerGroup(db, w.id, detail.analysis);
          return comparisonRow(detail, ai.get(w.id) ?? null, {
            outcome: group.verdict.outcome,
            reason: group.verdict.reason,
            caution: group.verdict.caution,
            vsPeers: group.comparison?.verdict ?? null,
            peers: group.comparison?.peersWithData ?? 0,
          });
        }),
      );
      return withNetCashInEur(rows.filter((r): r is ComparisonRow => !!r), rates);
    },
  });
}

const today = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

/* ---------- Celdas visuales ---------- */

const RANGE = 0.5;
const TONE_BG = { Barata: "bg-positive", Justa: "bg-warning", Cara: "bg-negative" } as const;

/** Dónde está el precio frente a su media histórica: centro = su media; izquierda = más barata. */
function ValuationCell({ r }: { r: ComparisonRow }) {
  const { deviation, verdict, score } = r.valuation;
  if (deviation === null || !verdict) return <span className="text-[12px] text-muted">{SIN_DATO}</span>;
  const pos = (Math.max(-RANGE, Math.min(RANGE, deviation)) + RANGE) / (2 * RANGE);
  const band = (VALUATION_CONFIG.expensiveAbove - VALUATION_CONFIG.cheapBelow) / (2 * RANGE);
  return (
    <div className="w-[140px]">
      <div className="flex items-center justify-between gap-2">
        <VerdictBadge value={verdict} />
        <span className="font-mono text-[11px] text-muted tabular">{score !== null ? `${score}/100` : ""}</span>
      </div>
      <div className="relative mt-2 h-2 rounded-full bg-surface" aria-hidden>
        {/* Zona «Justa» alrededor de su media */}
        <div className="absolute inset-y-0 bg-warning/20" style={{ left: `${(0.5 - band / 2) * 100}%`, width: `${band * 100}%` }} />
        <div className="absolute inset-y-[-3px] left-1/2 w-px bg-muted/50" />
        <div
          className={cn("absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface-raised", TONE_BG[verdict])}
          style={{ left: `${pos * 100}%` }}
        />
      </div>
      <p className="mt-1 text-[11.5px] text-muted">
        {signedPercent(deviation)} vs. su media
      </p>
    </div>
  );
}

function NotApplicable({ why }: { why: string }) {
  return (
    <Tooltip content={why}>
      <span tabIndex={0} className="cursor-help text-[12px] text-muted underline decoration-dotted underline-offset-4">No aplica</span>
    </Tooltip>
  );
}

function CashCell({ r }: { r: ComparisonRow }) {
  if (r.fcfYield === null) return r.financial ? <NotApplicable why="En un banco la caja de las operaciones sube y baja con los depósitos: la caja libre no mide lo que gana. Mira su PER y su margen neto." /> : <span className="text-[12px] text-muted">{SIN_DATO}</span>;
  const v = r.fcfYield;
  const width = Math.max(0, Math.min(1, v / 0.1));
  return (
    <div className="w-[112px]">
      <p className="text-[13px]">
        <span className="font-semibold tabular">{formatNumber(v * 100, 1)} €</span>
        <span className="text-muted"> / 100 €</span>
      </p>
      <div className="mt-1.5 h-1.5 rounded-full bg-surface" aria-hidden>
        <div className={cn("h-full rounded-full", v > 0 ? "bg-[var(--chart-1)]" : "bg-negative")} style={{ width: `${v > 0 ? width * 100 : 100}%` }} />
      </div>
    </div>
  );
}

/** «12,3 mil M$» para miles de millones; «850 M$» por debajo. */
function compactMoney(v: number, currency: string): string {
  if (Math.abs(v) < 1e9) return formatMillions(v, currency);
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : ` ${currency}`;
  return `${formatNumber(v / 1e9, 1)} mil M${symbol}`;
}

function NetCashCell({ r }: { r: ComparisonRow }) {
  if (r.financial) return <NotApplicable why="En un banco la caja son los depósitos de sus clientes y la deuda, su materia prima: restar una de otra no dice nada de su solidez." />;
  const n = r.netCash;
  if (!n) return <span className="text-[12px] text-muted">{SIN_DATO}</span>;
  const positive = n.value >= 0;
  const why =
    `Caja e inversiones a corto (${compactMoney(n.cash, n.currency)}) − deuda financiera total (${compactMoney(n.debt, n.currency)}${n.debtMissing ? ", no publica deuda: cuenta como 0" : ""}), del último balance publicado. ` +
    (positive
      ? "Tiene más dinero que deudas: aguanta mejor una crisis y puede crecer o recomprar acciones sin pedir préstamos."
      : "Su deuda supera a su liquidez: si la pagara hoy entera, le faltaría esta cantidad.");
  return (
    <Tooltip content={why}>
      <div tabIndex={0} className="w-[104px] cursor-help outline-none">
        <p className={cn("text-[13px] font-semibold tabular", positive ? "text-positive-text" : "text-negative-text")}>
          {positive ? "+" : "−"}{compactMoney(Math.abs(n.value), n.currency)}
        </p>
        <p className="mt-1 text-[11.5px] text-muted">{positive ? "Caja neta" : "Deuda neta"}</p>
      </div>
    </Tooltip>
  );
}

function DebtCell({ r }: { r: ComparisonRow }) {
  if (!r.debt.level) return r.financial ? <NotApplicable why="En un banco los bonos y los depósitos son su materia prima, no deuda para financiarse: no se mide como en una industrial." /> : <span className="text-[12px] text-muted">{SIN_DATO}</span>;
  return (
    <div className="w-[112px]">
      <VerdictBadge value={r.debt.level} />
      <p className="mt-1 text-[11.5px] text-muted">
        {r.debt.netCash ? "Más caja que deuda" : r.debt.years !== null ? `${yearsText(r.debt.years)} para pagarla` : "Sin caja libre para pagarla"}
      </p>
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 48;
  const h = 22;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const y = (v: number) => (max === min ? h / 2 : h - 2 - ((v - min) / (max - min)) * (h - 4));
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${y(v)}`).join(" ");
  const last = values.at(-1)!;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="overflow-visible">
      <polyline points={pts} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={w} cy={y(last)} r={2.5} fill="var(--chart-1)" />
    </svg>
  );
}

function GrowthCell({ r }: { r: ComparisonRow }) {
  const g = r.growth.value;
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-[64px]">
        {g === null ? (
          <span className="text-[12px] text-muted">{SIN_DATO}</span>
        ) : (
          <p className={cn("flex items-center gap-0.5 text-[14px] font-semibold tabular", g >= 0 ? "text-positive-text" : "text-negative-text")}>
            {g >= 0 ? <ArrowUpRight className="size-3.5" aria-hidden /> : <ArrowDownRight className="size-3.5" aria-hidden />}
            {signedPercent(g)}
          </p>
        )}
        <p className="text-[11px] text-muted">{r.growth.period}</p>
      </div>
      <Sparkline values={r.revenue} />
    </div>
  );
}

function MarginCell({ r }: { r: ComparisonRow }) {
  if (r.netMargin === null) return <span className="text-[12px] text-muted">{SIN_DATO}</span>;
  const n = r.netMargin;
  const extra = [
    r.grossMargin !== null ? `Tras pagar lo que cuesta fabricarlo o comprarlo le quedan ${formatNumber(r.grossMargin * 100, 0)} € (margen bruto).` : null,
    r.operatingMargin !== null ? `Tras todos los gastos del negocio, ${formatNumber(r.operatingMargin * 100, 0)} € (margen operativo).` : null,
  ].filter(Boolean);
  return (
    <Tooltip content={`De cada 100 € que vende, le quedan ${formatNumber(n * 100, 0)} € de beneficio después de todo, impuestos incluidos.${extra.length ? ` ${extra.join(" ")}` : ""}`}>
      <div className="w-[84px]">
        <p className={cn("text-[13px] font-semibold tabular", n < 0 && "text-negative-text")}>{formatPercent(n, 0)}</p>
        <div className="mt-1.5 h-1.5 rounded-full bg-surface" aria-hidden>
          <div className="h-full rounded-full bg-accent-soft" style={{ width: `${Math.max(0, Math.min(1, n)) * 100}%` }} />
        </div>
        {/* El operativo debajo: deja ver cuándo el neto sale de extraordinarios (venta de participaciones, plusvalías) */}
        {r.operatingMargin !== null ? (
          <p className={cn("mt-1 text-[11px] tabular", r.operatingMargin < 0 ? "text-negative-text" : "text-muted")}>operativo {formatPercent(r.operatingMargin, 0)}</p>
        ) : (
          r.grossMargin !== null && <p className="mt-1 text-[11px] text-muted tabular">bruto {formatPercent(r.grossMargin, 0)}</p>
        )}
      </div>
    </Tooltip>
  );
}

const POSTURA = {
  Interesante: { tone: "positive", Icon: CircleCheck },
  Neutral: { tone: "warning", Icon: CircleMinus },
  Precaución: { tone: "negative", Icon: CircleAlert },
} as const;

function VerdictCell({ r }: { r: ComparisonRow }) {
  const v = r.verdict;
  if (!v.outcome) return <span className="text-[12px] text-muted">{SIN_DATO}</span>;
  return (
    <Tooltip content={v.caution ? `${v.reason} ${v.caution}` : v.reason}>
      <div className="w-[128px]">
        <span className="inline-flex items-center gap-1">
          <OutcomeBadge outcome={v.outcome} />
          {v.caution && <AlertTriangle className="size-3.5 text-warning-text" aria-label="Márgenes en máximos: ojo al ciclo" />}
        </span>
        <p className="mt-1 text-[11.5px] text-muted">
          {v.vsPeers ? `${v.vsPeers} frente a ${v.peers} competidores` : "Sin competidores aún"}
        </p>
      </div>
    </Tooltip>
  );
}

function QualityCell({ r }: { r: ComparisonRow }) {
  if (r.quality === null) return <span className="text-[12px] text-muted">{SIN_DATO}</span>;
  const tone = qualityTone(r.quality);
  return (
    <div className="w-[96px]">
      <p className="text-[13px]">
        <span className="font-semibold tabular">{Math.round(r.quality)}</span>
        <span className="text-muted">/100 · {qualityWord(r.quality)}</span>
      </p>
      <div className="mt-1.5 h-1.5 rounded-full bg-surface" aria-hidden>
        <div className={cn("h-full rounded-full", QUALITY_BG[tone])} style={{ width: `${r.quality}%` }} />
      </div>
    </div>
  );
}

const QUALITY_BG = { positive: "bg-positive", warning: "bg-warning", negative: "bg-negative", neutral: "bg-muted/40" } as const;

function AiCell({ r }: { r: ComparisonRow }) {
  if (!r.ai) return <span className="text-[12px] text-muted">Sin analizar</span>;
  const { tone, Icon } = POSTURA[r.ai.postura];
  return (
    <Badge tone={tone} className="text-[12px]" title="Análisis IA">
      <Sparkles aria-hidden />
      <Icon aria-hidden /> {r.ai.postura}
    </Badge>
  );
}

/* ---------- Destacados ---------- */

const HIGHLIGHT_TEXT: Record<Highlight["key"], { title: string; text: (r: ComparisonRow) => string }> = {
  cheapest: {
    title: "La más barata frente a su historia",
    text: (r) => `Cotiza un ${formatPercent(Math.abs(r.valuation.deviation!), 0)} ${r.valuation.deviation! < 0 ? "por debajo" : "por encima"} de lo que suele valer.`,
  },
  quality: { title: "El mejor negocio", text: (r) => `Nota de calidad ${Math.round(r.quality!)}/100: crece, mantiene márgenes y convierte el beneficio en caja.` },
  cash: { title: "La que más caja genera", text: (r) => `Genera ${formatNumber(r.fcfYield! * 100, 1)} € de caja libre al año por cada 100 € que vale.` },
  debt: {
    title: "La menos endeudada",
    text: (r) => (r.debt.netCash ? "Tiene más caja que deuda." : `Pagaría su deuda en ${yearsText(r.debt.years ?? 0)}.`),
  },
  growth: { title: "La que más crece", text: (r) => `Vende un ${formatPercent(Math.abs(r.growth.value!), 0)} ${r.growth.value! >= 0 ? "más" : "menos"} que hace un año.` },
};

function HighlightCard({ h }: { h: Highlight }) {
  const t = HIGHLIGHT_TEXT[h.key];
  return (
    <Link
      to={`/watchlist/${h.row.id}`}
      className="group rounded-[var(--radius-card)] border border-border bg-surface-raised p-4 shadow-card transition-colors duration-150 hover:border-accent/50"
    >
      <p className="text-[11.5px] font-medium tracking-wide text-muted uppercase">{t.title}</p>
      <p className="mt-1.5 font-serif text-[22px] leading-none font-semibold tracking-tight">{h.row.ticker}</p>
      <p className="mt-1.5 text-[12.5px] leading-snug text-muted">{t.text(h.row)}</p>
    </Link>
  );
}

/* ---------- Página ---------- */

type Tab = "watchlist" | "portfolio" | "etf" | "buy" | "heatmap";

function Tabs({ tab, onChange, counts }: { tab: Tab; onChange: (t: Tab) => void; counts: { watchlist: number; funds: number; portfolio: number } }) {
  const items: { id: Tab; label: ReactNode }[] = [
    { id: "watchlist", label: <>Acciones <span className="text-muted tabular">{counts.watchlist}</span></> },
    { id: "etf", label: <>ETFs y ETCs <span className="text-muted tabular">{counts.funds}</span></> },
    { id: "portfolio", label: <>Mi cartera <span className="text-muted tabular">{counts.portfolio}</span></> },
    { id: "buy", label: <>Comparo tu cositas</> },
    { id: "heatmap", label: <>Heat Map</> },
  ];
  return (
    <div role="tablist" aria-label="Qué comparar" className="inline-flex rounded-xl border border-border bg-surface p-1">
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          aria-selected={tab === it.id}
          onClick={() => onChange(it.id)}
          className={cn(
            "h-8 rounded-lg px-3.5 text-[13px] transition-colors duration-150",
            tab === it.id ? "bg-surface-raised font-medium text-text shadow-card" : "text-muted hover:text-text",
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** Columnas que se pueden ordenar pulsando su cabecera (mismo orden que el selector). */
const COLUMN_SORT: { label: string; key: SortKey | null }[] = [
  { label: "¿Oportunidad o trampa?", key: null },
  { label: "¿Cara o barata?", key: "cheapest" },
  { label: "¿Buen negocio?", key: "quality" },
  { label: "Margen neto", key: "margin" },
  { label: "¿Genera caja?", key: "cash" },
  { label: "Caja neta", key: "netCash" },
  { label: "¿Tiene mucha deuda?", key: "debt" },
  { label: "¿Crece? (ventas)", key: "growth" },
  { label: "Analista", key: null },
];

/* Buffett y Valor quedan fijas a la izquierda al desplazar la tabla en horizontal */
const BUFFETT_W = "w-[72px] min-w-[72px] max-w-[72px]";
const STICKY = "sticky z-10 bg-surface-raised group-hover:bg-surface";

function ComparisonTable({ rows, sort, onSort }: { rows: ComparisonRow[]; sort: SortKey; onSort: (k: SortKey) => void }) {
  const navigate = useNavigate();
  const head = "px-3 py-2 text-left text-[11.5px] font-medium text-muted";
  return (
    <div className="scrollbar-visible overflow-x-auto rounded-[var(--radius-card)] border border-border bg-surface-raised shadow-card">
      <table className="w-full min-w-[1180px] border-collapse">
        <caption className="sr-only">Comparativa de fundamentales de las acciones que sigues</caption>
        <thead>
          <tr className="group border-b border-border">
            <th scope="col" className={cn(head, STICKY, BUFFETT_W, "left-0 pr-0 pl-5")}>
              <Tooltip content={`${BUFFETT_TITLE.watchlist}. Pasa el ratón por la «B» para ver por qué; los criterios, en «Estrellas».`}>
                <span tabIndex={0} className="cursor-help">Buffett</span>
              </Tooltip>
            </th>
            <th scope="col" className={cn(head, STICKY, "left-[72px] shadow-[6px_0_8px_-6px_rgba(0,0,0,0.18)]")}>Valor</th>
            {COLUMN_SORT.map((c) => (
              <th key={c.label} scope="col" className={head} aria-sort={c.key && c.key === sort ? "descending" : undefined}>
                {c.key ? (
                  <button
                    type="button"
                    onClick={() => onSort(c.key!)}
                    title={`Ordenar: ${SORT_LABELS[c.key]}`}
                    className={cn("inline-flex items-center gap-1 rounded text-left outline-none hover:text-text focus-visible:ring-2 focus-visible:ring-accent", c.key === sort && "font-semibold text-text")}
                  >
                    {c.label}
                    {c.key === sort && <ArrowDown className="size-3 shrink-0" aria-hidden />}
                  </button>
                ) : (
                  c.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              onClick={() => navigate(`/watchlist/${r.id}`)}
              className="group cursor-pointer border-b border-border align-middle transition-colors duration-150 last:border-0 hover:bg-surface/60"
            >
              <td className={cn(STICKY, BUFFETT_W, "left-0 py-3 pr-0 pl-5 text-center")}>
                <BuffettMark id={r.id} which="watchlist" />
              </td>
              <th scope="row" className={cn(STICKY, "left-[72px] py-3.5 pr-3 pl-3 text-left font-normal shadow-[6px_0_8px_-6px_rgba(0,0,0,0.18)]")}>
                <Link to={`/watchlist/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-serif text-[17px] font-semibold tracking-tight hover:underline">
                  {r.ticker}
                </Link>
                <p className="max-w-[150px] truncate text-[12px] text-muted" title={r.name}>{r.name}</p>
                <p className="text-[12px] tabular">{r.price ? formatCurrency(r.price.value, r.price.currency) : <span className="text-muted">Sin precio</span>}</p>
              </th>
              <td className="px-2.5 py-3"><VerdictCell r={r} /></td>
              <td className="px-2.5 py-3"><ValuationCell r={r} /></td>
              <td className="px-2.5 py-3"><QualityCell r={r} /></td>
              <td className="px-2.5 py-3"><MarginCell r={r} /></td>
              <td className="px-2.5 py-3"><CashCell r={r} /></td>
              <td className="px-2.5 py-3"><NetCashCell r={r} /></td>
              <td className="px-2.5 py-3"><DebtCell r={r} /></td>
              <td className="px-2.5 py-3"><GrowthCell r={r} /></td>
              <td className="px-2.5 py-3"><AiCell r={r} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Portada: comparativa visual de fundamentales de todo lo que sigues (y, más adelante, de tu cartera). */
export function ComparisonPage() {
  const { data: rows, isLoading } = useComparison();
  const portfolio = usePortfolio();
  const watchFunds = useWatchlistFunds();
  const watchlist = useWatchlist();
  const navigate = useNavigate();
  const heldFunds = portfolio.data?.holdings.filter((h) => h.row.kind !== "stock").map(fundLineOf) ?? [];
  const funds: FundLine[] = [...heldFunds, ...(watchFunds.data ?? []).filter((f) => !heldFunds.some((h) => h.id === f.id))];
  const [tab, setTab] = useState<Tab>("watchlist");
  const [sort, setSort] = useState<SortKey>("cheapest");
  const sorted = rows ? sortRows(rows, sort) : [];
  const tops = rows ? highlights(rows) : [];

  return (
    <div className="mx-auto max-w-[1440px] px-8 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-6 pt-2 pb-6">
        <div className="flex items-center gap-4">
          <AnimatedLogo className="size-[64px] drop-shadow-[0_6px_16px_rgba(181,96,63,0.25)]" />
          <div>
            <h1 className="font-serif text-[30px] leading-none font-semibold tracking-tight">Comparativa</h1>
            <p className="mt-1.5 text-[13px] text-muted">
              Tus valores frente a frente, con las mismas cuatro preguntas de cada ficha.{" "}
              <span className="first-letter:uppercase">{today.format(new Date())}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Tabs
            tab={tab}
            onChange={setTab}
            counts={{
              watchlist: rows?.length ?? 0,
              funds: funds.length,
              portfolio: portfolio.data?.holdings.length ?? 0,
            }}
          />
          <Button asChild variant="secondary">
            <Link to="/watchlist"><Plus aria-hidden /> Añadir ticker</Link>
          </Button>
        </div>
      </header>

      {tab === "watchlist" && (
        <>
          {isLoading && <div className="h-64 animate-pulse rounded-[var(--radius-card)] bg-surface" />}
          {rows && rows.length === 0 && (
            <EmptyState icon={Plus} title="Añade tu primer ticker" description="En cuanto sigas dos o más acciones, aquí las verás comparadas: si están caras o baratas, cuánta caja generan, su deuda y su crecimiento.">
              <Button asChild><Link to="/watchlist">Ir a la watchlist</Link></Button>
            </EmptyState>
          )}
          {rows && rows.length > 0 && (
            <>
              {tops.length > 0 && (
                <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label="Destacados">
                  {tops.map((h) => <HighlightCard key={h.key} h={h} />)}
                </div>
              )}
              <div className="mb-3 flex items-center justify-between gap-4">
                <p className="text-[12.5px] text-muted">
                  Cálculos propios con los informes oficiales; la columna «Analista» es <span className="font-medium text-accent-text">Análisis IA</span>. Pulsa una fila para ver la ficha o una cabecera para ordenar.
                </p>
                <label className="flex shrink-0 items-center gap-2 text-[12.5px] whitespace-nowrap text-muted">
                  Ordenar por
                  <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="h-8 w-auto text-[13px]">
                    {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => <option key={k} value={k}>{SORT_LABELS[k]}</option>)}
                  </Select>
                </label>
              </div>
              <ComparisonTable rows={sorted} sort={sort} onSort={setSort} />
              <p className="mt-3 text-[11.5px] text-muted">
                «¿Cara o barata?»: el punto marca el precio frente a la media de sus múltiplos de 5 y 10 años (centro); la franja ámbar es el rango «Justa» (±15 %). {DISCLAIMER}
              </p>
            </>
          )}
        </>
      )}
      {tab === "etf" && (
        funds.length > 0 ? (
          <>
            <FundsTable holdings={funds} />
            <p className="mt-3 text-[11.5px] text-muted">
              Los ETFs y ETCs no tienen estados financieros: se miran su coste, qué siguen, su tendencia de fondo (precio frente a su media de 10 meses) y el equilibrio de tu cartera. {DISCLAIMER}
            </p>
          </>
        ) : (
          <EmptyState
            icon={Layers}
            title="ETFs y ETCs"
            description="Cuando añadas un ETF o un ETC a tu watchlist (por su ISIN) o a tu cartera, aquí los verás comparados por coste (TER), qué índice o materia prima siguen, tendencia de largo plazo y peso."
          >
            <Button asChild><Link to="/portfolio">Ir a Mi Portfolio</Link></Button>
          </EmptyState>
        )
      )}
      {tab === "buy" && (
        portfolio.data && portfolio.data.holdings.length > 0 ? (
          <NextBuyPanel view={portfolio.data} />
        ) : (
          <EmptyState
            icon={ShoppingCart}
            title="Comparo tu cositas"
            description="Cuando registres tus operaciones podrás elegir hasta tres posiciones de tu cartera y la app te dirá cuál comprar hoy, cuánto y por qué."
          >
            <Button asChild><Link to="/portfolio">Ir a Mi Portfolio</Link></Button>
          </EmptyState>
        )
      )}
      {tab === "heatmap" && (
        <>
          <HeatMapPanel portfolio={portfolio.data ?? null} watchlist={watchlist.data ?? []} />
          <p className="mt-3 text-[11.5px] text-muted">
            Variación de precio en la divisa en que cotiza cada valor (sin el efecto del cambio a euros), con la última cotización y el cierre de la semana de hace 6 meses guardados en tu Mac. Pasa el ratón por un cuadro para ver las cifras y pulsa para abrir su ficha. {DISCLAIMER}
          </p>
        </>
      )}
      {tab === "portfolio" && (
        portfolio.data && portfolio.data.holdings.length > 0 ? (
          <div className="space-y-5">
            <PortfolioSummary p={portfolio.data.portfolio} />
            <VisionBoard view={portfolio.data} onBuy={() => navigate("/portfolio")} onSheet={() => navigate("/portfolio")} onClassify={() => navigate("/portfolio")} />
            <p className="text-[11.5px] text-muted">Pulsa en el nombre de una acción para ver su ficha. {DISCLAIMER}</p>
          </div>
        ) : (
          <EmptyState
            icon={WalletCards}
            title="Mi cartera"
            description="Cuando registres tus operaciones verás aquí tus posiciones con su rentabilidad en euros, su peso, su valoración y la recomendación de comprar más o mantener."
          >
            <Button asChild><Link to="/portfolio">Ir a Mi Portfolio</Link></Button>
          </EmptyState>
        )
      )}

      <nav aria-label="Secciones" className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SECTIONS.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.path} to={s.path} className="flex items-center gap-3 rounded-xl border border-border bg-surface-raised px-4 py-3 transition-colors duration-150 hover:border-accent/50">
              <span className="flex size-9 items-center justify-center rounded-lg bg-sand/60"><Icon className="size-4 text-accent-text" aria-hidden /></span>
              <span className="min-w-0">
                <span className="block text-[13.5px] font-medium">{s.label}</span>
                <span className="block truncate text-[11.5px] text-muted">{s.phase <= BUILT_PHASE ? s.title : `Llega en la fase ${s.phase}`}</span>
              </span>
              <kbd className="ml-auto font-sans text-[11px] text-muted">⌘{s.shortcut}</kbd>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
