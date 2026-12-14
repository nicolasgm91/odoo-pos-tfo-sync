/**
 * Modelo de dominio del middleware.
 * En el backend real estas estructuras viven como tablas MySQL
 * (kardex, venta_externa_mapeo_articulo, venta_externa) y viajan como
 * objetos planos; acá se representan como clases con estado y
 * comportamiento propio, que es el aporte del paradigma OOP.
 */
import { ExternalSaleStatus, LogType, SaleLineMappingType } from './constants.js';

/** Ingrediente controlado en el kardex de App TFO. */
export class InventoryItem {
  constructor(
    /** Identificador interno del ingrediente (clave del kardex). */
    readonly id: string,
    /** Nombre visible en la interfaz. */
    readonly name: string,
    /** Unidad de medida del stock. */
    readonly unit: string,
    /** Cantidad disponible actual. */
    public quantity: number,
    /** Umbral de stock bajo para las alertas. */
    readonly stockMinimum: number,
    /** Stock inicial, base de la barra de nivel. */
    readonly initialStock: number,
  ) {}
}

/** Componente de una receta: cuántas unidades de un insumo consume por unidad vendida. */
export class BomComponent {
  constructor(
    readonly itemId: string,
    readonly quantity: number,
  ) {}
}

/**
 * Mapeo de un producto vendido en Odoo hacia el inventario de App TFO.
 * La clave es el `productId` externo de Odoo, NO el nombre: así un cambio de
 * nombre o de idioma en el POS no rompe el consumo de inventario. El nombre
 * se guarda en `productLabel` solo como etiqueta para la interfaz y los logs.
 */
export class RecipeMapping {
  constructor(
    readonly productId: number,
    readonly productLabel: string,
    readonly type: SaleLineMappingType,
    /** Componentes del BOM (solo cuando `type` es BOM). */
    readonly components: BomComponent[] = [],
    /** Ingrediente descontado 1 a 1 (solo cuando `type` es DIRECT). */
    readonly directItemId?: string,
  ) {}
}

/** Línea de venta de una orden de Odoo POS. */
export class SaleOrderLine {
  constructor(
    readonly productId: number,
    readonly productName: string,
    readonly quantity: number,
  ) {}
}

/** Orden pagada extraída de Odoo POS (payload ya normalizado por el adaptador). */
export class SaleOrder {
  constructor(
    /** Identificador único de la orden en Odoo (base de la idempotencia). */
    readonly externalId: string,
    readonly posReference: string,
    readonly state: string,
    readonly orderDate: string,
    readonly lines: SaleOrderLine[],
  ) {}
}

/** Registro de una orden ya evaluada, guardado en la bandeja de ventas. */
export class SaleRecord {
  constructor(
    readonly externalId: string,
    readonly status: ExternalSaleStatus,
    readonly lineCount: number,
    readonly processedAt: Date,
  ) {}
}

/** Entrada del historial de eventos del sistema. */
export class LogEntry {
  constructor(
    readonly type: LogType,
    readonly message: string,
    readonly timestamp: Date,
  ) {}
}

/** Resultado de explotar la receta de una línea de venta. */
export interface LineExplosionResult {
  applied: boolean;
  units: number;
}

/** Consumo teórico de un insumo, ya escalado por la cantidad vendida. */
export interface IngredientConsumption {
  itemId: string;
  quantity: number;
}
