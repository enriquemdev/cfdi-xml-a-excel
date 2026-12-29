import type {
  BatchResult,
  Cfdi,
  CfdiRelacionado,
  ComplementoPagos,
  Concepto,
  Desglose,
  Impuestos,
  Nomina,
  Pago,
  Timbre,
  TipoComprobante,
  XmlFile,
} from './types.js';
import { round2 } from './money.js';
import { ordenesDeCompra } from './ordenCompra.js';
import { parseXml, type XmlNode } from './xmlTree.js';

/** URI → prefijo convencional (respaldo cuando el XML no declara el xmlns). */
const NS = {
  cfdi: ['http://www.sat.gob.mx/cfd/4', 'http://www.sat.gob.mx/cfd/3'],
  tfd: ['http://www.sat.gob.mx/TimbreFiscalDigital'],
  pago10: ['http://www.sat.gob.mx/Pagos'],
  pago20: ['http://www.sat.gob.mx/Pagos20'],
  nomina12: ['http://www.sat.gob.mx/nomina12'],
  implocal: ['http://www.sat.gob.mx/implocal'],
} as const;
type NsKey = keyof typeof NS;

const TIPOS: readonly string[] = ['I', 'E', 'P', 'N', 'T'];

/** Error con un motivo que se puede mostrar tal cual al usuario. */
class CfdiError extends Error {}

function is(node: XmlNode, ns: NsKey, name: string): boolean {
  if (node.name !== name) return false;
  return node.ns ? (NS[ns] as readonly string[]).includes(node.ns) : node.prefix === ns;
}

const kids = (node: XmlNode | undefined, ns: NsKey, name: string): XmlNode[] =>
  node ? node.children.filter((c) => is(c, ns, name)) : [];

const kid = (node: XmlNode | undefined, ns: NsKey, name: string): XmlNode | undefined =>
  node?.children.find((c) => is(c, ns, name));

const str = (node: XmlNode | undefined, attr: string): string => node?.attrs[attr]?.trim() ?? '';

function optNum(node: XmlNode | undefined, attr: string): number | null {
  const text = str(node, attr);
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

const num = (node: XmlNode | undefined, attr: string): number => optNum(node, attr) ?? 0;

type Bucket = 'iva16' | 'iva8' | 'iva0' | 'exento' | 'ivaOtras' | 'ieps' | 'otros';
type Suma = { base: number; importe: number; conBase: boolean };

const sameRate = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** En el complemento de pago los mismos atributos terminan en DR. */
type Sufijo = '' | 'DR';

function bucketOf(traslado: XmlNode, sufijo: Sufijo): Bucket {
  const impuesto = str(traslado, `Impuesto${sufijo}`);
  if (impuesto === '003') return 'ieps';
  if (impuesto !== '002') return 'otros';
  if (str(traslado, `TipoFactor${sufijo}`).toLowerCase() === 'exento') return 'exento';
  const tasa = num(traslado, `TasaOCuota${sufijo}`);
  if (sameRate(tasa, 0.16)) return 'iva16';
  if (sameRate(tasa, 0.08)) return 'iva8';
  if (sameRate(tasa, 0)) return 'iva0';
  return 'ivaOtras';
}

function sumTraslados(nodes: XmlNode[], sufijo: Sufijo = ''): Map<Bucket, Suma> {
  const out = new Map<Bucket, Suma>();
  for (const node of nodes) {
    const bucket = bucketOf(node, sufijo);
    const acc = out.get(bucket) ?? { base: 0, importe: 0, conBase: false };
    const base = optNum(node, `Base${sufijo}`);
    acc.base += base ?? 0;
    acc.conBase ||= base !== null;
    acc.importe += num(node, `Importe${sufijo}`);
    out.set(bucket, acc);
  }
  return out;
}

function sumRetenciones(nodes: XmlNode[], sufijo: Sufijo = ''): Map<string, number> {
  const out = new Map<string, number>();
  for (const node of nodes) {
    const key = str(node, `Impuesto${sufijo}`);
    out.set(key, (out.get(key) ?? 0) + num(node, `Importe${sufijo}`));
  }
  return out;
}

const traslados = (impuestos: XmlNode | undefined) =>
  kids(kid(impuestos, 'cfdi', 'Traslados'), 'cfdi', 'Traslado');
const retenciones = (impuestos: XmlNode | undefined) =>
  kids(kid(impuestos, 'cfdi', 'Retenciones'), 'cfdi', 'Retencion');

function parseImpuestos(root: XmlNode, conceptos: XmlNode[], complementos: XmlNode[]): Impuestos {
  const nodo = kid(root, 'cfdi', 'Impuestos');
  const porConcepto = conceptos.map((c) => kid(c, 'cfdi', 'Impuestos'));

  // Importes: nivel comprobante; si no hay desglose ahí, se suman los conceptos.
  const cabecera = sumTraslados(traslados(nodo));
  const detalle = sumTraslados(porConcepto.flatMap(traslados));
  const usarDetalle = cabecera.size === 0;

  const importe = (b: Bucket) => round2((usarDetalle ? detalle : cabecera).get(b)?.importe ?? 0);

  // Bases: CFDI 3.3 no trae Base ni exentos a nivel comprobante, así que se
  // toman de los conceptos y, como último recurso, se deducen con la tasa.
  const base = (b: Bucket, tasa?: number) => {
    const c = cabecera.get(b);
    if (c?.conBase) return round2(c.base);
    const d = detalle.get(b);
    if (d?.conBase) return round2(d.base);
    return tasa ? round2(importe(b) / tasa) : 0;
  };

  const retCabecera = sumRetenciones(retenciones(nodo));
  const ret = retCabecera.size ? retCabecera : sumRetenciones(porConcepto.flatMap(retenciones));
  const retencion = (clave: string) => round2(ret.get(clave) ?? 0);

  const locales = complementos.flatMap((c) => kids(c, 'implocal', 'ImpuestosLocales'));
  const trasladosLocales = round2(locales.reduce((s, l) => s + num(l, 'TotaldeTraslados'), 0));
  const retencionesLocales = round2(locales.reduce((s, l) => s + num(l, 'TotaldeRetenciones'), 0));

  const buckets: Bucket[] = ['iva16', 'iva8', 'iva0', 'ivaOtras', 'ieps', 'otros'];
  const federalesT =
    cabecera.size || detalle.size
      ? buckets.reduce((s, b) => s + importe(b), 0)
      : num(nodo, 'TotalImpuestosTrasladados');
  const federalesR = ret.size
    ? [...ret.values()].reduce((s, v) => s + v, 0)
    : num(nodo, 'TotalImpuestosRetenidos');

  return {
    base16: base('iva16', 0.16),
    iva16: importe('iva16'),
    base8: base('iva8', 0.08),
    iva8: importe('iva8'),
    base0: base('iva0'),
    baseExenta: base('exento'),
    ivaOtrasTasas: importe('ivaOtras'),
    ieps: importe('ieps'),
    retencionIsr: retencion('001'),
    retencionIva: retencion('002'),
    retencionIeps: retencion('003'),
    trasladosLocales,
    retencionesLocales,
    totalTraslados: round2(federalesT + trasladosLocales),
    totalRetenciones: round2(federalesR + retencionesLocales),
  };
}

function desglose(t: Map<Bucket, Suma>, r: Map<string, number>): Desglose {
  const base = (b: Bucket) => t.get(b)?.base ?? 0;
  const importe = (b: Bucket) => t.get(b)?.importe ?? 0;
  return {
    base16: base('iva16'),
    iva16: importe('iva16'),
    base8: base('iva8'),
    iva8: importe('iva8'),
    base0: base('iva0'),
    baseExenta: base('exento'),
    ivaOtrasTasas: importe('ivaOtras'),
    ieps: importe('ieps'),
    retencionIsr: r.get('001') ?? 0,
    retencionIva: r.get('002') ?? 0,
  };
}

function parseConcepto(node: XmlNode): Concepto {
  const impuestos = kid(node, 'cfdi', 'Impuestos');
  return {
    claveProdServ: str(node, 'ClaveProdServ'),
    noIdentificacion: str(node, 'NoIdentificacion'),
    cantidad: num(node, 'Cantidad'),
    claveUnidad: str(node, 'ClaveUnidad'),
    unidad: str(node, 'Unidad'),
    descripcion: str(node, 'Descripcion'),
    valorUnitario: num(node, 'ValorUnitario'),
    importe: num(node, 'Importe'),
    descuento: num(node, 'Descuento'),
    objetoImp: str(node, 'ObjetoImp'),
    impuestos: impuestos ? desglose(sumTraslados(traslados(impuestos)), sumRetenciones(retenciones(impuestos))) : null,
  };
}

function parseImpuestosDR(documento: XmlNode): Desglose | null {
  const nodo = kid(documento, 'pago20', 'ImpuestosDR');
  if (!nodo) return null;
  return desglose(
    sumTraslados(kids(kid(nodo, 'pago20', 'TrasladosDR'), 'pago20', 'TrasladoDR'), 'DR'),
    sumRetenciones(kids(kid(nodo, 'pago20', 'RetencionesDR'), 'pago20', 'RetencionDR'), 'DR'),
  );
}

const parseRelacionados = (root: XmlNode): CfdiRelacionado[] =>
  kids(root, 'cfdi', 'CfdiRelacionados').flatMap((grupo) =>
    kids(grupo, 'cfdi', 'CfdiRelacionado').map((r) => ({
      tipoRelacion: str(grupo, 'TipoRelacion'),
      uuid: str(r, 'UUID').toUpperCase(),
    })),
  );

function parsePagos(complementos: XmlNode[]): ComplementoPagos | null {
  for (const ns of ['pago20', 'pago10'] as const) {
    const nodo = complementos.map((c) => kid(c, ns, 'Pagos')).find(Boolean);
    if (!nodo) continue;

    const pagos = kids(nodo, ns, 'Pago').map(
      (p): Pago => ({
        fechaPago: str(p, 'FechaPago'),
        formaDePago: str(p, 'FormaDePagoP'),
        moneda: str(p, 'MonedaP'),
        tipoCambio: optNum(p, 'TipoCambioP'),
        monto: num(p, 'Monto'),
        documentos: kids(p, ns, 'DoctoRelacionado').map((d) => ({
          idDocumento: str(d, 'IdDocumento').toUpperCase(),
          serie: str(d, 'Serie'),
          folio: str(d, 'Folio'),
          monedaDR: str(d, 'MonedaDR'),
          numParcialidad: str(d, 'NumParcialidad'),
          impSaldoAnt: num(d, 'ImpSaldoAnt'),
          impPagado: num(d, 'ImpPagado'),
          impSaldoInsoluto: num(d, 'ImpSaldoInsoluto'),
          objetoImpDR: str(d, 'ObjetoImpDR'),
          equivalencia: optNum(d, 'EquivalenciaDR') ?? optNum(d, 'TipoCambioDR'),
          impuestos: parseImpuestosDR(d),
        })),
      }),
    );

    const t = ns === 'pago20' ? kid(nodo, ns, 'Totales') : undefined;
    return {
      version: ns === 'pago20' ? '2.0' : '1.0',
      pagos,
      totales: t
        ? {
            montoTotalPagos: num(t, 'MontoTotalPagos'),
            totalTrasladosBaseIva16: num(t, 'TotalTrasladosBaseIVA16'),
            totalTrasladosImpuestoIva16: num(t, 'TotalTrasladosImpuestoIVA16'),
            totalTrasladosBaseIva8: num(t, 'TotalTrasladosBaseIVA8'),
            totalTrasladosImpuestoIva8: num(t, 'TotalTrasladosImpuestoIVA8'),
            totalTrasladosBaseIva0: num(t, 'TotalTrasladosBaseIVA0'),
            totalTrasladosBaseIvaExento: num(t, 'TotalTrasladosBaseIVAExento'),
            totalRetencionesIva: num(t, 'TotalRetencionesIVA'),
            totalRetencionesIsr: num(t, 'TotalRetencionesISR'),
            totalRetencionesIeps: num(t, 'TotalRetencionesIEPS'),
          }
        : null,
    };
  }
  return null;
}

function parseTimbre(complementos: XmlNode[]): Timbre | null {
  const nodo = complementos.map((c) => kid(c, 'tfd', 'TimbreFiscalDigital')).find(Boolean);
  const uuid = str(nodo, 'UUID').toUpperCase();
  if (!uuid) return null;
  return {
    uuid,
    fechaTimbrado: str(nodo, 'FechaTimbrado'),
    rfcProvCertif: str(nodo, 'RfcProvCertif').toUpperCase(),
  };
}

function parseNomina(complementos: XmlNode[]): Nomina | null {
  const nodo = complementos.map((c) => kid(c, 'nomina12', 'Nomina')).find(Boolean);
  if (!nodo) return null;
  return {
    tipoNomina: str(nodo, 'TipoNomina'),
    fechaPago: str(nodo, 'FechaPago'),
    totalPercepciones: num(nodo, 'TotalPercepciones'),
    totalDeducciones: num(nodo, 'TotalDeducciones'),
    totalOtrosPagos: num(nodo, 'TotalOtrosPagos'),
  };
}

/** Convierte un XML en CFDI. Lanza un Error con mensaje en español si no es procesable. */
export function parseCfdi(archivo: string, content: string): Cfdi {
  const xml = content.replace(/^\uFEFF/, '').trim();
  if (!xml) throw new CfdiError('El archivo está vacío.');

  const root = parseXml(xml);
  if (!root) throw new CfdiError('El XML está mal formado o incompleto; vuelve a descargarlo del SAT.');
  if (!is(root, 'cfdi', 'Comprobante')) {
    throw new CfdiError(
      root.name === 'Comprobante'
        ? 'El comprobante no usa el espacio de nombres de CFDI 3.3 o 4.0 del SAT.'
        : `No es un CFDI (factura electrónica), es un XML de otro tipo: <${root.name}>.`,
    );
  }

  const version = str(root, 'Version') || str(root, 'version');
  if (version !== '3.3' && version !== '4.0') {
    throw new CfdiError(`Versión de CFDI no soportada (${version || 'sin versión'}); solo se aceptan 3.3 y 4.0.`);
  }
  const tipo = str(root, 'TipoDeComprobante').toUpperCase();
  if (!TIPOS.includes(tipo)) {
    throw new CfdiError(`TipoDeComprobante inválido o ausente (${tipo || 'vacío'}).`);
  }
  const emisor = kid(root, 'cfdi', 'Emisor');
  const receptor = kid(root, 'cfdi', 'Receptor');
  if (!str(emisor, 'Rfc') || !str(receptor, 'Rfc')) {
    throw new CfdiError('Falta el RFC del emisor o del receptor.');
  }

  const conceptos = kids(kid(root, 'cfdi', 'Conceptos'), 'cfdi', 'Concepto');
  const complementos = kids(root, 'cfdi', 'Complemento');

  return {
    archivo,
    version,
    tipo: tipo as TipoComprobante,
    serie: str(root, 'Serie'),
    folio: str(root, 'Folio'),
    fecha: str(root, 'Fecha'),
    moneda: str(root, 'Moneda').toUpperCase() || 'MXN',
    tipoCambio: optNum(root, 'TipoCambio'),
    formaPago: str(root, 'FormaPago'),
    metodoPago: str(root, 'MetodoPago').toUpperCase(),
    lugarExpedicion: str(root, 'LugarExpedicion'),
    exportacion: str(root, 'Exportacion'),
    condicionesDePago: str(root, 'CondicionesDePago'),
    subTotal: num(root, 'SubTotal'),
    descuento: num(root, 'Descuento'),
    total: num(root, 'Total'),
    emisor: {
      rfc: str(emisor, 'Rfc').toUpperCase(),
      nombre: str(emisor, 'Nombre'),
      regimenFiscal: str(emisor, 'RegimenFiscal'),
    },
    receptor: {
      rfc: str(receptor, 'Rfc').toUpperCase(),
      nombre: str(receptor, 'Nombre'),
      usoCfdi: str(receptor, 'UsoCFDI'),
      domicilioFiscal: str(receptor, 'DomicilioFiscalReceptor'),
      regimenFiscal: str(receptor, 'RegimenFiscalReceptor'),
    },
    timbre: parseTimbre(complementos),
    impuestos: parseImpuestos(root, conceptos, complementos),
    conceptos: conceptos.map(parseConcepto),
    relacionados: parseRelacionados(root),
    ordenesCompra: ordenesDeCompra(kids(root, 'cfdi', 'Addenda')),
    complementoPagos: parsePagos(complementos),
    nomina: parseNomina(complementos),
  };
}

/** Procesa un lote; un archivo defectuoso nunca detiene a los demás. */
export function parseBatch(files: readonly XmlFile[]): BatchResult {
  const result: BatchResult = { cfdis: [], errors: [] };
  for (const { name, content } of files) {
    try {
      result.cfdis.push(parseCfdi(name, content));
    } catch (error) {
      result.errors.push({
        archivo: name,
        motivo: error instanceof CfdiError ? error.message : 'No se pudo leer el archivo como XML de CFDI.',
      });
    }
  }
  return result;
}
