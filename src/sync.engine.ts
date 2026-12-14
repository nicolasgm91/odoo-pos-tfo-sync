/**
 * Motor de sincronización (orquestación de una corrida).
 * Espeja `external-sales.sync.js` y `external-sales.scheduler.js` del backend
 * real: toma el lock de sincronización, consulta Odoo, procesa cada orden en
 * orden secuencial y publica el resumen. La notificación a la interfaz se
 * hace por callbacks, de modo que el núcleo no conoce el DOM (capa de
 * presentación separada).
 */
import { OdooPosAdapter } from './odoo.adapter.js';
import { ExternalSalesService, SyncRunSummary } from './external-sales.service.js';
import { KardexService } from './kardex.service.js';
import { LoggerService } from './logger.js';
import { quantityFormat } from './utils/format.js';

export class SyncEngine {
  /**
   * Lock lógico de sincronización: evita corridas solapadas (equivale al
   * `GET_LOCK` de MySQL del backend real, que serializa las corridas con un
   * HTTP 409 cuando está ocupado).
   */
  private busy = false;

  private waitingForOdoo = false;
  private lastSyncAt: Date | null = null;

  /** Callbacks que la capa de presentación registra para refrescar el DOM. */
  onSyncStateChange: ((active: boolean) => void) | null = null;
  onOrderProcessed: (() => void) | null = null;
  onRunFinished: (() => void) | null = null;

  constructor(
    private readonly odoo: OdooPosAdapter,
    private readonly salesService: ExternalSalesService,
    private readonly kardex: KardexService,
    private readonly logger: LoggerService,
  ) {}

  get isBusy(): boolean {
    return this.busy;
  }

  get isWaitingForOdoo(): boolean {
    return this.waitingForOdoo;
  }

  get lastSync(): Date | null {
    return this.lastSyncAt;
  }

  /** Habilita el reinicio de estado (usado por "Reiniciar demo"). */
  resetRunState(): void {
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
      } else if (summary.omitted > 0 || summary.partials > 0) {
        this.logger.warning(`Sincronización finalizada con incidencias · ${summaryText}.`);
      } else {
        this.logger.success(`Sincronización finalizada correctamente · ${summaryText}.`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'error desconocido';
      this.logger.error(`Fallo la sincronización: ${message}.`);
    } finally {
      this.busy = false;
      this.waitingForOdoo = false;
      this.onSyncStateChange?.(false);
      // Renderizado final: kardex, indicadores, bandeja y consola.
      this.onRunFinished?.();
    }
  }
}
