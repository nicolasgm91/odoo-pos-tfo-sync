# Manual técnico — Middleware de Integración Odoo POS → App TFO

Manual técnico del prototipo funcional: instalación, arquitectura, estructura de carpetas, listados de código clave y límites de la simulación.

## 1. Instalación y ejecución

El despliegue es inmediato y no requiere servidor, Node.js, base de datos ni conexión a internet:

1. Clonar o descargar este repositorio.
2. Abrir `index.html` con doble clic: el panel se abre y ejecuta en el navegador predeterminado.
3. Opcional — regenerar el bundle tras modificar el código fuente: `node scripts/build-oop.mjs` (requiere TypeScript; el script lo localiza en `node_modules` local o lo resuelve desde un entorno de desarrollo).

El bundle `app.js` se compila con tipado estricto (`--strict`) y se empaqueta en un único archivo ejecutable sin módulos ES, porque el protocolo `file://` bloquea los imports de módulos.

## 2. Estructura del repositorio

```
odoo-pos-tfo-sync/
├─ index.html              Maquetación del panel (idéntica a la actividad 4)
├─ styles.css              Estilos propios
├─ app.js                  Bundle compilado (generado; no editar a mano)
├─ vendor/                 Bootstrap 5.3.3 (MIT) y fuentes Outfit / JetBrains Mono (OFL 1.1)
├─ scripts/build-oop.mjs   Compilación y empaquetado offline
├─ src/                    Módulos TypeScript del motor
└─ docs/                   Formulación del proyecto, manuales y capturas
```

## 3. Arquitectura del motor

La arquitectura aplica los principios de la arquitectura hexagonal (Cockburn, 2005): un núcleo agnóstico con las reglas de negocio, aislado de la capa de transporte (adaptador de Odoo) y de la capa de presentación (presentador del DOM). El núcleo no conoce el DOM: puede ejecutarse y verificarse sin interfaz.

| Módulo TypeScript | Clase principal | Responsabilidad |
| --- | --- | --- |
| `src/constants.ts` | Constantes `Object.freeze` | Estados, tipos de mapeo y tipos de log |
| `src/domain.ts` | `InventoryItem`, `SaleOrder`, `SaleRecord`, `RecipeMapping` | Modelo de dominio con estado y comportamiento |
| `src/logger.ts` | `LoggerService` | Trazabilidad de eventos |
| `src/repositories.ts` | `InventoryRepository`, `RecipeMappingRepository`, `SaleTrayRepository` | Acceso a datos en memoria (kardex, mapeo BOM, bandeja) |
| `src/utils/format.ts` | Utilidades compartidas | Formato numérico y escape HTML |
| `src/odoo.adapter.ts` | `OdooPosAdapter` | Transporte + capa anticorrupción |
| `src/kardex.service.ts` | `KardexService` | Descuento de inventario y alertas |
| `src/external-sales.service.ts` | `ExternalSalesService` | Idempotencia, explosión de BOM y estados de orden |
| `src/sync.engine.ts` | `SyncEngine` | Orquestación de la corrida con lock de sincronización |
| `src/dashboard.presenter.ts` | `DashboardPresenter` | Proyección del estado en el DOM |
| `src/app.ts` | `Application` | Raíz de composición (inyección de dependencias) |

Convenciones: identificadores en inglés, comentarios y mensajes de usuario en español, constantes con `Object.freeze`, `for...of` sobre `forEach`, y un único punto de mutación del inventario.

Los cuatro pilares del paradigma quedan materializados así: el **encapsulamiento** en los modificadores `private` y `readonly` de los servicios y repositorios, con un único punto de mutación del inventario (`KardexService.discount`); la **abstracción** en el aislamiento de la capa de transporte (`OdooPosAdapter`), que convierte el payload crudo de Odoo en objetos de dominio en un único punto; y la **herencia y el polimorfismo** en la jerarquía de clases de dominio y en la posibilidad de sustituir el adaptador mock por un adaptador real de la API de Odoo sin modificar el núcleo.

## 4. Listados de código clave

### 4.1 Constantes de dominio con `Object.freeze` (src/constants.ts)

```ts
export const EXTERNAL_SALE_STATUS = Object.freeze({
  PROCESSED: 'PROCESADO',
  PARTIAL: 'PARCIAL',
  OMITTED: 'OMITIDO',
} as const);

export const SALE_LINE_MAPPING_TYPE = Object.freeze({
  BOM: 'BOM',
  DIRECT: 'DIRECTO',
} as const);
```

### 4.2 Modelo de dominio: la orden de venta como clase (src/domain.ts)

```ts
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

export class SaleRecord {
  constructor(
    readonly externalId: string,
    readonly status: ExternalSaleStatus,
    readonly lineCount: number,
    readonly processedAt: Date,
  ) {}
}
```

### 4.3 Repositorio de la bandeja: barrera de idempotencia (src/repositories.ts)

```ts
export class SaleTrayRepository {
  private records: SaleRecord[] = [];
  private duplicatesAvoided = 0;

  /** Barrera de idempotencia: busca un registro previo por identificador externo. */
  findByExternalId(externalId: string): SaleRecord | undefined {
    return this.records.find((record) => record.externalId === externalId);
  }

  /** Registra la orden como evaluada (se invoca solo después de procesarla). */
  save(record: SaleRecord): void {
    this.records.push(record);
  }
}
```

Los repositorios del kardex (`InventoryRepository`) y del mapeo de recetas (`RecipeMappingRepository`) comparten este mismo archivo, cada uno con su `seed()` de estado inicial.

### 4.4 Adaptador de Odoo: transporte y capa anticorrupción (src/odoo.adapter.ts)

```ts
export class OdooPosAdapter {
  fetchPaidOrders(): Promise<SaleOrder[]> {
    return new Promise((resolve) => {
      setTimeout(() => {
        const response = this.buildJson2Response();
        const orders = response.result.orders.map(
          (dto) =>
            new SaleOrder(
              dto.odoo_order_id,
              dto.pos_reference,
              dto.state,
              dto.date_order,
              (dto.productos ?? []).map(
                (line) => new SaleOrderLine(line.product_id, line.producto, line.cantidad),
              ),
            ),
        );
        resolve(orders);
      }, SIMULATED_LATENCY_MS);
    });
  }
}
```

### 4.5 Servicio de ventas externas: Idempotent Receiver y estados (src/external-sales.service.ts)

```ts
constructor(
  private readonly tray: SaleTrayRepository,
  private readonly mappings: RecipeMappingRepository,
  private readonly inventory: InventoryRepository,
  private readonly kardex: KardexService,
  private readonly logger: LoggerService,
) {}
```

```ts
processOrder(order: SaleOrder, summary: SyncRunSummary): void {
  const externalId = order.externalId;

  // VALIDACIÓN DE IDEMPOTENCIA (Idempotent Receiver)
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

  let appliedLines = 0;
  for (const line of lines) {
    const result = this.explodeLine(line, externalId);
    if (result.applied) {
      appliedLines += 1;
      summary.units += result.units;
    }
  }

  const status = appliedLines === lines.length
    ? EXTERNAL_SALE_STATUS.PROCESSED
    : appliedLines === 0
      ? EXTERNAL_SALE_STATUS.OMITTED
      : EXTERNAL_SALE_STATUS.PARTIAL;

  // La orden se marca como recibida recién ahora, cuando ya fue evaluada.
  this.tray.save(new SaleRecord(externalId, status, lines.length, new Date()));
}
```

### 4.6 Explosión de recetas: consumo = receta × cantidad vendida (método privado del service)

```ts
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

    this.logger.info(
      `Explosión BOM · ${line.productName} ×${quantityFormat.format(line.quantity)} → ${detail}.`,
    );
    return { applied: true, units };
  }

  // Inventario directo: el producto vendido es también el artículo del kardex.
  const discounted = this.kardex.discount(mapping.directItemId ?? '', line.quantity, context);
  return { applied: discounted, units: discounted ? line.quantity : 0 };
}
```

### 4.7 Punto único de mutación del inventario (src/kardex.service.ts)

```ts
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
      `Stock insuficiente de ${ingredient.name}: se requerían ${quantityFormat.format(quantity)} ` +
        `y había ${quantityFormat.format(previousQuantity)}. Se ajustó a 0. (${context})`,
    );
  } else {
    // Redondeo a 3 decimales para evitar errores de punto flotante.
    ingredient.quantity = Number(remaining.toFixed(3));
  }
  this.movedIngredients.add(ingredient.id);
  return true;
}
```

### 4.8 Motor de sincronización: lock, consulta y resumen (src/sync.engine.ts)

```ts
async run(): Promise<void> {
  // Guarda de concurrencia: equivale al lock del backend real (HTTP 409).
  if (this.busy) {
    this.logger.warning(
      'Sincronización en curso: se rechaza la nueva ejecución para no duplicar consumos.',
    );
    this.onOrderProcessed?.();
    return;
  }

  this.busy = true;
  this.waitingForOdoo = true;
  this.kardex.clearMovedIngredients();
  this.onSyncStateChange?.(true);

  try {
    const orders = await this.odoo.fetchPaidOrders();
    this.logger.info(`Odoo respondió con ${orders.length} orden(es) en estado pagado.`);
    this.waitingForOdoo = false;

    for (const order of orders) {
      this.salesService.processOrder(order, summary);
      this.onOrderProcessed?.();
    }
    this.lastSyncAt = new Date();
    // ... resumen final de la corrida (nuevas, duplicadas, parciales, omitidas)
  } finally {
    this.busy = false;
    this.waitingForOdoo = false;
    this.onSyncStateChange?.(false);
    this.onRunFinished?.();
  }
}
```

### 4.9 Raíz de composición con inyección de dependencias (src/app.ts)

```ts
constructor() {
  this.kardex = new KardexService(this.inventory, this.logger);
  this.salesService = new ExternalSalesService(
    this.tray, this.mappings, this.inventory, this.kardex, this.logger,
  );
  this.engine = new SyncEngine(this.odoo, this.salesService, this.kardex, this.logger);
  this.presenter = new DashboardPresenter(
    this.inventory, this.mappings, this.tray, this.logger, this.kardex, this.engine,
  );
}
```

## 5. Límites de la simulación

| Aspecto | Prototipo | Sistema real |
| --- | --- | --- |
| Transporte a Odoo | Mock estático con latencia simulada (2700 ms) | API `/json/2` con API key como bearer |
| Persistencia | Estado en memoria (recargar la página restaura el kardex) | MySQL con transacciones atómicas |
| Idempotencia | Verificación en memoria por corrida | `odoo_order_id` único en `venta_externa` entre instancias |
| Lock de sincronización | Variable lógica en memoria | `GET_LOCK` de MySQL |
| Devoluciones (qty negativa) | No simulado: fuera del alcance del prototipo | Movimiento de entrada al kardex en `external-sales` |
| Día de negocio (corrimiento -8 h) | No simulado | `computeBusinessDate` en `features/shared/business-day.js` |

## Referencias

- Cockburn, A. (2005). *Hexagonal architecture*. https://alistair.cockburn.us/hexagonal-architecture/
- Hohpe, G., & Woolf, B. (2004). *Idempotent Receiver*. Enterprise Integration Patterns. https://www.enterpriseintegrationpatterns.com/patterns/messaging/IdempotentReceiver.html
- Microsoft. (2026). *The TypeScript Handbook*. https://www.typescriptlang.org/docs/handbook/
- Odoo S.A. (2026). *External API Documentation (v19.0)*. https://www.odoo.com/documentation/19.0/developer/reference/external_api.html
