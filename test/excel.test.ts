import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { analizar, crearXlsx, parseBatch } from '../src/index.js';
import { DEMO_FILES, EJEMPLOS } from './ejemplos.js';

async function abrir(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(new Uint8Array(bytes).buffer);
  return wb;
}
const hoja = (wb: ExcelJS.Workbook, nombre: string): ExcelJS.Worksheet => {
  const ws = wb.getWorksheet(nombre);
  if (!ws) throw new Error(`Falta la hoja ${nombre}`);
  return ws;
};
const celda = (ws: ExcelJS.Worksheet, fila: number, encabezado: string) =>
  ws.getRow(fila).getCell((ws.getRow(1).values as string[]).indexOf(encabezado));
const primeraColumna = (ws: ExcelJS.Worksheet) => Array.from({ length: ws.rowCount }, (_, i) => ws.getRow(i + 1).getCell(1).value);

describe('Excel', () => {
  it('trae una fila por comprobante, con fechas y números de verdad', async () => {
    const wb = await abrir(await crearXlsx(analizar(parseBatch(DEMO_FILES).cfdis)));
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Comprobantes', 'Resumen']);
    const ws = hoja(wb, 'Comprobantes');
    expect(ws.rowCount).toBe(12);
    expect(celda(ws, 2, 'Folio').value).toBe('0101');
    expect(celda(ws, 2, 'Fecha').value).toBeInstanceOf(Date);
    expect(celda(ws, 2, 'Total').value).toBeTypeOf('number');
    expect(celda(ws, 2, 'Total').numFmt).toContain('#,##0.00');
    expect(ws.getColumn((ws.getRow(1).values as string[]).indexOf('Duplicado')).values.filter((v) => v === 'Sí')).toHaveLength(1);
  });

  it('resume por mes, con total, y debajo por RFC', async () => {
    const analisis = analizar(parseBatch(DEMO_FILES).cfdis);
    const ws = hoja(await abrir(await crearXlsx(analisis)), 'Resumen');
    const columna = primeraColumna(ws);
    expect(columna.slice(1, 4)).toEqual(['2026-10', '2026-11', 'Total']);
    expect(celda(ws, 4, 'IVA Trasladado').value).toBe(6720);
    expect(columna.filter((v) => v === 'RFC')).toHaveLength(1);
    expect(columna).toContain('Mi RFC: EKU9003173C9');
  });

  it('un lote vacío no falla', async () => {
    expect((await abrir(await crearXlsx(analizar([])))).worksheets).toHaveLength(2);
  });
});

describe('CLI', () => {
  const CLI = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
  const correr = (...args: string[]) => promisify(execFile)(process.execPath, ['--import', 'tsx', CLI, ...args]);
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'xml-a-excel-'));
  });
  afterAll(() => rm(dir, { recursive: true }));

  it('convierte una carpeta', async () => {
    const salida = join(dir, 'salida.xlsx');
    const { stdout } = await correr(EJEMPLOS, salida);
    expect(stdout).toContain('Comprobantes: 11. Archivos omitidos: 0.');
    expect(stdout).toContain('RFC: EKU9003173C9 (el que más se repite');
    expect(stdout).toContain('Repetidos: 1.');
    expect(hoja(await abrir(await readFile(salida)), 'Comprobantes').rowCount).toBe(12);
  });

  it('respeta el RFC indicado', async () => {
    const { stdout } = await correr(EJEMPLOS, join(dir, 'otro.xlsx'), '--rfc', 'XIA190128J61');
    expect(stdout).toMatch(/RFC: XIA190128J61\n/);
    expect(stdout).toContain('Ajenos a ese RFC');
  });

  it.each([
    ['sin argumentos', [], /Uso:/],
    ['salida que no es .xlsx', [EJEMPLOS, 'salida.csv'], /terminar en \.xlsx/],
    ['RFC inválido', [EJEMPLOS, 'x.xlsx', '--rfc', 'EKU900'], /no es válido/],
    ['ruta que no existe', ['no-existe', 'x.xlsx'], /No existe no-existe/],
    ['carpeta sin XML', [fileURLToPath(new URL('../src', import.meta.url)), 'x.xlsx'], /ningún comprobante/],
  ])('falla con un mensaje claro: %s', async (_, args, mensaje) => {
    await expect(correr(...args)).rejects.toMatchObject({ code: 1, stderr: expect.stringMatching(mensaje) });
  });
});
