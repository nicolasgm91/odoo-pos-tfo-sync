/**
 * Servicio del kardex: descuento de ingredientes y alertas de stock.
 * En el backend real esta responsabilidad la comparten `inventario.js` y el
 * posteaje al Kardex con costo promedio; acá se encapsula como clase con un
 * único punto de mutación del inventario.
 */
import { InventoryRepository } from './repositories.js';
import { LoggerService } from './logger.js';
import { quantityFormat } from './utils/format.js';

export class KardexService {
  /** Ids con cambios en la última corrida (para resaltarlos en la interfaz). */
  readonly movedIngredients = new Set<string>();

  constructor(
    private readonly inventory: InventoryRepository,
    private readonly logger: LoggerService,
  ) {}

  /** Limpia el resaltado de la corrida anterior. */
  clearMovedIngredients(): void {
    this.movedIngredients.clear();
  }

  /**
   * Descuenta una cantidad de un ingrediente del kardex.
   *
   * Decisión de diseño del prototipo: si el stock no alcanza, se ajusta a 0 y
   * se registra una advertencia (el sistema real rechaza o marca la línea).
   *
   * @returns true si el ingrediente existía y se descontó.
   */
  discount(itemId: string, quantity: number, context: string): boolean {
    const ingredient = this.inventory.findById(itemId);

    if (!ingredient) {
      this.logger.error(
        `Inconsistencia de kardex: el BOM referencia "${itemId}", que no existe. (${context})`,
      );
      return false;
    }

    const previousQuantity = ingredient.quantity;
    const remaining = previousQuantity - quantity;

    if (remaining < 0) {
      ingredient.quantity = 0;
      this.logger.warning(
        `Stock insuficiente de ${ingredient.name}: se requerían ${quantityFormat.format(quantity)} y había ${quantityFormat.format(previousQuantity)}. Se ajustó a 0. (${context})`,
      );
    } else {
      // Redondeo a 3 decimales para evitar errores de punto flotante.
      ingredient.quantity = Number(remaining.toFixed(3));
    }

    this.movedIngredients.add(ingredient.id);

    // Aviso preventivo cuando el ingrediente queda en o por debajo del mínimo.
    if (ingredient.quantity <= ingredient.stockMinimum) {
      this.logger.warning(
        `Stock bajo de ${ingredient.name}: quedan ${quantityFormat.format(ingredient.quantity)} ${ingredient.unit}(s) disponibles.`,
      );
    }

    return true;
  }
}
