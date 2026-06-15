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

## Comandos utiles

```bash
npm run build
```

## Nota tributaria

Las declaraciones reales ante el SII deben pasar por confirmacion explicita del contribuyente. La conexion automatica con SII requiere backend seguro, manejo cifrado de credenciales/certificado digital, bitacora y validaciones contra las reglas vigentes.
