/**
 * Registro de eventos del middleware (consola de logs).
 * Espeja el patrón del backend real: toda acción relevante deja
 * trazabilidad consultable por la interfaz de supervisión.
 */
import { LogEntry } from './domain.js';
import { LOG_TYPE, LogType } from './constants.js';

export class LoggerService {
  /** Historial cronológico en memoria. */
  private readonly entries: LogEntry[] = [];

  /** Agrega un evento al historial. */
  private push(type: LogType, message: string): void {
    this.entries.push(new LogEntry(type, message, new Date()));
  }

  info(message: string): void {
    this.push(LOG_TYPE.INFO, message);
  }

  success(message: string): void {
    this.push(LOG_TYPE.SUCCESS, message);
  }

  warning(message: string): void {
    this.push(LOG_TYPE.WARNING, message);
  }

  error(message: string): void {
    this.push(LOG_TYPE.ERROR, message);
  }

  /** Historial completo (solo lectura para el presentador). */
  all(): readonly LogEntry[] {
    return this.entries;
  }

  /** Cantidad total de eventos registrados (contador del encabezado). */
  count(): number {
    return this.entries.length;
  }

  /** Vacía el historial (solo el reinicio de la demo lo invoca). */
  clear(): void {
    this.entries.length = 0;
  }
}
