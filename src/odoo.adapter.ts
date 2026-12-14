/**
 * Adaptador de Odoo POS.
 * Espeja `src/integrations/odoo/` del backend real: aísla la capa de
 * transporte del núcleo agnóstico (arquitectura hexagonal). En producción
 * esta clase consulta el endpoint `/json/2` con una API key como bearer;
 * en el prototipo resuelve con un mock estático y latencia artificial para
 * que la interfaz muestre el estado "sincronizando".
 */
import { SaleOrder, SaleOrderLine } from './domain.js';
import { SIMULATED_LATENCY_MS } from './constants.js';

/** Payload crudo tal como lo devuelve el endpoint JSON-2 de Odoo. */
interface OdooOrderLineDto {
  product_id: number;
  producto: string;
  cantidad: number;
}

interface OdooOrderDto {
  odoo_order_id: string;
  pos_reference: string;
  state: string;
  date_order: string;
  productos: OdooOrderLineDto[];
}

interface OdooJson2Response {
  jsonrpc: string;
  id: null;
  result: {
    count: number;
    orders: OdooOrderDto[];
  };
}

/** Órdenes que devuelve el mock en cada consulta (siempre las mismas). */
const ODOO_ORDERS_MOCK: OdooOrderDto[] = [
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

export class OdooPosAdapter {
  /** Clona en profundidad un objeto serializable (compatible con navegadores modernos). */
  private static clone<T>(value: T): T {
    return typeof structuredClone === 'function'
      ? structuredClone(value)
      : (JSON.parse(JSON.stringify(value)) as T);
  }

  /** Respuesta simulada del endpoint `/json/2`, en formato JSON-2 nativo. */
  private buildJson2Response(): OdooJson2Response {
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
