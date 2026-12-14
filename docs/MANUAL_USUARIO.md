# Manual de usuario — Middleware de Integración Odoo POS → App TFO

Guía paso a paso para operar el panel de supervisión del middleware. El prototipo corre en el navegador, sin instalación y sin conexión a internet.

## 1. Abrir el panel

Abra el archivo `index.html` con doble clic. El navegador muestra el panel de supervisión con el estado inicial: kardex con 5 ingredientes (189 unidades), bandeja de ventas vacía y el mapeo de recetas cargado.

![Estado inicial del panel](capturas/fig-estado-inicial.png)

## 2. Ejecutar la sincronización

Pulse el botón **"Ejecutar Sincronización Manual"**. El panel muestra el estado "Sincronizando…" durante unos segundos (la consulta a Odoo está simulada) y luego procesa las órdenes pagadas del TPV:

- La consola de registros (abajo a la derecha) narra cada paso: consulta, recepción de órdenes, explosión de recetas y resumen de la corrida.
- El kardex refleja los descuentos de inventario en tiempo real.
- La bandeja de ventas registra cada orden con su estado: `PROCESADO`, `PARCIAL` o `OMITIDO`.

![Primera sincronización con explosión de recetas](capturas/fig-sincronizacion-bom.png)

**Qué observar:** la orden `POS/2026/1003` queda en estado `OMITIDO` porque vende un producto sin mapeo (Pizza Pepperoni); el resto de las órdenes se procesa normalmente.

## 3. Comprobar la idempotencia

Pulse **"Ejecutar Sincronización Manual"** una segunda vez. Como las órdenes ya fueron recibidas, la consola registra **"Duplicado evitado"** por cada una y el inventario **no vuelve a descontarse**: el kardex se mantiene idéntico y el resumen final indica "sin cambios de inventario". El indicador **Duplicados evitados** acumula el total.

![Idempotencia: duplicados evitados y kardex sin nuevos descuentos](capturas/fig-idempotencia-kardex.png)

## 4. Leer los indicadores

| Indicador | Significado |
| --- | --- |
| Ingredientes en kardex | Cantidad de SKUs controlados (5) |
| Unidades disponibles | Stock total sumado del kardex |
| Órdenes procesadas | Órdenes registradas en la bandeja |
| Duplicados evitados | Total de reenvíos descartados por idempotencia |
| Última sincronización | Fecha y hora de la corrida más reciente |

## 5. Reiniciar la demo

Pulse **"Reiniciar demo"** y confirme en la ventana emergente. El kardex recupera las cantidades iniciales, la bandeja de ventas se vacía, los contadores vuelven a cero y la consola deja constancia del reinicio. El mapeo de recetas no se modifica. Es útil para repetir la prueba desde cero.

> **Nota:** todo ocurre en memoria y solo afecta a esta pestaña del navegador. No se envía nada a Odoo ni al inventario real: recargar la página también restaura el estado inicial.
