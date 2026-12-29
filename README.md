# CFDI XML a Excel

Si no programas, usa la versión web: https://cfdi-excel-contable.enriquemunozdev.workers.dev/

Bajas del SAT un ZIP con cientos de facturas en XML y necesitas verlas en una hoja de cálculo. Este repo lee la carpeta o el ZIP y arma un `.xlsx` con una fila por CFDI y un resumen de IVA y retenciones por mes y por RFC. Lee CFDI 4.0 y 3.3.

## Uso rápido

Necesitas Node 22.12 o más nuevo.

```bash
git clone https://github.com/enriquemdev/cfdi-xml-a-excel.git
cd cfdi-xml-a-excel
npm install
npx tsx src/cli.ts ejemplos salida.xlsx
```

La carpeta `ejemplos` trae 11 CFDI inventados para que lo pruebes. Con tus archivos es igual:

```bash
npx tsx src/cli.ts descarga-sat.zip octubre.xlsx --rfc EKU9003173C9
```

`--rfc` es tu RFC. Con él se separa lo que emitiste de lo que recibiste. Si no lo pones, el programa toma el RFC que más se repite y te dice cuál fue.

Si un XML viene roto, te avisa cuál y sigue con los demás. Si `salida.xlsx` ya existe, lo reemplaza.

## Qué trae el Excel

La hoja **Comprobantes** tiene una fila por CFDI:

- UUID, serie, folio, versión, tipo, fecha de emisión y de timbrado
- RFC, nombre y régimen del emisor y del receptor, uso de CFDI y código postal
- forma de pago, método de pago (PUE o PPD), moneda y tipo de cambio
- subtotal, descuento y total
- base e IVA al 16% y al 8%, base al 0%, exento e IEPS
- ISR e IVA retenidos, e impuestos locales
- si el UUID está repetido en el lote

La hoja **Resumen** tiene el IVA trasladado, el acreditable y las retenciones de cada mes. Abajo repite la cuenta por RFC.

## Como librería

```bash
npm install github:enriquemdev/cfdi-xml-a-excel
```

```ts
import { writeFile } from 'node:fs/promises';
import { analizar, crearXlsx, leerRuta, parseBatch } from 'cfdi-xml-a-excel';

const { files } = await leerRuta('descarga-sat.zip');
const { cfdis, errors } = parseBatch(files);

const analisis = analizar(cfdis, 'EKU9003173C9');
console.log(analisis.resumen[0]?.ivaTrasladado);

await writeFile('octubre.xlsx', await crearXlsx(analisis));
```

Para un solo XML está `parseCfdi(nombre, contenido)`. Cada CFDI trae además datos que no van al Excel:

- los conceptos, con sus impuestos
- el complemento de pago, versiones 1.0 y 2.0, con la parcialidad y el saldo de cada factura
- los CFDI relacionados
- los totales de nómina
- la orden de compra, si el proveedor la puso en la Addenda

## Lo que no hace

- No sabe si una factura está cancelada. Ese dato no viene en el XML.
- No se conecta al SAT ni descarga nada.
- El resumen va por fecha de emisión. El IVA de una factura PPD se causa cuando se paga, así que la cifra no sirve tal cual para declarar.
- Las notas de crédito restan en el resumen. En la hoja Comprobantes salen en positivo, como vienen en el XML.
- Una factura en dólares se convierte con el tipo de cambio del XML. Si no lo trae, se suma sin convertir y el programa te avisa.
- No lee CFDI 3.2.
- Las pruebas usan XML inventados. Si uno tuyo falla, abre un issue y borra antes los datos del cliente.

## Pruebas

```bash
npm test
npm run build
```

## Versión web y Pack Pro

La [versión web](https://cfdi-excel-contable.enriquemunozdev.workers.dev/) procesa los XML en tu navegador, sin subirlos. Es gratis hasta 15 comprobantes.

El [Pack Pro](https://whop.com/enrique-dev-tools/cfdi-excel-pack-pro) cuesta US$14, pago único. Agrega al Excel de la web las hojas Resumen Fiscal, Desglose por RFC, Alertas Auditoria, Papel de trabajo DIOT, Detalle DIOT, Conceptos y Complementos Pago REP. Si cargas la metadata del SAT, también Conciliación SAT.

## Licencia

MIT
