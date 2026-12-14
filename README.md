# Middleware de Integración Odoo POS → App TFO

Sincronización de ventas del TPV de Odoo hacia el inventario de App TFO, con explosión de recetas (BOM) y control de idempotencia. Prototipo funcional con motor orientado a objetos en **TypeScript**: toda la lógica y el estado viven en el navegador (Zero-Server), sin backend, sin base de datos y sin conexión a internet.

## Ejecución

1. Descargar o clonar este repositorio.
2. Abrir `index.html` con doble clic en cualquier navegador moderno.
3. Pulsar **"Ejecutar Sincronización Manual"** y observar el kardex, la bandeja de ventas y la consola de logs.
4. Ejecutar la sincronización una segunda vez: la consola registra "Duplicado evitado" y el inventario no vuelve a descontarse (idempotencia).

No requiere servidor, Node.js ni instalación: el bundle `app.js` ya está compilado y las dependencias gráficas están vendorizadas en `vendor/`.

## Documentación

| Documento | Ubicación |
| --- | --- |
| Formulación del proyecto (Actividad 2) | `docs/actividad-2/` |
| Manual técnico (arquitectura, estructura y listados de código) | `docs/MANUAL_TECNICO.md` |
| Manual de usuario con pantallazos | `docs/MANUAL_USUARIO.md` |
| Capturas del panel | `docs/capturas/` |

## Qué demuestra

- **Idempotent Receiver**: cada `odoo_order_id` se procesa una sola vez; los reenvíos se registran como "Duplicado evitado".
- **Explosión de BOM**: consumo = cantidad de la receta × cantidad vendida.
- **Inventario directo** para productos sin receta.
- **Mapeo por `product_id`**: el nombre del producto es solo una etiqueta, igual que en el backend real.
- Estados de orden `PROCESADO` / `PARCIAL` / `OMITIDO` visibles en la bandeja y en la consola.

## Arquitectura

El motor está organizado en capas que espejan el módulo `external-sales` del backend real de App TFO: repositorios en memoria, servicios de dominio (kardex, explosión de BOM, ventas externas), adaptador de transporte de Odoo, motor de sincronización con lock y presentador del panel. Los detalles por clase están en el [manual técnico](docs/MANUAL_TECNICO.md).

## Qué NO es

No es desplegable en producción. Un middleware real necesita la API key de Odoo fuera del cliente, transacciones atómicas e idempotencia durable entre instancias; esas garantías viven en el backend del proyecto (`external-sales`), que es la referencia de este diseño.

---

Autor: Nicolas Gamba Moreno
