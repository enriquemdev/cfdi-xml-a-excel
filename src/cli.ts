#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { leerRuta } from './archivos.js';
import { parseBatch } from './cfdiParser.js';
import { crearXlsx } from './excel.js';
import { analizar, esExtranjera, isValidRfc } from './resumen.js';

const USO = `Uso: cfdi-xml-a-excel <carpeta | archivo.zip | archivo.xml> <salida.xlsx> [--rfc TU_RFC]

  --rfc   RFC desde el que se separa lo emitido de lo recibido.
          Si no lo pones, se usa el que más se repite en los XML.`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { rfc: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) return console.log(USO);
  const [entrada, salida, ...sobran] = positionals;
  if (!entrada || !salida || sobran.length) throw new Error(USO);
  if (!/\.xlsx$/i.test(salida)) throw new Error('El archivo de salida debe terminar en .xlsx.');
  if (values.rfc !== undefined && !isValidRfc(values.rfc)) throw new Error(`El RFC "${values.rfc}" no es válido.`);

  if (!existsSync(entrada)) throw new Error(`No existe ${entrada}.`);
  const lectura = await leerRuta(entrada);
  const lote = parseBatch(lectura.files);
  const errores = [...lectura.errors, ...lote.errors];
  for (const { archivo, motivo } of errores) console.error(`Omitido ${archivo}: ${motivo}`);
  if (lote.cfdis.length === 0) throw new Error('No se encontró ningún comprobante para convertir.');

  const analisis = analizar(lote.cfdis, values.rfc);
  await writeFile(salida, await crearXlsx(analisis));

  const { filas, miRfc } = analisis;
  console.log(`Comprobantes: ${filas.length}. Archivos omitidos: ${errores.length}.`);
  console.log(`RFC: ${miRfc}${values.rfc === undefined ? ' (el que más se repite; cámbialo con --rfc)' : ''}`);
  const repetidos = filas.filter((f) => f.duplicado).length;
  const ajenos = filas.filter((f) => f.clasificacion === 'Ajeno').length;
  const sinTasa = filas.filter((f) => esExtranjera(f.cfdi) && !f.cfdi.tipoCambio).length;
  if (repetidos) console.log(`Repetidos: ${repetidos}. Salen marcados y no se suman en el resumen.`);
  if (ajenos) console.log(`Ajenos a ese RFC: ${ajenos}. No se suman en el resumen.`);
  if (sinTasa) console.log(`En moneda extranjera sin tipo de cambio: ${sinTasa}. Se sumaron sin convertir, revísalos.`);
  console.log(`Listo: ${salida}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
