/**
 * Punto de entrada y raíz de composición.
 * Ensambla las dependencias del núcleo (repositorios → servicios → motor) y
 * registra los callbacks que conectan con la capa de presentación. En el
 * backend real este rol lo cumple el wiring de rutas/server de Express.
 */
import { InventoryRepository, RecipeMappingRepository, SaleTrayRepository } from './repositories.js';
import { LoggerService } from './logger.js';
import { KardexService } from './kardex.service.js';
import { ExternalSalesService } from './external-sales.service.js';
import { OdooPosAdapter } from './odoo.adapter.js';
import { SyncEngine } from './sync.engine.js';
import { DashboardPresenter } from './dashboard.presenter.js';

export class Application {
  private readonly inventory = new InventoryRepository();
  private readonly mappings = new RecipeMappingRepository();
  private readonly tray = new SaleTrayRepository();
  private readonly logger = new LoggerService();

  private readonly kardex: KardexService;
  private readonly salesService: ExternalSalesService;
  private readonly odoo = new OdooPosAdapter();
  private readonly engine: SyncEngine;
  private readonly presenter: DashboardPresenter;

  constructor() {
    this.kardex = new KardexService(this.inventory, this.logger);
    this.salesService = new ExternalSalesService(
      this.tray, this.mappings, this.inventory, this.kardex, this.logger,
    );
    this.engine = new SyncEngine(this.odoo, this.salesService, this.kardex, this.logger);
    this.presenter = new DashboardPresenter(
      this.inventory,
      this.mappings,
      this.tray,
      this.logger,
      this.kardex,
      this.engine,
    );
  }

  /** Prepara el estado, enlaza eventos y dibuja el dashboard. */
  init(): void {
    this.restoreState();

    this.logger.info(
      'Middleware iniciado en modo Zero-Server: estado en memoria, sin backend ni base de datos.',
    );
    this.logger.info(
      `Kardex cargado con ${this.inventory.all().length} ingredientes y ${this.mappings.count()} productos mapeados en BOM.`,
    );
    this.logger.info(
      'Esperando ejecución manual. El endpoint /json/2 de Odoo está simulado con la clase OdooPosAdapter.',
    );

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
  private restoreState(): void {
    this.inventory.seed();
    this.mappings.seed();
    this.tray.seed();
    this.engine.resetRunState();
  }

  /** Restaura el prototipo a su estado inicial (útil para demostrar la idempotencia). */
  resetDemo(): void {
    if (this.engine.isBusy) return;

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
  private openResetModal(): void {
    if (this.engine.isBusy) return;

    const modal = document.getElementById('modalReinicio');
    if (!modal) return;

    if (window.bootstrap?.Modal) {
      window.bootstrap.Modal.getOrCreateInstance(modal).show();
      return;
    }

    const confirmed = window.confirm(
      'Se restaurará el kardex inicial y se vaciará la bandeja de ventas. ¿Reiniciar la demo?',
    );
    if (confirmed) this.resetDemo();
  }

  /** Confirma el reinicio desde la modal, la cierra y restaura el estado. */
  private confirmReset(): void {
    const modal = document.getElementById('modalReinicio');
    if (modal && window.bootstrap?.Modal) {
      window.bootstrap.Modal.getOrCreateInstance(modal).hide();
    }
    this.resetDemo();
  }

  /** Enlaza los controles del panel con las operaciones del núcleo. */
  private bindControls(): void {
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
        if (syncButton) (syncButton as HTMLButtonElement).disabled = true;
      });
      resetModal.addEventListener('hidden.bs.modal', () => {
        if (syncButton && !this.engine.isBusy) (syncButton as HTMLButtonElement).disabled = false;
      });
    }
  }
}

// El script se carga al final del <body>, por lo que el DOM ya está disponible.
const application = new Application();
application.init();

// Exposición para las pruebas manuales y la trazabilidad de la demo.
declare global {
  interface Window {
    tfoApp: Application;
    /** Bundle vendorizado de Bootstrap 5 (modal de reinicio). */
    bootstrap?: {
      Modal: {
        getOrCreateInstance(element: Element): { show(): void; hide(): void };
      };
    };
  }
}
window.tfoApp = application;
