-- Cierres diarios para el gráfico de la ficha (1 mes, 6 meses, año…). No se
-- piden aparte: son los que ya llegan con el histórico (Tiingo da el diario
-- completo y antes se tiraba tras agregarlo en semanas y meses). Ajustados
-- por splits, igual que las velas semanales y mensuales. Se guardan 2 años.
CREATE TABLE daily_prices (
  security_id     INTEGER NOT NULL REFERENCES securities(id) ON DELETE CASCADE,
  date            TEXT NOT NULL,
  open            REAL,
  high            REAL,
  low             REAL,
  close           REAL NOT NULL,
  volume          REAL,
  currency        TEXT NOT NULL,
  source          TEXT NOT NULL,
  fetched_at      TEXT NOT NULL,
  PRIMARY KEY (security_id, date)
);
