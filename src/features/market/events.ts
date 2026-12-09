import { filingUrl } from "@/data/sec-edgar/client";
import type { Submissions } from "@/data/sec-edgar/schemas";
import type { Db } from "@/db/client";
import { replaceCorporateEvents } from "@/db/calendar-repo";
import { eventsFromColumns } from "@/domain/events/sec-events";

/**
 * Guarda los hechos relevantes (8-K/6-K) que vienen en un listado de la SEC
 * ya descargado para otra cosa. Nunca pide nada por su cuenta.
 */
export async function saveEventsFromSubmissions(db: Db, securityId: number, cik: string, submissions: Pick<Submissions, "filings">, today = new Date()): Promise<number> {
  const events = eventsFromColumns(submissions.filings.recent, today);
  await replaceCorporateEvents(
    db,
    securityId,
    events.map((e) => ({ ...e, url: e.primaryDocument ? filingUrl(cik, e.accession, e.primaryDocument) : null })),
  );
  return events.length;
}
