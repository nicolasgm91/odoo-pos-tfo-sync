/**
 * Repositorios en memoria del middleware.
 * Fusiona el acceso a los tres almacenes del prototipo (kardex, mapeo de
 * recetas y bandeja de ventas). Espeja la capa repository del backend real:
 * única responsable del acceso a los datos; la lógica de negocio vive en los
 * servicios. En el prototipo el almacenamiento es memoria; en producción es
 * MySQL, y la interfaz pública de estas clases permite sustituirlas sin
 * tocar el service.
 */
import { InventoryItem, RecipeMapping, BomComponent, SaleRecord } from './domain.js';
import { SALE_LINE_MAPPING_TYPE } from './constants.js';

/** Acceso al kardex (inventario de App TFO). */
export class InventoryRepository {
  private items: InventoryItem[] = [];

  /** Carga el estado semilla del kardex. */
  seed(): void {
    this.items = [
      new InventoryItem('pan', 'Pan', 'unidad', 40, 10, 40),
      new InventoryItem('carne', 'Carne', 'porción', 35, 12, 35),
      new InventoryItem('queso', 'Queso', 'lámina', 30, 10, 30),
      new InventoryItem('papa', 'Papa', 'porción', 60, 15, 60),
      new InventoryItem('gaseosa', 'Gaseosa 500 ml', 'botella', 24, 8, 24),
    ];
  }

  all(): readonly InventoryItem[] {
    return this.items;
  }

  findById(itemId: string): InventoryItem | undefined {
    return this.items.find((item) => item.id === itemId);
  }

  /** Total de unidades disponibles (indicador del panel). */
  totalQuantity(): number {
    return this.items.reduce((total, item) => total + item.quantity, 0);
  }
}

/** Acceso al mapeo de recetas (BOM): producto Odoo → insumos del kardex. */
export class RecipeMappingRepository {
  /** La clave es el productId externo de Odoo, nunca el nombre del producto. */
  private mappings = new Map<number, RecipeMapping>();

  /** Carga el estado semilla del mapeo. */
  seed(): void {
    this.mappings = new Map<number, RecipeMapping>([
      [
        101,
        new RecipeMapping(101, 'Hamburguesa', SALE_LINE_MAPPING_TYPE.BOM, [
          new BomComponent('pan', 1),
          new BomComponent('carne', 1),
          new BomComponent('queso', 1),
        ]),
      ],
      [
        102,
        new RecipeMapping(102, 'Hamburguesa Doble', SALE_LINE_MAPPING_TYPE.BOM, [
          new BomComponent('pan', 1),
          new BomComponent('carne', 2),
          new BomComponent('queso', 2),
        ]),
      ],
      [
        103,
        new RecipeMapping(103, 'Papas Fritas', SALE_LINE_MAPPING_TYPE.BOM, [new BomComponent('papa', 1)]),
      ],
      [
        104,
        // Artículo de inventario directo: no tiene receta, se descuenta a sí mismo.
        new RecipeMapping(104, 'Gaseosa 500 ml', SALE_LINE_MAPPING_TYPE.DIRECT, [], 'gaseosa'),
      ],
    ]);
  }

  findByProductId(productId: number): RecipeMapping | undefined {
    return this.mappings.get(productId);
  }

  /** Par clave-valor en orden de inserción, para el panel de mapeo. */
  entries(): Array<[number, RecipeMapping]> {
    return [...this.mappings.entries()];
  }

  count(): number {
    return this.mappings.size;
  }
}

/**
 * Acceso a la bandeja de ventas externas. Es la estructura que hace posible
 * el patrón Idempotent Receiver: si un identificador externo ya está acá, la
 * orden se omite en la siguiente sincronización. Espeja la tabla
 * `venta_externa` del backend real.
 */
export class SaleTrayRepository {
  private records: SaleRecord[] = [];

  /** Contador acumulado de órdenes descartadas por idempotencia. */
  private duplicatesAvoided = 0;

  seed(): void {
    this.records = [];
    this.duplicatesAvoided = 0;
  }

  /** Barrera de idempotencia: busca un registro previo por identificador externo. */
  findByExternalId(externalId: string): SaleRecord | undefined {
    return this.records.find((record) => record.externalId === externalId);
  }

  /** Registra la orden como evaluada (se invoca solo después de procesarla). */
  save(record: SaleRecord): void {
    this.records.push(record);
  }

  all(): readonly SaleRecord[] {
    return this.records;
  }

  count(): number {
    return this.records.length;
  }

  /** Registra un duplicado evitado para el indicador del panel. */
  registerDuplicateAvoided(): void {
    this.duplicatesAvoided += 1;
  }

  get duplicatesAvoidedCount(): number {
    return this.duplicatesAvoided;
  }
}
