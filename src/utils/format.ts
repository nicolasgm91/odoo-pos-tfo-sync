/**
 * Utilidades compartidas de formato y escape.
 * Espeja `src/utils/` del backend real: un único lugar para los helpers que
 * usan varias capas, evitando duplicación entre módulos.
 */

/** Formatea cantidades con separador de miles local y hasta 2 decimales. */
export const quantityFormat = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

/** Escapa texto antes de insertarlo como HTML (buena práctica contra XSS). */
export function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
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
export function formatTime(date: Date): string {
  return date.toLocaleTimeString('es-AR', { hour12: false });
}

/** Devuelve fecha y hora legibles para el encabezado. */
export function formatDateTime(date: Date): string {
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
