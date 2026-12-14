/**
 * Constantes del prototipo OOP.
 * Espeja `src/constants/` del backend real: sin strings mágicos y con
 * `Object.freeze` para garantizar inmutabilidad en tiempo de ejecución.
 */

/** Tipos de evento del sistema: definen el color y la etiqueta de cada entrada de la consola. */
export const LOG_TYPE = Object.freeze({
  SUCCESS: 'exito',
  WARNING: 'advertencia',
  ERROR: 'error',
  INFO: 'info',
} as const);
export type LogType = (typeof LOG_TYPE)[keyof typeof LOG_TYPE];

/** Estados posibles de una orden en la bandeja (espejo de `external-sale-status.js`). */
export const EXTERNAL_SALE_STATUS = Object.freeze({
  PROCESSED: 'PROCESADO',
  PARTIAL: 'PARCIAL',
  OMITTED: 'OMITIDO',
} as const);
export type ExternalSaleStatus = (typeof EXTERNAL_SALE_STATUS)[keyof typeof EXTERNAL_SALE_STATUS];

/** Tipos de mapeo de producto: receta compuesta (BOM) o artículo de inventario directo. */
export const SALE_LINE_MAPPING_TYPE = Object.freeze({
  BOM: 'BOM',
  DIRECT: 'DIRECTO',
} as const);
export type SaleLineMappingType = (typeof SALE_LINE_MAPPING_TYPE)[keyof typeof SALE_LINE_MAPPING_TYPE];

/**
 * Latencia simulada de la llamada a Odoo (en milisegundos).
 * Se deja deliberadamente alta para que la interfaz muestre el estado
 * "Sincronizando…" y la demo sea observable durante la defensa.
 * Es el único valor que hay que tocar para acelerar o frenar la simulación.
 */
export const SIMULATED_LATENCY_MS = 2700;

/** Límite defensivo de entradas renderizadas en la consola de logs. */
export const LOG_RENDER_LIMIT = 300;
