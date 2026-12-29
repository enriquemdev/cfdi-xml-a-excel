import type { CfdiClasificado, DesgloseRfc, ResumenMensual } from './resumen.js';

export type ColumnKind = 'text' | 'date' | 'money' | 'number' | 'int';
export type CellValue = string | number | null;

export interface Column<T> {
  header: string;
  width: number;
  kind: ColumnKind;
  get: (row: T) => CellValue;
}

const col = <T,>(
  header: string,
  width: number,
  kind: ColumnKind,
  get: (row: T) => CellValue,
): Column<T> => ({ header, width, kind, get });

type F = CfdiClasificado;

export const TIPO_LABEL = {
  I: 'I - Ingreso',
  E: 'E - Egreso',
  P: 'P - Pago',
  N: 'N - Nómina',
  T: 'T - Traslado',
} as const;

export const uuidDe = (f: F): string => f.cfdi.timbre?.uuid ?? '';

export const COMPROBANTE_COLUMNS: Column<F>[] = [
  col('Archivo', 34, 'text', (f) => f.cfdi.archivo),
  col('UUID', 39, 'text', uuidDe),
  col('Versión', 9, 'text', (f) => f.cfdi.version),
  col('Tipo', 13, 'text', (f) => TIPO_LABEL[f.cfdi.tipo]),
  col('Clasificación', 14, 'text', (f) => f.clasificacion),
  col('Serie', 9, 'text', (f) => f.cfdi.serie),
  col('Folio', 11, 'text', (f) => f.cfdi.folio),
  col('Fecha', 18, 'date', (f) => f.cfdi.fecha),
  col('Fecha Timbrado', 18, 'date', (f) => f.cfdi.timbre?.fechaTimbrado ?? ''),
  col('RFC Emisor', 16, 'text', (f) => f.cfdi.emisor.rfc),
  col('Nombre Emisor', 36, 'text', (f) => f.cfdi.emisor.nombre),
  col('Régimen Emisor', 16, 'text', (f) => f.cfdi.emisor.regimenFiscal),
  col('RFC Receptor', 16, 'text', (f) => f.cfdi.receptor.rfc),
  col('Nombre Receptor', 36, 'text', (f) => f.cfdi.receptor.nombre),
  col('Uso CFDI', 10, 'text', (f) => f.cfdi.receptor.usoCfdi),
  col('Régimen Receptor', 17, 'text', (f) => f.cfdi.receptor.regimenFiscal),
  col('CP Receptor', 12, 'text', (f) => f.cfdi.receptor.domicilioFiscal),
  col('Forma Pago', 12, 'text', (f) => f.cfdi.formaPago),
  col('Método Pago', 13, 'text', (f) => f.cfdi.metodoPago),
  col('Moneda', 9, 'text', (f) => f.cfdi.moneda),
  col('Tipo Cambio', 12, 'number', (f) => f.cfdi.tipoCambio),
  col('Subtotal', 15, 'money', (f) => f.cfdi.subTotal),
  col('Descuento', 14, 'money', (f) => f.cfdi.descuento),
  col('Base 16%', 15, 'money', (f) => f.cfdi.impuestos.base16),
  col('IVA 16%', 14, 'money', (f) => f.cfdi.impuestos.iva16),
  col('Base 8%', 14, 'money', (f) => f.cfdi.impuestos.base8),
  col('IVA 8%', 14, 'money', (f) => f.cfdi.impuestos.iva8),
  col('Base 0%', 14, 'money', (f) => f.cfdi.impuestos.base0),
  col('Exento', 14, 'money', (f) => f.cfdi.impuestos.baseExenta),
  col('IEPS', 13, 'money', (f) => f.cfdi.impuestos.ieps),
  col('Retención ISR', 15, 'money', (f) => f.cfdi.impuestos.retencionIsr),
  col('Retención IVA', 15, 'money', (f) => f.cfdi.impuestos.retencionIva),
  col('Traslados Locales', 17, 'money', (f) => f.cfdi.impuestos.trasladosLocales),
  col('Retenciones Locales', 19, 'money', (f) => f.cfdi.impuestos.retencionesLocales),
  col('Total', 15, 'money', (f) => f.cfdi.total),
  col('Lugar Expedición', 17, 'text', (f) => f.cfdi.lugarExpedicion),
  col('RFC Proveedor Certificación', 27, 'text', (f) => f.cfdi.timbre?.rfcProvCertif ?? ''),
  col('Duplicado', 11, 'text', (f) => (f.duplicado ? 'Sí' : 'No')),
];

type R = ResumenMensual;
export const RESUMEN_COLUMNS: Column<R>[] = [
  col('Mes', 12, 'text', (r) => r.periodo),
  col('CFDI Emitidos', 14, 'int', (r) => r.emitidos),
  col('CFDI Recibidos', 15, 'int', (r) => r.recibidos),
  col('Base 16% Emitidos', 19, 'money', (r) => r.base16Emitidos),
  col('Base 16% Recibidos', 19, 'money', (r) => r.base16Recibidos),
  col('Base 8% Emitidos', 18, 'money', (r) => r.base8Emitidos),
  col('Base 8% Recibidos', 18, 'money', (r) => r.base8Recibidos),
  col('Base 0% Emitidos', 18, 'money', (r) => r.base0Emitidos),
  col('Base 0% Recibidos', 18, 'money', (r) => r.base0Recibidos),
  col('Exento Emitidos', 17, 'money', (r) => r.exentoEmitidos),
  col('Exento Recibidos', 17, 'money', (r) => r.exentoRecibidos),
  col('IVA Trasladado', 17, 'money', (r) => r.ivaTrasladado),
  col('IVA Acreditable', 17, 'money', (r) => r.ivaAcreditable),
  col('IVA Retenido a Favor', 21, 'money', (r) => r.ivaRetenido),
  col('IVA por Pagar / A Favor (estimado)', 33, 'money', (r) => r.ivaPorPagar),
  col('ISR Retenido por Clientes', 25, 'money', (r) => r.retencionIsrEmitidos),
  col('Retenciones ISR a Proveedores', 29, 'money', (r) => r.retencionIsrRecibidos),
  col('Retenciones IVA a Proveedores', 29, 'money', (r) => r.retencionIvaRecibidos),
  col('Total Emitidos', 17, 'money', (r) => r.totalEmitidos),
  col('Total Recibidos', 17, 'money', (r) => r.totalRecibidos),
  col('IVA Cobrado en REP (informativo)', 31, 'money', (r) => r.ivaCobradoRep),
  col('IVA Pagado en REP (informativo)', 31, 'money', (r) => r.ivaPagadoRep),
  col('Nómina (informativo)', 21, 'money', (r) => r.nomina),
];

export const NOTA_FORMULA =
  'IVA por pagar estimado = IVA trasladado − IVA acreditable − IVA retenido por clientes. Un resultado negativo es saldo a favor.';
export const NOTA_CRITERIO =
  'Importes en MXN por fecha de emisión, netos de notas de crédito y sin UUID duplicados. No es un cálculo por flujo de efectivo: el IVA de las facturas PPD se causa o acredita al pagarse.';

export const RFC_COLUMNS: Column<DesgloseRfc>[] = [
  col('RFC', 16, 'text', (r) => r.rfc),
  col('Nombre', 42, 'text', (r) => r.nombre),
  col('Clasificación', 14, 'text', (r) => r.clasificacion),
  col('CFDI', 9, 'int', (r) => r.facturas),
  col('Subtotal', 17, 'money', (r) => r.subtotal),
  col('IVA', 16, 'money', (r) => r.iva),
  col('Retención ISR', 16, 'money', (r) => r.retencionIsr),
  col('Retención IVA', 16, 'money', (r) => r.retencionIva),
  col('Total', 17, 'money', (r) => r.total),
];
