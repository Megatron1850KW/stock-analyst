-- Hechos relevantes de la SEC (8-K, 6-K) para la pestaña «Eventos» de la ficha.
-- Salen del listado de presentaciones que la app ya descarga al añadir un valor
-- y al comprobar si hay informes nuevos: no se consultan aparte.
CREATE TABLE corporate_events (
  security_id     INTEGER NOT NULL REFERENCES securities(id) ON DELETE CASCADE,
  accession_no    TEXT NOT NULL,
  form            TEXT NOT NULL,
  filed_at        TEXT NOT NULL,
  items           TEXT NOT NULL DEFAULT '',
  url             TEXT,
  source          TEXT NOT NULL DEFAULT 'sec-edgar',
  fetched_at      TEXT NOT NULL,
  PRIMARY KEY (security_id, accession_no)
);
