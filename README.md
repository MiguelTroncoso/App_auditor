# App Auditor SII Chile

Aplicacion web para automatizar y guiar el cumplimiento tributario mensual y anual de empresas en Chile ante el SII, incluyendo preparacion de F29, revision de obligaciones F50, Operacion Renta/F22, alertas, respaldos y trazabilidad paso a paso.

## Objetivo

Reducir la dependencia operativa de un contador externo para tareas repetitivas, dejando un flujo verificable que prepare calculos, evidencias y checklist antes de declarar. La app no debe ser una caja negra: cada monto debe tener origen, formula y respaldo.

## Modulos iniciales

- Tablero mensual con IVA debito, IVA credito, PPM, retenciones y pago estimado.
- Preparacion paso a paso del Formulario 29.
- Deteccion de casos que podrian requerir Formulario 50.
- Importacion manual de archivos CSV/XML descargados del SII.
- Preparacion anual para Operacion Renta y Formulario 22.
- Bitacora de auditoria y respaldo de decisiones.
- Vista de integraciones para GitHub, SII archivos y futuro certificado digital.

## Desarrollo local

```bash
npm install
npm run dev
```

Luego abre:

```bash
http://127.0.0.1:5173
```

`npm run dev` levanta dos servicios:

- Frontend Vite en `http://127.0.0.1:5173`.
- API/backend en `http://127.0.0.1:8787`.

La primera vez la app pedira crear el usuario administrador. Despues el registro queda cerrado, salvo que configures `ALLOW_REGISTRATION=true`.

## Comandos utiles

```bash
npm run build
npm start
```

## Subir a hosting

La version con datos reales necesita hosting con Node.js, porque ahora incluye backend, login, sesiones y base de datos SQLite. Un hosting solo estatico sirve para la demo visual, pero no para manejar datos reales.

Build de produccion:

```bash
npm install
npm run build
```

Inicio de produccion:

```bash
npm start
```

Variables recomendadas:

```bash
PORT=8787
NODE_ENV=production
DATA_DIR=/ruta/privada/fuera_de_public_html
DATABASE_PATH=/ruta/privada/fuera_de_public_html/app-auditor.sqlite
ALLOW_REGISTRATION=false
```

Para probar el build antes de subirlo:

```bash
npm run build
npm start
```

La app incluye configuracion basica para movil: diseno responsivo, manifest web, color de tema, icono y service worker. En Android o iPhone se puede abrir desde el navegador y agregar a la pantalla de inicio si el hosting usa HTTPS.

## Datos reales

La app ya permite:

- Crear usuario administrador con cookie `httpOnly`.
- Crear empresa con RUT, regimen y tasa PPM.
- Crear periodos mensuales.
- Cargar documentos manualmente.
- Importar CSV de compras o ventas descargados del SII.
- Clasificar compras como recuperables o no recuperables.
- Calcular IVA debito, IVA credito, remanente anterior, PPM, retenciones y pago/remanente estimado.
- Exportar borrador interno F29 en JSON.
- Mantener bitacora de eventos.

La base de datos se guarda por defecto en `data/app-auditor.sqlite`. Respaldala con frecuencia y mantenla fuera de carpetas publicas del hosting.

## Nota tributaria

Las declaraciones reales ante el SII deben pasar por confirmacion explicita del contribuyente. La conexion automatica con SII requiere backend seguro, manejo cifrado de credenciales/certificado digital, bitacora y validaciones contra las reglas vigentes.
