import { AlertTriangle, CalendarClock, FileText, Megaphone } from "lucide-react";
import { useState } from "react";
import { ExternalLink } from "@/components/ui/external-link";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { MarketView, TimelineItem } from "./load";

/** Pestaña «Eventos» (hito 4): próximos resultados, informes y hechos relevantes, todo ya guardado. */

const ICONS = { upcoming: CalendarClock, report: FileText, event: Megaphone } as const;
const VISIBLE = 8;

function Row({ item }: { item: TimelineItem }) {
  const Icon = item.serious ? AlertTriangle : ICONS[item.kind];
  return (
    <li className="flex gap-3 py-2.5">
      <span
        className={cn(
          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full [&_svg]:size-3.5",
          item.serious ? "bg-warning/15 text-warning-text" : item.kind === "upcoming" ? "bg-accent/15 text-accent" : "bg-surface text-muted",
        )}
        aria-hidden
      >
        <Icon />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">
          {item.title}
          {item.serious && <span className="ml-2 text-[11.5px] font-normal text-warning-text">Conviene leerlo</span>}
        </p>
        {item.detail && <p className="text-[12px] text-muted">{item.detail}</p>}
      </div>
      <div className="shrink-0 text-right text-[12px] text-muted tabular">
        <p className={cn(item.kind === "upcoming" && "font-medium text-text")}>{item.kind === "upcoming" ? `≈ ${formatDate(item.date)}` : formatDate(item.date)}</p>
        {item.url?.startsWith("https://") && (
          <ExternalLink href={item.url} className="text-[11.5px]">
            Ver documento
          </ExternalLink>
        )}
      </div>
    </li>
  );
}

export function Timeline({ view }: { view: Pick<MarketView, "timeline" | "eventsSource"> }) {
  const [all, setAll] = useState(false);
  const items = all ? view.timeline : view.timeline.slice(0, VISIBLE);
  const hasEvents = view.timeline.some((i) => i.kind === "event");
  return (
    <div>
      {items.length === 0 ? (
        <p className="text-[13px] text-muted">Aún no hay eventos guardados para este valor.</p>
      ) : (
        <ul className="divide-y divide-border/70" aria-label="Eventos">
          {items.map((i) => (
            <Row key={`${i.kind}-${i.date}-${i.title}-${i.url ?? ""}`} item={i} />
          ))}
        </ul>
      )}
      {view.timeline.length > VISIBLE && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-1 text-[12.5px] font-medium text-accent underline-offset-2 hover:underline">
          {all ? "Ver menos" : `Ver los ${view.timeline.length}`}
        </button>
      )}
      <p className="mt-2 text-[11.5px] text-muted">
        {view.eventsSource.us
          ? hasEvents
            ? "Hechos relevantes (8-K/6-K) del listado de la SEC que la app ya descarga al añadir el valor y al buscar informes nuevos; se ponen al día en esas ocasiones, sin consultas aparte."
            : "Los hechos relevantes de la SEC (8-K/6-K) aparecerán la próxima vez que la app consulte la SEC para este valor (al buscar informes nuevos o con «Volver a descargar»)."
          : "En Europa no hay un registro gratuito de hechos relevantes al que la app ya llame: aquí salen los informes y la fecha estimada de resultados."}{" "}
        No son noticias de prensa.
      </p>
    </div>
  );
}
