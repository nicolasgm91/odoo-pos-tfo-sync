/**
 * Presentador del panel de supervisión (DOM).
 * En la arquitectura real este rol lo cumple el frontend Angular de App TFO;
 * en el prototipo es una clase que lee el estado del núcleo y lo proyecta
 * sobre el mismo markup evaluado en la Actividad 4, sin lógica de negocio.
 */
import { InventoryRepository, RecipeMappingRepository, SaleTrayRepository } from './repositories.js';
import { LoggerService } from './logger.js';
import { KardexService } from './kardex.service.js';
import { SyncEngine } from './sync.engine.js';
import { InventoryItem } from './domain.js';
import { LOG_RENDER_LIMIT, SALE_LINE_MAPPING_TYPE, LOG_TYPE } from './constants.js';
import { escapeHtml, formatDateTime, formatTime, quantityFormat } from './utils/format.js';

/** Severidad visual de un ingrediente según su stock (decisión de presentación). */
type StockSeverity = 'ok' | 'warn' | 'danger';

/** Calcula la severidad con la que se pinta la fila del kardex. */
function stockSeverity(quantity: number, stockMinimum: number): StockSeverity {
  if (quantity <= 0) {
    return 'danger';
  }
  if (quantity <= stockMinimum) {
    return 'warn';
  }
  return 'ok';
}

export class DashboardPresenter {
  /** Indicadores que cambian con la sincronización y por eso muestran esqueleto. */
  private static readonly DYNAMIC_KPIS = new Set(['kpiUnidades', 'kpiOrdenes', 'kpiDuplicados']);

  constructor(
    private readonly inventory: InventoryRepository,
    private readonly mappings: RecipeMappingRepository,
    private readonly tray: SaleTrayRepository,
    private readonly logger: LoggerService,
    private readonly kardex: KardexService,
    private readonly engine: SyncEngine,
  ) {}

  /** Habilita o deshabilita los controles mientras corre la sincronización. */
  setSyncState(active: boolean): void {
    const syncButton = document.getElementById('btnSync') as HTMLButtonElement | null;
    const resetButton = document.getElementById('btnReset') as HTMLButtonElement | null;
    const spinner = document.getElementById('syncSpinner');
    const label = document.getElementById('syncLabel');

    if (!syncButton) return;

    syncButton.disabled = active;
    syncButton.setAttribute('aria-busy', String(active));
    if (resetButton) resetButton.disabled = active;
    if (spinner) spinner.classList.toggle('d-none', !active);
    if (label) {
      label.textContent = active ? 'Sincronizando…' : 'Ejecutar Sincronización Manual';
    }
  }

  /**
   * Marcado de una fila esqueleto del kardex (placeholder mientras se sincroniza).
   * Se arma con las mismas celdas que la fila real para conservar la grilla.
   */
  private kardexSkeletonRow(): string {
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
  private traySkeletonRows(): string {
    return Array.from(
      { length: 3 },
      () => `
        <tr class="skeleton-row" aria-hidden="true">
          <td><span class="skeleton" style="width: 112px"></span></td>
          <td><span class="skeleton skeleton--pill" style="width: 76px"></span></td>
          <td class="text-center"><span class="skeleton" style="width: 12px; margin: 0 auto"></span></td>
          <td class="text-end"><span class="skeleton" style="width: 50px; margin-left: auto"></span></td>
        </tr>
      `,
    ).join('');
  }

  /** Actualiza la tabla del kardex. */
  renderKardex(): void {
    const body = document.getElementById('kardexBody');
    if (!body) return;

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

  private kardexRowHtml(item: InventoryItem): string {
    const ratio = item.initialStock > 0 ? item.quantity / item.initialStock : 0;
    const percentage = Math.max(0, Math.min(100, Math.round(ratio * 100)));

    const severity = stockSeverity(item.quantity, item.stockMinimum);
    const flag =
      severity === 'danger'
        ? '<span class="stock-flag stock-flag--danger">Sin stock</span>'
        : severity === 'warn'
          ? '<span class="stock-flag stock-flag--warn">Bajo stock</span>'
          : '';

    const movedClass = this.kardex.movedIngredients.has(item.id) ? ' is-moved' : '';
    const quantityClass =
      severity === 'danger' ? ' qty-cell--danger' : severity === 'warn' ? ' qty-cell--warn' : '';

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
  renderBomMapping(): void {
    const container = document.getElementById('bomList');
    if (!container) return;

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
            <p class="bom-note">${
              isBom ? 'Consumo por unidad vendida' : 'Se descuenta el artículo vendido'
            }</p>
          </article>
        `;
      })
      .join('');
  }

  /** Actualiza la tabla de la bandeja de ventas. */
  renderTray(): void {
    const body = document.getElementById('bandejaBody');
    const empty = document.getElementById('bandejaEmpty');
    if (!body || !empty) return;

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
      .map(
        (record) => `
          <tr>
            <td><span class="order-id">${escapeHtml(record.externalId)}</span></td>
            <td><span class="status-badge status-badge--${record.status.toLowerCase()}">${escapeHtml(record.status)}</span></td>
            <td class="text-center qty-cell">${record.lineCount}</td>
            <td class="text-end log-time">${formatTime(record.processedAt)}</td>
          </tr>
        `,
      )
      .join('');
  }

  /** Actualiza la consola de registros con colores por tipo de evento. */
  renderLogs(): void {
    const list = document.getElementById('logList');
    const empty = document.getElementById('logEmpty');
    const consoleEl = document.getElementById('logConsole');
    const counter = document.getElementById('logCount');
    if (!list || !empty || !consoleEl) return;

    const labels: Record<string, string> = {
      [LOG_TYPE.SUCCESS]: 'éxito',
      [LOG_TYPE.WARNING]: 'aviso',
      [LOG_TYPE.ERROR]: 'error',
      [LOG_TYPE.INFO]: 'info',
    };

    const entries = this.logger.all();
    empty.classList.toggle('d-none', entries.length > 0);

    list.innerHTML = entries
      .slice(-LOG_RENDER_LIMIT) // Límite defensivo para que el DOM no crezca sin control.
      .map(
        (entry) => `
          <li class="log-entry log-entry--${entry.type}">
            <span class="log-time">${formatTime(entry.timestamp)}</span>
            <span class="log-tag">${labels[entry.type] ?? entry.type}</span>
            <p class="log-message">${escapeHtml(entry.message)}</p>
          </li>
        `,
      )
      .join('');

    if (counter) counter.textContent = String(entries.length);

    // Autoscroll: el evento más reciente siempre queda visible.
    consoleEl.scrollTop = consoleEl.scrollHeight;
  }

  /** Actualiza los indicadores clave y la marca de última sincronización. */
  renderIndicators(): void {
    const assignments: Record<string, string> = {
      kpiItems: quantityFormat.format(this.inventory.all().length),
      kpiUnidades: quantityFormat.format(this.inventory.totalQuantity()),
      kpiOrdenes: quantityFormat.format(this.tray.count()),
      kpiDuplicados: quantityFormat.format(this.tray.duplicatesAvoidedCount),
      lastSync: this.engine.lastSync ? formatDateTime(this.engine.lastSync) : 'sin ejecutar',
    };

    for (const [id, value] of Object.entries(assignments)) {
      const node = document.getElementById(id);
      if (!node) continue;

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
  renderAll(): void {
    this.renderKardex();
    this.renderBomMapping();
    this.renderTray();
    this.renderLogs();
    this.renderIndicators();
  }
}
