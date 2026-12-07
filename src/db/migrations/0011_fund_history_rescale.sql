-- Los fondos vuelven a descargar su histórico de precios al siguiente
-- «Actualizar precios»: el nuevo corrige los saltos de escala (split de CSW mal
-- ajustado por Yahoo) y las semanas que cruzan de un mes a otro. Sin la fila
-- de price_history_meta, el histórico cuenta como caducado.
DELETE FROM price_history_meta
WHERE security_id IN (SELECT id FROM securities WHERE kind IN ('etf', 'etc'));
