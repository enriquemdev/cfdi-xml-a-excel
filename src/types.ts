export type TipoComprobante = 'I' | 'E' | 'P' | 'N' | 'T';

export interface Emisor {
  rfc: string;
  nombre: string;
  regimenFiscal: string;
}

export interface Receptor {
  rfc: string;
  nombre: string;
  usoCfdi: string;
  domicilioFiscal: string;
  regimenFiscal: string;
}

export interface Timbre {
  /** Siempre en MAYÚSCULAS. */
  uuid: string;
  fechaTimbrado: string;
  rfcProvCertif: string;
}

/** Bases e impuestos por tasa, en la moneda original del documento. */
export interface Desglose {
  base16: number;
  iva16: number;
  base8: number;
  iva8: number;
  base0: number;
  baseExenta: number;
  /** IVA a cualquier otra tasa; en la práctica 0, pero nunca se descarta en silencio. */
  ivaOtrasTasas: number;
  ieps: number;
  retencionIsr: number;
  retencionIva: number;
}

export interface Impuestos extends Desglose {
  retencionIeps: number;
  /** Complemento de impuestos locales (p. ej. impuesto sobre hospedaje). */
  trasladosLocales: number;
  retencionesLocales: number;
  /** Incluyen impuestos federales y locales. */
  totalTraslados: number;
  totalRetenciones: number;
}

export interface Concepto {
  claveProdServ: string;
  noIdentificacion: string;
  cantidad: number;
  claveUnidad: string;
  unidad: string;
  descripcion: string;
  valorUnitario: number;
  importe: number;
  descuento: number;
  objetoImp: string;
  /** Suma de cfdi:Impuestos del concepto; null si no trae ese nodo. */
  impuestos: Desglose | null;
}

export interface DoctoRelacionado {
  /** UUID en MAYÚSCULAS. */
  idDocumento: string;
  serie: string;
  folio: string;
  monedaDR: string;
  numParcialidad: string;
  impSaldoAnt: number;
  impPagado: number;
  impSaldoInsoluto: number;
  objetoImpDR: string;
  /** Unidades de MonedaDR por una de MonedaP: EquivalenciaDR en el REP 2.0, TipoCambioDR en el 1.0. */
  equivalencia: number | null;
  /** pago20:ImpuestosDR, en MonedaDR. El REP 1.0 no lo trae. */
  impuestos: Desglose | null;
}

export interface Pago {
  fechaPago: string;
  formaDePago: string;
  moneda: string;
  tipoCambio: number | null;
  monto: number;
  documentos: DoctoRelacionado[];
}

/** pago20:Totales. El SAT exige que estos importes vengan en MXN. */
export interface TotalesPagos {
  montoTotalPagos: number;
  totalTrasladosBaseIva16: number;
  totalTrasladosImpuestoIva16: number;
  totalTrasladosBaseIva8: number;
  totalTrasladosImpuestoIva8: number;
  totalTrasladosBaseIva0: number;
  totalTrasladosBaseIvaExento: number;
  totalRetencionesIva: number;
  totalRetencionesIsr: number;
  totalRetencionesIeps: number;
}

export interface ComplementoPagos {
  version: '1.0' | '2.0';
  totales: TotalesPagos | null;
  pagos: Pago[];
}

export interface Nomina {
  tipoNomina: string;
  fechaPago: string;
  totalPercepciones: number;
  totalDeducciones: number;
  totalOtrosPagos: number;
}

export interface CfdiRelacionado {
  /** Clave de c_TipoRelacion: 01 nota de crédito, 04 sustitución, 07 anticipo… */
  tipoRelacion: string;
  /** Siempre en MAYÚSCULAS. */
  uuid: string;
}

/** Encontrada en cfdi:Addenda, que no tiene formato oficial. */
export interface OrdenCompra {
  numero: string;
  /** Elemento o atributo de donde salió, para poder comprobarlo en el XML. */
  campo: string;
}

export interface Cfdi {
  archivo: string;
  version: string;
  tipo: TipoComprobante;
  serie: string;
  folio: string;
  /** Fecha local tal como viene en el XML: YYYY-MM-DDTHH:mm:ss. */
  fecha: string;
  moneda: string;
  tipoCambio: number | null;
  formaPago: string;
  metodoPago: string;
  lugarExpedicion: string;
  exportacion: string;
  condicionesDePago: string;
  subTotal: number;
  descuento: number;
  total: number;
  emisor: Emisor;
  receptor: Receptor;
  timbre: Timbre | null;
  impuestos: Impuestos;
  conceptos: Concepto[];
  relacionados: CfdiRelacionado[];
  ordenesCompra: OrdenCompra[];
  complementoPagos: ComplementoPagos | null;
  nomina: Nomina | null;
}

export interface ParseError {
  archivo: string;
  motivo: string;
}

export interface XmlFile {
  name: string;
  content: string;
}

export interface BatchResult {
  cfdis: Cfdi[];
  errors: ParseError[];
}
