-- Spec 064 — fecha de la última venta: dice qué tan reciente es la copia. Sin datos de clientes.
SET LIST ON;

SELECT MAX(VENDIDO_EN) AS ULTIMA_VENTA FROM VENTATICKETS;
