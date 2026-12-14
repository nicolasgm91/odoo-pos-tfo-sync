/* ============================================================================
 * MIDDLEWARE DE INTEGRACIÓN ODOO POS → APP TFO — versión OOP (TypeScript)
 * Compilado por scripts/build-oop.mjs desde src/. No editar a mano.
 * Arquitectura: repositorios en memoria + servicios + motor de sincronización,
 * espejando las capas feature-based del backend real (external-sales).
 * ========================================================================== */
/**
 * Constantes del prototipo OOP.
 * Espeja `src/constants/` del backend real: sin strings mágicos y con
 * `Object.freeze` para garantizar inmutabilidad en tiempo de ejecución.
 */
/** Tipos de evento del sistema: definen el color y la etiqueta de cada entrada de la consola. */
const LOG_TYPE = Object.freeze({
    SUCCESS: 'exito',
    WARNING: 'advertencia',
    ERROR: 'error',
    INFO: 'info',
});
/** Estados posibles de una orden en la bandeja (espejo de `external-sale-status.js`). */
const EXTERNAL_SALE_STATUS = Object.freeze({
    PROCESSED: 'PROCESADO',
    PARTIAL: 'PARCIAL',
    OMITTED: 'OMITIDO',
});
/** Tipos de mapeo de producto: receta compuesta (BOM) o artículo de inventario directo. */
const SALE_LINE_MAPPING_TYPE = Object.freeze({
    BOM: 'BOM',
    DIRECT: 'DIRECTO',
});
/**
 * Latencia simulada de la llamada a Odoo (en milisegundos).
 * Se deja deliberadamente alta para que la interfaz muestre el estado
 * "Sincronizando…" y la demo sea observable durante la defensa.
 * Es el único valor que hay que tocar para acelerar o frenar la simulación.
 */
const SIMULATED_LATENCY_MS = 2700;
/** Límite defensivo de entradas renderizadas en la consola de logs. */
const LOG_RENDER_LIMIT = 300;

/** Ingrediente controlado en el kardex de App TFO. */
class InventoryItem {
    constructor(
    /** Identificador interno del ingrediente (clave del kardex). */
    id, 
    /** Nombre visible en la interfaz. */
    name, 
    /** Unidad de medida del stock. */
    unit, 
    /** Cantidad disponible actual. */
    quantity, 
    /** Umbral de stock bajo para las alertas. */
    stockMinimum, 
    /** Stock inicial, base de la barra de nivel. */
    initialStock) {
        this.id = id;
        this.name = name;
        this.unit = unit;
        this.quantity = quantity;
        this.stockMinimum = stockMinimum;
        this.initialStock = initialStock;
    }
}
/** Componente de una receta: cuántas unidades de un insumo consume por unidad vendida. */
class BomComponent {
    constructor(itemId, quantity) {
        this.itemId = itemId;
        this.quantity = quantity;
    }
}
/**
 * Mapeo de un producto vendido en Odoo hacia el inventario de App TFO.
 * La clave es el `productId` externo de Odoo, NO el nombre: así un cambio de
 * nombre o de idioma en el POS no rompe el consumo de inventario. El nombre
 * se guarda en `productLabel` solo como etiqueta para la interfaz y los logs.
 */
class RecipeMapping {
    constructor(productId, productLabel, type, 
    /** Componentes del BOM (solo cuando `type` es BOM). */
    components = [], 
    /** Ingrediente descontado 1 a 1 (solo cuando `type` es DIRECT). */
    directItemId) {
        this.productId = productId;
        this.productLabel = productLabel;
        this.type = type;
        this.components = components;
        this.directItemId = directItemId;
    }
}
/** Línea de venta de una orden de Odoo POS. */
class SaleOrderLine {
    constructor(productId, productName, quantity) {
        this.productId = productId;
        this.productName = productName;
        this.quantity = quantity;
    }
}
/** Orden pagada extraída de Odoo POS (payload ya normalizado por el adaptador). */
class SaleOrder {
    constructor(
    /** Identificador único de la orden en Odoo (base de la idempotencia). */
    externalId, posReference, state, orderDate, lines) {
        this.externalId = externalId;
        this.posReference = posReference;
        this.state = state;
        this.orderDate = orderDate;
        this.lines = lines;
    }
}
/** Registro de una orden ya evaluada, guardado en la bandeja de ventas. */
class SaleRecord {
    constructor(externalId, status, lineCount, processedAt) {
        this.externalId = externalId;
        this.status = status;
        this.lineCount = lineCount;
        this.processedAt = processedAt;
    }
}
/** Entrada del historial de eventos del sistema. */
class LogEntry {
    constructor(type, message, timestamp) {
        this.type = type;
        this.message = message;
        this.timestamp = timestamp;
    }
}

/**
 * Registro de eventos del middleware (consola de logs).
 * Espeja el patrón del backend real: toda acción relevante deja
 * trazabilidad consultable por la interfaz de supervisión.
 */
class LoggerService {
    constructor() {
        /** Historial cronológico en memoria. */
        this.entries = [];
    }
    /** Agrega un evento al historial. */
    push(type, message) {
        this.entries.push(new LogEntry(type, message, new Date()));
    }
    info(message) {
        this.push(LOG_TYPE.INFO, message);
    }
    success(message) {
        this.push(LOG_TYPE.SUCCESS, message);
    }
    warning(message) {
        this.push(LOG_TYPE.WARNING, message);
    }
    error(message) {
        this.push(LOG_TYPE.ERROR, message);
    }
    /** Historial completo (solo lectura para el presentador). */
    all() {
        return this.entries;
    }
    /** Cantidad total de eventos registrados (contador del encabezado). */
    count() {
        return this.entries.length;
    }
    /** Vacía el historial (solo el reinicio de la demo lo invoca). */
    clear() {
        this.entries.length = 0;
    }
}

/**
 * Repositorios en memoria del middleware.
 * Fusiona el acceso a los tres almacenes del prototipo (kardex, mapeo de
 * recetas y bandeja de ventas). Espeja la capa repository del backend real:
 * única responsable del acceso a los datos; la lógica de negocio vive en los
 * servicios. En el prototipo el almacenamiento es memoria; en producción es
 * MySQL, y la interfaz pública de estas clases permite sustituirlas sin
 * tocar el service.
 */
/** Acceso al kardex (inventario de App TFO). */
class InventoryRepository {
    constructor() {
        this.items = [];
    }
    /** Carga el estado semilla del kardex. */
    seed() {
        this.items = [
            new InventoryItem('pan', 'Pan', 'unidad', 40, 10, 40),
            new InventoryItem('carne', 'Carne', 'porción', 35, 12, 35),
            new InventoryItem('queso', 'Queso', 'lámina', 30, 10, 30),
            new InventoryItem('papa', 'Papa', 'porción', 60, 15, 60),
            new InventoryItem('gaseosa', 'Gaseosa 500 ml', 'botella', 24, 8, 24),
        ];
    }
    all() {
        return this.items;
    }
    findById(itemId) {
        return this.items.find((item) => item.id === itemId);
    }
    /** Total de unidades disponibles (indicador del panel). */
    totalQuantity() {
        return this.items.reduce((total, item) => total + item.quantity, 0);
    }
}
/** Acceso al mapeo de recetas (BOM): producto Odoo → insumos del kardex. */
class RecipeMappingRepository {
    constructor() {
        /** La clave es el productId externo de Odoo, nunca el nombre del producto. */
        this.mappings = new Map();
    }
    /** Carga el estado semilla del mapeo. */
    seed() {
        this.mappings = new Map([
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
    findByProductId(productId) {
        return this.mappings.get(productId);
    }
    /** Par clave-valor en orden de inserción, para el panel de mapeo. */
    entries() {
        return [...this.mappings.entries()];
    }
    count() {
        return this.mappings.size;
    }
}
/**
 * Acceso a la bandeja de ventas externas. Es la estructura que hace posible
 * el patrón Idempotent Receiver: si un identificador externo ya está acá, la
 * orden se omite en la siguiente sincronización. Espeja la tabla
 * `venta_externa` del backend real.
 */
class SaleTrayRepository {
    constructor() {
        this.records = [];
        /** Contador acumulado de órdenes descartadas por idempotencia. */
        this.duplicatesAvoided = 0;
    }
    seed() {
        this.records = [];
        this.duplicatesAvoided = 0;
    }
    /** Barrera de idempotencia: busca un registro previo por identificador externo. */
    findByExternalId(externalId) {
        return this.records.find((record) => record.externalId === externalId);
    }
    /** Registra la orden como evaluada (se invoca solo después de procesarla). */
    save(record) {
        this.records.push(record);
    }
    all() {
        return this.records;
    }
    count() {
        return this.records.length;
    }
    /** Registra un duplicado evitado para el indicador del panel. */
    registerDuplicateAvoided() {
        this.duplicatesAvoided += 1;
    }
    get duplicatesAvoidedCount() {
        return this.duplicatesAvoided;
    }
}

/**
 * Utilidades compartidas de formato y escape.
 * Espeja `src/utils/` del backend real: un único lugar para los helpers que
 * usan varias capas, evitando duplicación entre módulos.
 */
/** Formatea cantidades con separador de miles local y hasta 2 decimales. */
const quantityFormat = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
/** Escapa texto antes de insertarlo como HTML (buena práctica contra XSS). */
function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => {
        const entities = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        };
        return entities[character] ?? character;
    });
}
/** Devuelve la hora en formato HH:MM:SS para la consola. */
function formatTime(date) {
    return date.toLocaleTimeString('es-AR', { hour12: false });
}
/** Devuelve fecha y hora legibles para el encabezado. */
function formatDateTime(date) {
    return date.toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    });
}

/**
 * Adaptador de Odoo POS.
 * Espeja `src/integrations/odoo/` del backend real: aísla la capa de
 * transporte del núcleo agnóstico (arquitectura hexagonal). En producción
 * esta clase consulta el endpoint `/json/2` con una API key como bearer;
 * en el prototipo resuelve con un mock estático y latencia artificial para
 * que la interfaz muestre el estado "sincronizando".
 */
/** Órdenes que devuelve el mock en cada consulta (siempre las mismas). */
const ODOO_ORDERS_MOCK = [
    {
        odoo_order_id: 'POS/2026/1001',
        pos_reference: 'Ticket A-1001',
        state: 'paid',
        date_order: '2026-11-08 09:42:00',
        productos: [
            { product_id: 101, producto: 'Hamburguesa', cantidad: 2 },
            { product_id: 104, producto: 'Gaseosa 500 ml', cantidad: 2 },
        ],
    },
    {
        odoo_order_id: 'POS/2026/1002',
        pos_reference: 'Ticket A-1002',
        state: 'paid',
        date_order: '2026-11-08 10:05:00',
        productos: [
            { product_id: 102, producto: 'Hamburguesa Doble', cantidad: 1 },
            { product_id: 103, producto: 'Papas Fritas', cantidad: 3 },
        ],
    },
    {
        odoo_order_id: 'POS/2026/1003',
        pos_reference: 'Ticket A-1003',
        state: 'paid',
        date_order: '2026-11-08 10:18:00',
        productos: [
            // Producto sin mapeo: sirve para demostrar el registro de advertencias.
            { product_id: 199, producto: 'Pizza Pepperoni', cantidad: 1 },
        ],
    },
];
class OdooPosAdapter {
    /** Clona en profundidad un objeto serializable (compatible con navegadores modernos). */
    static clone(value) {
        return typeof structuredClone === 'function'
            ? structuredClone(value)
            : JSON.parse(JSON.stringify(value));
    }
    /** Respuesta simulada del endpoint `/json/2`, en formato JSON-2 nativo. */
    buildJson2Response() {
        return {
            jsonrpc: '2.0',
            id: null,
            result: {
                count: ODOO_ORDERS_MOCK.length,
                orders: OdooPosAdapter.clone(ODOO_ORDERS_MOCK),
            },
        };
    }
    /**
     * Consulta las órdenes pagadas de Odoo POS.
     * Implementa una capa anticorrupción: convierte el payload crudo de Odoo
     * (snake_case, formato de la API externa) en objetos de dominio, de modo
     * que el núcleo nunca depende del formato del ERP.
     */
    fetchPaidOrders() {
        return new Promise((resolve) => {
            setTimeout(() => {
                const response = this.buildJson2Response();
                const orders = response.result.orders.map((dto) => new SaleOrder(dto.odoo_order_id, dto.pos_reference, dto.state, dto.date_order, (dto.productos ?? []).map((line) => new SaleOrderLine(line.product_id, line.producto, line.cantidad))));
                resolve(orders);
            }, SIMULATED_LATENCY_MS);
        });
    }
}

class KardexService {
    constructor(inventory, logger) {
        this.inventory = inventory;
        this.logger = logger;
        /** Ids con cambios en la última corrida (para resaltarlos en la interfaz). */
        this.movedIngredients = new Set();
    }
    /** Limpia el resaltado de la corrida anterior. */
    clearMovedIngredients() {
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
    discount(itemId, quantity, context) {
        const ingredient = this.inventory.findById(itemId);
        if (!ingredient) {
            this.logger.error(`Inconsistencia de kardex: el BOM referencia "${itemId}", que no existe. (${context})`);
            return false;
        }
        const previousQuantity = ingredient.quantity;
        const remaining = previousQuantity - quantity;
        if (remaining < 0) {
            ingredient.quantity = 0;
            this.logger.warning(`Stock insuficiente de ${ingredient.name}: se requerían ${quantityFormat.format(quantity)} y había ${quantityFormat.format(previousQuantity)}. Se ajustó a 0. (${context})`);
        }
        else {
            // Redondeo a 3 decimales para evitar errores de punto flotante.
            ingredient.quantity = Number(remaining.toFixed(3));
        }
        this.movedIngredients.add(ingredient.id);
        // Aviso preventivo cuando el ingrediente queda en o por debajo del mínimo.
        if (ingredient.quantity <= ingredient.stockMinimum) {
            this.logger.warning(`Stock bajo de ${ingredient.name}: quedan ${quantityFormat.format(ingredient.quantity)} ${ingredient.unit}(s) disponibles.`);
        }
        return true;
    }
}

/**
 * Servicio de ventas externas: procesamiento de órdenes con idempotencia y
 * explosión de recetas. Espeja `external-sales.service.js` del backend real.
 * Acá viven las dos reglas centrales del middleware: el Idempotent Receiver
 * (no reprocesar una orden ya recibida) y la explosión de BOM hacia el kardex
 * (consumo = cantidad de la receta × cantidad vendida).
 */
/** Acumulador de resultados de una corrida de sincronización. */
class SyncRunSummary {
    constructor() {
        this.newOrders = 0;
        this.duplicates = 0;
        this.partials = 0;
        this.omitted = 0;
        this.units = 0;
    }
    /** Texto de resumen para la consola, idéntico al del prototipo evaluado. */
    toLogText(quantityText) {
        return (`nuevas: ${this.newOrders}, duplicadas evitadas: ${this.duplicates}, ` +
            `parciales: ${this.partials}, omitidas: ${this.omitted}, ` +
            `unidades descontadas: ${quantityText}`);
    }
}
class ExternalSalesService {
    constructor(tray, mappings, inventory, kardex, logger) {
        this.tray = tray;
        this.mappings = mappings;
        this.inventory = inventory;
        this.kardex = kardex;
        this.logger = logger;
    }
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
    processOrder(order, summary) {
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
            this.logger.warning(`Duplicado evitado: la orden ${externalId} ya existe en bandejaVentas. ` +
                `No se vuelve a descontar inventario (idempotencia).`);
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
        let status;
        if (appliedLines === lines.length) {
            status = EXTERNAL_SALE_STATUS.PROCESSED;
            summary.newOrders += 1;
            this.logger.success(`Orden ${externalId} procesada correctamente: ${appliedLines} línea(s) aplicadas al kardex.`);
        }
        else if (appliedLines === 0) {
            status = EXTERNAL_SALE_STATUS.OMITTED;
            summary.omitted += 1;
            this.logger.error(`Orden ${externalId} omitida: ninguna de sus líneas tiene mapeo válido en mapeoBOM.`);
        }
        else {
            status = EXTERNAL_SALE_STATUS.PARTIAL;
            summary.partials += 1;
            this.logger.warning(`Orden ${externalId} procesada parcialmente: ${appliedLines} de ${lines.length} línea(s) aplicadas.`);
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
    explodeLine(line, externalId) {
        const mapping = this.mappings.findByProductId(line.productId);
        const context = `${line.productName} · orden ${externalId}`;
        if (!mapping) {
            this.logger.warning(`Producto no mapeado: "${line.productName}" (product_id ${line.productId}) no existe en mapeoBOM. ` +
                `La línea de la orden ${externalId} se omite y el inventario no se modifica.`);
            return { applied: false, units: 0 };
        }
        if (mapping.type === SALE_LINE_MAPPING_TYPE.BOM) {
            const consumptions = mapping.components.map((component) => ({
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
            this.logger.info(`Explosión BOM · ${line.productName} ×${quantityFormat.format(line.quantity)} → ${detail}.`);
            return { applied: true, units };
        }
        // Inventario directo: el producto vendido es también el artículo del kardex.
        const discounted = this.kardex.discount(mapping.directItemId ?? '', line.quantity, context);
        if (discounted) {
            this.logger.info(`Inventario directo · ${line.productName} ×${quantityFormat.format(line.quantity)}: se descontó del kardex sin explosión de BOM.`);
            return { applied: true, units: line.quantity };
        }
        return { applied: false, units: 0 };
    }
    /** Nombre visible del ingrediente, con fallback al id interno. */
    ingredientLabel(itemId) {
        return this.inventory.findById(itemId)?.name ?? itemId;
    }
}

class SyncEngine {
    constructor(odoo, salesService, kardex, logger) {
        this.odoo = odoo;
        this.salesService = salesService;
        this.kardex = kardex;
        this.logger = logger;
        /**
         * Lock lógico de sincronización: evita corridas solapadas (equivale al
         * `GET_LOCK` de MySQL del backend real, que serializa las corridas con un
         * HTTP 409 cuando está ocupado).
         */
        this.busy = false;
        this.waitingForOdoo = false;
        this.lastSyncAt = null;
        /** Callbacks que la capa de presentación registra para refrescar el DOM. */
        this.onSyncStateChange = null;
        this.onOrderProcessed = null;
        this.onRunFinished = null;
    }
    get isBusy() {
        return this.busy;
    }
    get isWaitingForOdoo() {
        return this.waitingForOdoo;
    }
    get lastSync() {
        return this.lastSyncAt;
    }
    /** Habilita el reinicio de estado (usado por "Reiniciar demo"). */
    resetRunState() {
        this.lastSyncAt = null;
    }
    /**
     * Ejecuta una sincronización manual contra Odoo.
     *
     * Flujo:
     *   1. Toma el lock para evitar corridas simultáneas.
     *   2. Consulta las órdenes al adaptador de Odoo.
     *   3. Procesa cada orden: idempotencia primero, luego explosión de BOM.
     *   4. Registra cada acción en los logs y notifica a la interfaz.
     */
    async run() {
        // Guarda de concurrencia: equivale al lock del backend real (HTTP 409).
        if (this.busy) {
            this.logger.warning('Sincronización en curso: se rechaza la nueva ejecución para no duplicar consumos.');
            this.onOrderProcessed?.();
            return;
        }
        this.busy = true;
        this.waitingForOdoo = true;
        this.kardex.clearMovedIngredients();
        this.onSyncStateChange?.(true);
        this.logger.info('Sincronización manual iniciada. Consultando Odoo POS (/json/2)…');
        this.onRunFinished?.();
        const summary = new SyncRunSummary();
        try {
            // 1. Consulta al adaptador de Odoo.
            const orders = await this.odoo.fetchPaidOrders();
            this.logger.info(`Odoo respondió con ${orders.length} orden(es) en estado pagado.`);
            // Ya hay datos: se apagan los skeletons y se muestra el procesamiento real.
            this.waitingForOdoo = false;
            // 2. Procesamiento secuencial de las órdenes.
            for (const order of orders) {
                this.salesService.processOrder(order, summary);
                // Refresco inmediato de la consola y la bandeja tras cada orden.
                this.onOrderProcessed?.();
            }
            this.lastSyncAt = new Date();
            // 3. Resumen final de la corrida.
            const summaryText = summary.toLogText(quantityFormat.format(summary.units));
            if (summary.newOrders === 0 && summary.duplicates > 0) {
                this.logger.warning(`Sincronización finalizada sin cambios de inventario · ${summaryText}.`);
            }
            else if (summary.omitted > 0 || summary.partials > 0) {
                this.logger.warning(`Sincronización finalizada con incidencias · ${summaryText}.`);
            }
            else {
                this.logger.success(`Sincronización finalizada correctamente · ${summaryText}.`);
            }
        }
        catch (error) {
            const message = error instanceof Error ? error.message : 'error desconocido';
            this.logger.error(`Fallo la sincronización: ${message}.`);
        }
        finally {
            this.busy = false;
            this.waitingForOdoo = false;
            this.onSyncStateChange?.(false);
            // Renderizado final: kardex, indicadores, bandeja y consola.
            this.onRunFinished?.();
        }
    }
}

/** Calcula la severidad con la que se pinta la fila del kardex. */
function stockSeverity(quantity, stockMinimum) {
    if (quantity <= 0) {
        return 'danger';
    }
    if (quantity <= stockMinimum) {
        return 'warn';
    }
    return 'ok';
}
class DashboardPresenter {
    constructor(inventory, mappings, tray, logger, kardex, engine) {
        this.inventory = inventory;
        this.mappings = mappings;
        this.tray = tray;
        this.logger = logger;
        this.kardex = kardex;
        this.engine = engine;
    }
    /** Habilita o deshabilita los controles mientras corre la sincronización. */
    setSyncState(active) {
        const syncButton = document.getElementById('btnSync');
        const resetButton = document.getElementById('btnReset');
        const spinner = document.getElementById('syncSpinner');
        const label = document.getElementById('syncLabel');
        if (!syncButton)
            return;
        syncButton.disabled = active;
        syncButton.setAttribute('aria-busy', String(active));
        if (resetButton)
            resetButton.disabled = active;
        if (spinner)
            spinner.classList.toggle('d-none', !active);
        if (label) {
            label.textContent = active ? 'Sincronizando…' : 'Ejecutar Sincronización Manual';
        }
    }
    /**
     * Marcado de una fila esqueleto del kardex (placeholder mientras se sincroniza).
     * Se arma con las mismas celdas que la fila real para conservar la grilla.
     */
    kardexSkeletonRow() {
        return `
      <tr class="skeleton-row" aria-hidden="true">
        <td>
          <span class="skeleton" style="width: 65%"></span>
          <span class="skeleton skeleton--sm" style="width: 40%"></span>
        </td>
        <td><span class="skeleton skeleton--pill"></span></td>
        <td class="text-end"><span class="skeleton" style="width: 26px; margin-left: auto"></span></td>
        <td class="text-end"><span class="skeleton" style="width: 38px; margin-left: auto"></span></td>
        <td><span class="skeleton skeleton--bar"></span></td>
      </tr>
    `;
    }
    /** Tres filas esqueleto para la bandeja de ventas mientras llega la respuesta. */
    traySkeletonRows() {
        return Array.from({ length: 3 }, () => `
        <tr class="skeleton-row" aria-hidden="true">
          <td><span class="skeleton" style="width: 112px"></span></td>
          <td><span class="skeleton skeleton--pill" style="width: 76px"></span></td>
          <td class="text-center"><span class="skeleton" style="width: 12px; margin: 0 auto"></span></td>
          <td class="text-end"><span class="skeleton" style="width: 50px; margin-left: auto"></span></td>
        </tr>
      `).join('');
    }
    /** Actualiza la tabla del kardex. */
    renderKardex() {
        const body = document.getElementById('kardexBody');
        if (!body)
            return;
        // Mientras se espera la respuesta de Odoo los valores todavía no son válidos:
        // se muestra un esqueleto con la misma cantidad de filas para no saltar de alto.
        if (this.engine.isWaitingForOdoo) {
            body.setAttribute('aria-busy', 'true');
            body.innerHTML = Array.from({ length: this.inventory.all().length || 5 }, () => this.kardexSkeletonRow()).join('');
            return;
        }
        body.setAttribute('aria-busy', 'false');
        body.innerHTML = this.inventory
            .all()
            .map((item) => this.kardexRowHtml(item))
            .join('');
    }
    kardexRowHtml(item) {
        const ratio = item.initialStock > 0 ? item.quantity / item.initialStock : 0;
        const percentage = Math.max(0, Math.min(100, Math.round(ratio * 100)));
        const severity = stockSeverity(item.quantity, item.stockMinimum);
        const flag = severity === 'danger'
            ? '<span class="stock-flag stock-flag--danger">Sin stock</span>'
            : severity === 'warn'
                ? '<span class="stock-flag stock-flag--warn">Bajo stock</span>'
                : '';
        const movedClass = this.kardex.movedIngredients.has(item.id) ? ' is-moved' : '';
        const quantityClass = severity === 'danger' ? ' qty-cell--danger' : severity === 'warn' ? ' qty-cell--warn' : '';
        return `
      <tr class="${movedClass.trim()}">
        <td>
          <span class="ingredient-name">${escapeHtml(item.name)}</span>
          <span class="ingredient-id">${escapeHtml(item.id)}</span>
        </td>
        <td><span class="unit-tag">${escapeHtml(item.unit)}</span></td>
        <td class="text-end qty-cell">${quantityFormat.format(item.stockMinimum)}</td>
        <td class="text-end qty-cell${quantityClass}">
          ${quantityFormat.format(item.quantity)}
          ${flag}
        </td>
        <td>
          <div class="level-track" role="img" aria-label="Nivel de stock ${percentage}%">
            <div class="level-fill level-fill--${severity}" style="width: ${percentage}%"></div>
          </div>
        </td>
      </tr>
    `;
    }
    /** Actualiza el panel de mapeo de recetas. */
    renderBomMapping() {
        const container = document.getElementById('bomList');
        if (!container)
            return;
        container.innerHTML = this.mappings
            .entries()
            .map(([productId, mapping]) => {
            const isBom = mapping.type === SALE_LINE_MAPPING_TYPE.BOM;
            const typeLabel = isBom ? 'BOM' : 'Directo';
            const components = isBom
                ? mapping.components
                    .map((component) => {
                    const name = this.inventory.findById(component.itemId)?.name ?? component.itemId;
                    return `<li class="bom-chip"><strong>${quantityFormat.format(component.quantity)}</strong> ${escapeHtml(name)}</li>`;
                })
                    .join('')
                : (() => {
                    const name = this.inventory.findById(mapping.directItemId ?? '')?.name ?? mapping.directItemId;
                    return `<li class="bom-chip"><strong>1</strong> ${escapeHtml(name)}</li>`;
                })();
            return `
          <article class="bom-item">
            <div class="bom-item-head">
              <div class="bom-product-group">
                <h3 class="bom-product">${escapeHtml(mapping.productLabel)}</h3>
                <span class="bom-id">#${escapeHtml(productId)}</span>
              </div>
              <span class="bom-type bom-type--${isBom ? 'bom' : 'directo'}">${typeLabel}</span>
            </div>
            <ul class="bom-components">${components}</ul>
            <p class="bom-note">${isBom ? 'Consumo por unidad vendida' : 'Se descuenta el artículo vendido'}</p>
          </article>
        `;
        })
            .join('');
    }
    /** Actualiza la tabla de la bandeja de ventas. */
    renderTray() {
        const body = document.getElementById('bandejaBody');
        const empty = document.getElementById('bandejaEmpty');
        if (!body || !empty)
            return;
        if (this.engine.isWaitingForOdoo) {
            body.setAttribute('aria-busy', 'true');
            empty.classList.add('d-none');
            body.innerHTML = this.traySkeletonRows();
            return;
        }
        body.setAttribute('aria-busy', 'false');
        const hasOrders = this.tray.count() > 0;
        empty.classList.toggle('d-none', hasOrders);
        body.innerHTML = [...this.tray.all()]
            .reverse()
            .map((record) => `
          <tr>
            <td><span class="order-id">${escapeHtml(record.externalId)}</span></td>
            <td><span class="status-badge status-badge--${record.status.toLowerCase()}">${escapeHtml(record.status)}</span></td>
            <td class="text-center qty-cell">${record.lineCount}</td>
            <td class="text-end log-time">${formatTime(record.processedAt)}</td>
          </tr>
        `)
            .join('');
    }
    /** Actualiza la consola de registros con colores por tipo de evento. */
    renderLogs() {
        const list = document.getElementById('logList');
        const empty = document.getElementById('logEmpty');
        const consoleEl = document.getElementById('logConsole');
        const counter = document.getElementById('logCount');
        if (!list || !empty || !consoleEl)
            return;
        const labels = {
            [LOG_TYPE.SUCCESS]: 'éxito',
            [LOG_TYPE.WARNING]: 'aviso',
            [LOG_TYPE.ERROR]: 'error',
            [LOG_TYPE.INFO]: 'info',
        };
        const entries = this.logger.all();
        empty.classList.toggle('d-none', entries.length > 0);
        list.innerHTML = entries
            .slice(-LOG_RENDER_LIMIT) // Límite defensivo para que el DOM no crezca sin control.
            .map((entry) => `
          <li class="log-entry log-entry--${entry.type}">
            <span class="log-time">${formatTime(entry.timestamp)}</span>
            <span class="log-tag">${labels[entry.type] ?? entry.type}</span>
            <p class="log-message">${escapeHtml(entry.message)}</p>
          </li>
        `)
            .join('');
        if (counter)
            counter.textContent = String(entries.length);
        // Autoscroll: el evento más reciente siempre queda visible.
        consoleEl.scrollTop = consoleEl.scrollHeight;
    }
    /** Actualiza los indicadores clave y la marca de última sincronización. */
    renderIndicators() {
        const assignments = {
            kpiItems: quantityFormat.format(this.inventory.all().length),
            kpiUnidades: quantityFormat.format(this.inventory.totalQuantity()),
            kpiOrdenes: quantityFormat.format(this.tray.count()),
            kpiDuplicados: quantityFormat.format(this.tray.duplicatesAvoidedCount),
            lastSync: this.engine.lastSync ? formatDateTime(this.engine.lastSync) : 'sin ejecutar',
        };
        for (const [id, value] of Object.entries(assignments)) {
            const node = document.getElementById(id);
            if (!node)
                continue;
            if (this.engine.isWaitingForOdoo && DashboardPresenter.DYNAMIC_KPIS.has(id)) {
                node.innerHTML = '<span class="skeleton skeleton--value" aria-hidden="true"></span>';
                continue;
            }
            node.textContent = value;
        }
        // Estado de carga accesible para lectores de pantalla.
        for (const card of document.querySelectorAll('.stat-card')) {
            card.setAttribute('aria-busy', String(this.engine.isWaitingForOdoo));
        }
    }
    /** Ejecuta todos los renderizados de la interfaz. */
    renderAll() {
        this.renderKardex();
        this.renderBomMapping();
        this.renderTray();
        this.renderLogs();
        this.renderIndicators();
    }
}
/** Indicadores que cambian con la sincronización y por eso muestran esqueleto. */
DashboardPresenter.DYNAMIC_KPIS = new Set(['kpiUnidades', 'kpiOrdenes', 'kpiDuplicados']);

/**
 * Punto de entrada y raíz de composición.
 * Ensambla las dependencias del núcleo (repositorios → servicios → motor) y
 * registra los callbacks que conectan con la capa de presentación. En el
 * backend real este rol lo cumple el wiring de rutas/server de Express.
 */
class Application {
    constructor() {
        this.inventory = new InventoryRepository();
        this.mappings = new RecipeMappingRepository();
        this.tray = new SaleTrayRepository();
        this.logger = new LoggerService();
        this.odoo = new OdooPosAdapter();
        this.kardex = new KardexService(this.inventory, this.logger);
        this.salesService = new ExternalSalesService(this.tray, this.mappings, this.inventory, this.kardex, this.logger);
        this.engine = new SyncEngine(this.odoo, this.salesService, this.kardex, this.logger);
        this.presenter = new DashboardPresenter(this.inventory, this.mappings, this.tray, this.logger, this.kardex, this.engine);
    }
    /** Prepara el estado, enlaza eventos y dibuja el dashboard. */
    init() {
        this.restoreState();
        this.logger.info('Middleware iniciado en modo Zero-Server: estado en memoria, sin backend ni base de datos.');
        this.logger.info(`Kardex cargado con ${this.inventory.all().length} ingredientes y ${this.mappings.count()} productos mapeados en BOM.`);
        this.logger.info('Esperando ejecución manual. El endpoint /json/2 de Odoo está simulado con la clase OdooPosAdapter.');
        // Conexión núcleo → presentación (la interfaz solo reacciona al estado).
        this.engine.onSyncStateChange = (active) => this.presenter.setSyncState(active);
        this.engine.onOrderProcessed = () => {
            this.presenter.renderLogs();
            this.presenter.renderTray();
        };
        this.engine.onRunFinished = () => this.presenter.renderAll();
        this.bindControls();
        this.presenter.renderAll();
    }
    /** Restaura inventario, mapeo de recetas y bandeja a sus valores iniciales. */
    restoreState() {
        this.inventory.seed();
        this.mappings.seed();
        this.tray.seed();
        this.engine.resetRunState();
    }
    /** Restaura el prototipo a su estado inicial (útil para demostrar la idempotencia). */
    resetDemo() {
        if (this.engine.isBusy)
            return;
        this.restoreState();
        this.logger.clear();
        this.logger.info('Demo reiniciada: kardex, bandeja y contadores volvieron al estado inicial.');
        this.presenter.renderAll();
    }
    /**
     * Abre la modal informativa de Bootstrap antes de reiniciar la demo.
     * Si el bundle de Bootstrap no estuviera disponible, cae a una confirmación
     * nativa para no perder la advertencia.
     */
    openResetModal() {
        if (this.engine.isBusy)
            return;
        const modal = document.getElementById('modalReinicio');
        if (!modal)
            return;
        if (window.bootstrap?.Modal) {
            window.bootstrap.Modal.getOrCreateInstance(modal).show();
            return;
        }
        const confirmed = window.confirm('Se restaurará el kardex inicial y se vaciará la bandeja de ventas. ¿Reiniciar la demo?');
        if (confirmed)
            this.resetDemo();
    }
    /** Confirma el reinicio desde la modal, la cierra y restaura el estado. */
    confirmReset() {
        const modal = document.getElementById('modalReinicio');
        if (modal && window.bootstrap?.Modal) {
            window.bootstrap.Modal.getOrCreateInstance(modal).hide();
        }
        this.resetDemo();
    }
    /** Enlaza los controles del panel con las operaciones del núcleo. */
    bindControls() {
        const syncButton = document.getElementById('btnSync');
        const resetButton = document.getElementById('btnReset');
        const confirmButton = document.getElementById('btnConfirmarReinicio');
        syncButton?.addEventListener('click', () => {
            void this.engine.run();
        });
        resetButton?.addEventListener('click', () => this.openResetModal());
        confirmButton?.addEventListener('click', () => this.confirmReset());
        // Mientras la modal está abierta se bloquea el botón de sincronizar: evita
        // que un clic sobre el fondo dispare una corrida por accidente.
        const resetModal = document.getElementById('modalReinicio');
        if (resetModal) {
            resetModal.addEventListener('show.bs.modal', () => {
                if (syncButton)
                    syncButton.disabled = true;
            });
            resetModal.addEventListener('hidden.bs.modal', () => {
                if (syncButton && !this.engine.isBusy)
                    syncButton.disabled = false;
            });
        }
    }
}
// El script se carga al final del <body>, por lo que el DOM ya está disponible.
const application = new Application();
application.init();
window.tfoApp = application;
