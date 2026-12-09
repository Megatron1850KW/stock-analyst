-- Los valores con histórico de Yahoo lo vuelven a descargar al siguiente
-- «Actualizar precios»: su mensual se rehace ahora con las semanales (cada
-- semana en el mes de su viernes) y las velas sin máximo ni mínimo abarcan la
-- apertura y el cierre.
DELETE FROM price_history_meta WHERE source = 'yahoo';
