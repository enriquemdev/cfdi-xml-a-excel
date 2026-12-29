import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import JSZip from 'jszip';
import type { ParseError, XmlFile } from './types.js';

export interface Lectura {
  files: XmlFile[];
  errors: ParseError[];
}

/** Decodifica respetando el BOM y el encoding declarado: todavía circulan XML en ISO-8859-1. */
export function decodeXml(bytes: Uint8Array): string {
  let encoding = 'utf-8';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = 'utf-16le';
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = 'utf-16be';
  else {
    const head = String.fromCharCode(...bytes.subarray(0, 200));
    encoding = /<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(head)?.[1] ?? 'utf-8';
    // Los bytes ya mostraron ser compatibles con ASCII: una etiqueta UTF-16 aquí es falsa.
    if (/^utf-?16/i.test(encoding)) encoding = 'utf-8';
  }
  try {
    return new TextDecoder(encoding).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

const MAX_NIVELES = 4;
const ZIP_ILEGIBLE = 'No se pudo abrir el ZIP: está dañado o protegido con contraseña.';

/** Saca los .xml de un ZIP, con subcarpetas y ZIP interiores. Lo demás se ignora. */
export async function leerZip(nombre: string, data: Uint8Array, nivel = 1): Promise<Lectura> {
  const files: XmlFile[] = [];
  const errors: ParseError[] = [];
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    return { files, errors: [{ archivo: nombre, motivo: ZIP_ILEGIBLE }] };
  }
  for (const entry of Object.values(zip.files)) {
    const partes = entry.name.split('/');
    const base = partes.at(-1) ?? '';
    if (entry.dir || partes.includes('__MACOSX') || base.startsWith('._')) continue;
    const ruta = `${nombre}/${entry.name}`;
    const esZip = /\.zip$/i.test(base);
    if (!esZip && !/\.xml$/i.test(base)) continue;
    if (esZip && nivel === MAX_NIVELES) {
      errors.push({ archivo: ruta, motivo: `Hay más de ${MAX_NIVELES} niveles de ZIP uno dentro de otro. Extrae este aparte.` });
      continue;
    }
    try {
      const bytes = await entry.async('uint8array');
      if (esZip) {
        const interior = await leerZip(ruta, bytes, nivel + 1);
        files.push(...interior.files);
        errors.push(...interior.errors);
      } else files.push({ name: ruta, content: decodeXml(bytes) });
    } catch {
      errors.push({ archivo: ruta, motivo: 'No se pudo extraer del ZIP: está dañado o protegido con contraseña.' });
    }
  }
  if (nivel === 1 && files.length + errors.length === 0) {
    errors.push({ archivo: nombre, motivo: 'El ZIP no contiene archivos .xml.' });
  }
  return { files, errors };
}

function motivoFormato(nombre: string): string {
  if (/\.pdf$/i.test(nombre)) return 'Es un PDF. Usa el archivo .xml de la misma factura.';
  if (/\.(rar|7z)$/i.test(nombre)) return 'Descomprímelo y usa la carpeta, o vuelve a comprimirlo en .zip.';
  return 'Formato no admitido: solo se leen .xml y .zip.';
}

/** Lee un .xml, un .zip o una carpeta completa. Dentro de una carpeta, los archivos de otro tipo se ignoran. */
export async function leerRuta(ruta: string): Promise<Lectura> {
  if (!(await stat(ruta)).isDirectory()) return leerArchivo(ruta, basename(ruta));

  const total: Lectura = { files: [], errors: [] };
  const recorrer = async (carpeta: string, prefijo: string): Promise<void> => {
    const entradas = await readdir(carpeta, { withFileTypes: true });
    entradas.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const e of entradas) {
      const actual = join(carpeta, e.name);
      if (e.isDirectory() && e.name !== '__MACOSX') await recorrer(actual, `${prefijo}${e.name}/`);
      if (!e.isFile() || e.name.startsWith('._') || !/\.(xml|zip)$/i.test(e.name)) continue;
      const { files, errors } = await leerArchivo(actual, prefijo + e.name);
      total.files.push(...files);
      total.errors.push(...errors);
    }
  };
  await recorrer(ruta, '');
  return total;
}

async function leerArchivo(ruta: string, nombre: string): Promise<Lectura> {
  if (!/\.(xml|zip)$/i.test(nombre)) return { files: [], errors: [{ archivo: nombre, motivo: motivoFormato(nombre) }] };
  const bytes = await readFile(ruta);
  if (/\.zip$/i.test(nombre)) return leerZip(nombre, bytes);
  return { files: [{ name: nombre, content: decodeXml(bytes) }], errors: [] };
}
