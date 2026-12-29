import ExcelJS from 'exceljs';
import {
  COMPROBANTE_COLUMNS,
  RFC_COLUMNS,
  NOTA_CRITERIO,
  NOTA_FORMULA,
  RESUMEN_COLUMNS,
  type CellValue,
  type Column,
} from './columnas.js';
import { totalizarResumen, type Analisis } from './resumen.js';

const NUM_FMT: Record<string, string> = {
  money: '"$"#,##0.00;[Red]-"$"#,##0.00',
  number: '#,##0.######',
  int: '#,##0',
  date: 'dd/mm/yyyy hh:mm',
};

/** ExcelJS escribe las fechas en UTC: se arma con los componentes locales del XML, sin zona. */
function toExcelDate(value: string): Date | string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?/.exec(value);
  if (!m) return value;
  const [y = 0, mes = 1, d = 1, h = 0, min = 0, s = 0] = m.slice(1).map((x) => Number(x ?? 0));
  return new Date(Date.UTC(y, mes - 1, d, h, min, s));
}

const EXCEL_MAX_TEXTO = 32_767;

function toCell(value: CellValue, kind: Column<unknown>['kind']): ExcelJS.CellValue {
  if (value === null || value === '') return null;
  if (kind === 'date') return toExcelDate(String(value));
  // Pasado ese límite, Excel da el archivo por dañado.
  return typeof value === 'string' ? value.slice(0, EXCEL_MAX_TEXTO) : value;
}

/** Agrega encabezado, filas y totales debajo de lo que ya tenga la hoja. */
function agregarTabla<T>(
  ws: ExcelJS.Worksheet,
  columns: readonly Column<T>[],
  rows: readonly T[],
  totales: readonly T[] = [],
): void {
  const encabezado = ws.addRow(columns.map((c) => c.header));
  encabezado.height = 22;
  encabezado.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
    cell.alignment = { vertical: 'middle' };
  });
  const agregar = (row: T) => {
    const fila = ws.addRow(columns.map((c) => toCell(c.get(row), c.kind)));
    columns.forEach(({ kind }, i) => {
      const formato = NUM_FMT[kind];
      if (formato) fila.getCell(i + 1).numFmt = formato;
    });
    return fila;
  };
  for (const row of rows) agregar(row);
  for (const total of totales) agregar(total).font = { bold: true };
  columns.forEach(({ width }, i) => {
    const columna = ws.getColumn(i + 1);
    columna.width = Math.max(columna.width ?? 0, width);
  });
}

/** Arma un .xlsx con dos hojas: Comprobantes, y Resumen por mes y por RFC. */
export async function crearXlsx(analisis: Analisis): Promise<Uint8Array> {
  const { filas, resumen, porRfc, miRfc } = analisis;
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  const comprobantes = wb.addWorksheet('Comprobantes', { views: [{ state: 'frozen', ySplit: 1 }] });
  agregarTabla(comprobantes, COMPROBANTE_COLUMNS, filas);
  comprobantes.autoFilter = { from: { row: 1, column: 1 }, to: { row: filas.length + 1, column: COMPROBANTE_COLUMNS.length } };

  const hoja = wb.addWorksheet('Resumen');
  agregarTabla(hoja, RESUMEN_COLUMNS, resumen, resumen.length ? [totalizarResumen(resumen)] : []);
  hoja.addRow([]);
  // Sin total: sumar lo emitido con lo recibido no tiene significado contable.
  agregarTabla(hoja, RFC_COLUMNS, porRfc);
  hoja.addRow([]);
  for (const nota of [`Mi RFC: ${miRfc || 'no se pudo determinar'}`, NOTA_FORMULA, NOTA_CRITERIO]) {
    hoja.addRow([nota]).font = { italic: true, color: { argb: 'FF475569' } };
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
