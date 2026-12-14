/**
 * Servicio de ventas externas: procesamiento de órdenes con idempotencia y
 * explosión de recetas. Espeja `external-sales.service.js` del backend real.
 * Acá viven las dos reglas centrales del middleware: el Idempotent Receiver
 * (no reprocesar una orden ya recibida) y la explosión de BOM hacia el kardex
 * (consumo = cantidad de la receta × cantidad vendida).
 */
import { IngredientConsumption, SaleOrder, SaleOrderLine, SaleRecord } from './domain.js';
import { SaleTrayRepository, RecipeMappingRepository, InventoryRepository } from './repositories.js';
import { KardexService } from './kardex.service.js';
import { LoggerService } from './logger.js';
import { EXTERNAL_SALE_STATUS, SALE_LINE_MAPPING_TYPE } from './constants.js';
import type { ExternalSaleStatus } from './constants.js';
import { quantityFormat } from './utils/format.js';

/** Acumulador de resultados de una corrida de sincronización. */
export class SyncRunSummary {
  newOrders = 0;
  duplicates = 0;
  partials = 0;
  omitted = 0;
  units = 0;

  /** Texto de resumen para la consola, idéntico al del prototipo evaluado. */
  toLogText(quantityText: string): string {
    return (
      `nuevas: ${this.newOrders}, duplicadas evitadas: ${this.duplicates}, ` +
      `parciales: ${this.partials}, omitidas: ${this.omitted}, ` +
      `unidades descontadas: ${quantityText}`
    );
  }
}

/** Resultado de explotar la receta de una línea de venta. */
interface LineExplosionResult {
  applied: boolean;
  units: number;
}

export class ExternalSalesService {
  constructor(
    private readonly tray: SaleTrayRepository,
    private readonly mappings: RecipeMappingRepository,
    private readonly inventory: InventoryRepository,
    private readonly kardex: KardexService,
    private readonly logger: LoggerService,
  ) {}

  /**
   * Procesa una orden de Odoo aplicando el patrón Idempotent Receiver.
   *
   * ORDEN DE LAS VALIDACIONES (importante):
   *   1. Se verifica si el identificador externo ya está en la bandeja.
   *      · Si existe → la orden se omite por completo: "Duplicado evitado".
   *   2. Solo si la orden es nueva se explota el BOM y se descuenta inventario.
   *   3. La orden se guarda en la bandeja únicamente después de procesarse,
   *      para que una orden fallida no quede marcada como recibida.
   */
  processOrder(order: SaleOrder, summary: SyncRunSummary): void {
    const externalId = order.externalId;

    /* ====================================================================
     * VALIDACIÓN DE IDEMPOTENCIA (Idempotent Receiver)
     * --------------------------------------------------------------------
     * Barrera que impide descontar dos veces el mismo inventario cuando
     * Odoo devuelve una orden ya recibida (solapamiento de ventanas de
     * sincronización o reintentos de red).
     * ================================================================== */
    const alreadyProcessed = this.tray.findByExternalId(externalId);

    if (alreadyProcessed) {
      summary.duplicates += 1;
      this.tray.registerDuplicateAvoided();
      this.logger.warning(
        `Duplicado evitado: la orden ${externalId} ya existe en bandejaVentas. ` +
          `No se vuelve a descontar inventario (idempotencia).`,
      );
      return;
    }

    const lines = Array.isArray(order.lines) ? order.lines : [];

    if (lines.length === 0) {
      this.logger.warning(`La orden ${externalId} llegó sin líneas de producto y se omite.`);
      summary.omitted += 1;
      return;
    }

    this.logger.info(`Orden nueva recibida: ${externalId} (${lines.length} línea(s) de venta).`);

    let appliedLines = 0;

    // ------------------------------------------------------------------
    // Explosión de la receta para cada línea de la orden
    // ------------------------------------------------------------------
    for (const line of lines) {
      const result = this.explodeLine(line, externalId);
      if (result.applied) {
        appliedLines += 1;
        summary.units += result.units;
      }
    }

    // ------------------------------------------------------------------
    // Estado final de la orden y registro en la bandeja
    // ------------------------------------------------------------------
    let status: ExternalSaleStatus;
    if (appliedLines === lines.length) {
      status = EXTERNAL_SALE_STATUS.PROCESSED;
      summary.newOrders += 1;
      this.logger.success(
        `Orden ${externalId} procesada correctamente: ${appliedLines} línea(s) aplicadas al kardex.`,
      );
    } else if (appliedLines === 0) {
      status = EXTERNAL_SALE_STATUS.OMITTED;
      summary.omitted += 1;
      this.logger.error(
        `Orden ${externalId} omitida: ninguna de sus líneas tiene mapeo válido en mapeoBOM.`,
      );
    } else {
      status = EXTERNAL_SALE_STATUS.PARTIAL;
      summary.partials += 1;
      this.logger.warning(
        `Orden ${externalId} procesada parcialmente: ${appliedLines} de ${lines.length} línea(s) aplicadas.`,
      );
    }

    // La orden se marca como recibida recién ahora, cuando ya fue evaluada.
    this.tray.save(new SaleRecord(externalId, status, lines.length, new Date()));
  }

  /**
   * EXPLOSIÓN DE RECETA (BOM)
   * -------------------------
   * Calcula y aplica el consumo real de una línea de venta sobre el kardex.
   * Regla: consumo = cantidad de la receta × cantidad vendida.
   *   Hamburguesa ×2 → Pan 2, Carne 2, Queso 2.
   * Si el producto no está mapeado, no se modifica el inventario y el evento
   * se registra como advertencia para la revisión manual posterior.
   */
  private explodeLine(line: SaleOrderLine, externalId: string): LineExplosionResult {
    const mapping = this.mappings.findByProductId(line.productId);
    const context = `${line.productName} · orden ${externalId}`;

    if (!mapping) {
      this.logger.warning(
        `Producto no mapeado: "${line.productName}" (product_id ${line.productId}) no existe en mapeoBOM. ` +
          `La línea de la orden ${externalId} se omite y el inventario no se modifica.`,
      );
      return { applied: false, units: 0 };
    }

    if (mapping.type === SALE_LINE_MAPPING_TYPE.BOM) {
      const consumptions: IngredientConsumption[] = mapping.components.map((component) => ({
        itemId: component.itemId,
        quantity: component.quantity * line.quantity,
      }));

      let units = 0;
      for (const consumption of consumptions) {
        if (this.kardex.discount(consumption.itemId, consumption.quantity, context)) {
          units += consumption.quantity;
        }
      }

      const detail = consumptions
        .map((consumption) => `${this.ingredientLabel(consumption.itemId)} ${quantityFormat.format(consumption.quantity)}`)
        .join(', ');

      this.logger.info(
        `Explosión BOM · ${line.productName} ×${quantityFormat.format(line.quantity)} → ${detail}.`,
      );
      return { applied: true, units };
    }

    // Inventario directo: el producto vendido es también el artículo del kardex.
    const discounted = this.kardex.discount(mapping.directItemId ?? '', line.quantity, context);
    if (discounted) {
      this.logger.info(
        `Inventario directo · ${line.productName} ×${quantityFormat.format(line.quantity)}: se descontó del kardex sin explosión de BOM.`,
      );
      return { applied: true, units: line.quantity };
    }

    return { applied: false, units: 0 };
  }

  /** Nombre visible del ingrediente, con fallback al id interno. */
  private ingredientLabel(itemId: string): string {
    return this.inventory.findById(itemId)?.name ?? itemId;
  }
}
