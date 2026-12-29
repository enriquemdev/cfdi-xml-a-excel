import { round2 } from './money.js';
import type { Cfdi } from './types.js';

export type Clasificacion = 'Emitido' | 'Recibido' | 'Ajeno';

export interface CfdiClasificado {
  /** Posición en el lote; identifica al CFDI aunque se repitan nombre o UUID. */
  indice: number;
  cfdi: Cfdi;
  clasificacion: Clasificacion;
  /** Segunda aparición (o posterior) de un UUID: no se suma en ningún total. */
  duplicado: boolean;
  /** YYYY-MM de la fecha del comprobante. */
  periodo: string;
  contraparteRfc: string;
  contraparteNombre: string;
}

/** Importes en MXN, netos de notas de crédito y sin duplicados. */
export interface ResumenMensual {
  periodo: string;
  emitidos: number;
  recibidos: number;
  base16Emitidos: number;
  base16Recibidos: number;
  base8Emitidos: number;
  base8Recibidos: number;
  base0Emitidos: number;
  base0Recibidos: number;
  exentoEmitidos: number;
  exentoRecibidos: number;
  ivaTrasladado: number;
  ivaAcreditable: number;
  /** IVA que los clientes retuvieron a Mi RFC. */
  ivaRetenido: number;
  /** Positivo: por pagar. Negativo: a favor. */
  ivaPorPagar: number;
  retencionIsrEmitidos: number;
  retencionIsrRecibidos: number;
  retencionIvaRecibidos: number;
  totalEmitidos: number;
  totalRecibidos: number;
  /** Informativos, desde pago20:Totales. No entran en la fórmula. */
  ivaCobradoRep: number;
  ivaPagadoRep: number;
  /** Informativo: la nómina no es ingreso ni gasto facturado. */
  nomina: number;
}

export interface DesgloseRfc {
  rfc: string;
  nombre: string;
  clasificacion: Clasificacion;
  facturas: number;
  subtotal: number;
  iva: number;
  retencionIsr: number;
  retencionIva: number;
  total: number;
}

export interface Analisis {
  miRfc: string;
  /** Todos los CFDI, incluidos los duplicados (marcados). */
  filas: CfdiClasificado[];
  resumen: ResumenMensual[];
  porRfc: DesgloseRfc[];
}

export const SIN_FECHA = 'Sin fecha';

const RFC_GENERICOS = new Set(['XAXX010101000', 'XEXX010101000']);

export const normalizeRfc = (rfc: string): string => rfc.trim().toUpperCase();

export const isValidRfc = (rfc: string): boolean =>
  /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/.test(normalizeRfc(rfc));

/**
 * RFC más frecuente como emisor o receptor. Los genéricos del SAT solo ganan si no hay otro.
 * Empate: el que más veces es emisor y, después, orden alfabético.
 */
export function suggestMiRfc(cfdis: readonly Cfdi[]): string {
  const counts = new Map<string, { total: number; emisor: number }>();
  const add = (raw: string, emisor: number) => {
    const rfc = normalizeRfc(raw);
    if (!rfc) return;
    const c = counts.get(rfc) ?? { total: 0, emisor: 0 };
    counts.set(rfc, { total: c.total + 1, emisor: c.emisor + emisor });
  };
  for (const c of cfdis) {
    add(c.emisor.rfc, 1);
    add(c.receptor.rfc, 0);
  }
  const [best] = [...counts].sort(
    ([a, x], [b, y]) =>
      Number(RFC_GENERICOS.has(a)) - Number(RFC_GENERICOS.has(b)) ||
      y.total - x.total ||
      y.emisor - x.emisor ||
      (a < b ? -1 : 1),
  );
  return best?.[0] ?? '';
}

export function classify(cfdi: Cfdi, miRfc: string): Clasificacion {
  const mine = normalizeRfc(miRfc);
  if (mine && normalizeRfc(cfdi.emisor.rfc) === mine) return 'Emitido';
  if (mine && normalizeRfc(cfdi.receptor.rfc) === mine) return 'Recibido';
  return 'Ajeno';
}

/** XXX es la moneda de los comprobantes sin importe (REP y traslado). */
export const esExtranjera = (c: Cfdi) => c.moneda !== 'MXN' && c.moneda !== 'XXX';

export const factorMxn = (c: Cfdi): number =>
  esExtranjera(c) && c.tipoCambio && c.tipoCambio > 0 ? c.tipoCambio : 1;

export const totalIva = (c: Cfdi): number =>
  c.impuestos.iva16 + c.impuestos.iva8 + c.impuestos.ivaOtrasTasas;

/** Las notas de crédito restan. Solo los tipos I y E afectan ingresos, gastos e IVA. */
const signo = (c: Cfdi): number => (c.tipo === 'I' ? 1 : c.tipo === 'E' ? -1 : 0);

export function clasificarLote(cfdis: readonly Cfdi[], miRfc: string): CfdiClasificado[] {
  const vistos = new Set<string>();
  return cfdis.map((cfdi, indice) => {
    const uuid = cfdi.timbre?.uuid;
    const duplicado = uuid !== undefined && vistos.has(uuid);
    if (uuid) vistos.add(uuid);
    const clasificacion = classify(cfdi, miRfc);
    const contraparte = clasificacion === 'Recibido' ? cfdi.emisor : cfdi.receptor;
    return {
      indice,
      cfdi,
      clasificacion,
      duplicado,
      periodo: /^\d{4}-\d{2}/.exec(cfdi.fecha)?.[0] ?? SIN_FECHA,
      contraparteRfc: contraparte.rfc,
      contraparteNombre: contraparte.nombre,
    };
  });
}

type CampoNumerico = Exclude<keyof ResumenMensual, 'periodo'>;

const resumenVacio = (): Record<CampoNumerico, number> => ({
  emitidos: 0,
  recibidos: 0,
  base16Emitidos: 0,
  base16Recibidos: 0,
  base8Emitidos: 0,
  base8Recibidos: 0,
  base0Emitidos: 0,
  base0Recibidos: 0,
  exentoEmitidos: 0,
  exentoRecibidos: 0,
  ivaTrasladado: 0,
  ivaAcreditable: 0,
  ivaRetenido: 0,
  ivaPorPagar: 0,
  retencionIsrEmitidos: 0,
  retencionIsrRecibidos: 0,
  retencionIvaRecibidos: 0,
  totalEmitidos: 0,
  totalRecibidos: 0,
  ivaCobradoRep: 0,
  ivaPagadoRep: 0,
  nomina: 0,
});

function redondear<T extends object>(row: T): T {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, typeof v === 'number' ? round2(v) : v]),
  ) as T;
}

export function buildResumen(filas: readonly CfdiClasificado[]): ResumenMensual[] {
  const meses = new Map<string, Record<CampoNumerico, number>>();
  for (const { cfdi, clasificacion, duplicado, periodo } of filas) {
    if (duplicado || clasificacion === 'Ajeno') continue;
    let m = meses.get(periodo);
    if (!m) meses.set(periodo, (m = resumenVacio()));

    const emitido = clasificacion === 'Emitido';
    m[emitido ? 'emitidos' : 'recibidos'] += 1;

    const totales = cfdi.complementoPagos?.totales;
    if (cfdi.tipo === 'P' && totales) {
      m[emitido ? 'ivaCobradoRep' : 'ivaPagadoRep'] +=
        totales.totalTrasladosImpuestoIva16 + totales.totalTrasladosImpuestoIva8;
    }
    if (cfdi.tipo === 'N') m.nomina += cfdi.total * factorMxn(cfdi);

    const f = signo(cfdi) * factorMxn(cfdi);
    if (f === 0) continue;
    const i = cfdi.impuestos;
    m[emitido ? 'base16Emitidos' : 'base16Recibidos'] += i.base16 * f;
    m[emitido ? 'base8Emitidos' : 'base8Recibidos'] += i.base8 * f;
    m[emitido ? 'base0Emitidos' : 'base0Recibidos'] += i.base0 * f;
    m[emitido ? 'exentoEmitidos' : 'exentoRecibidos'] += i.baseExenta * f;
    m[emitido ? 'ivaTrasladado' : 'ivaAcreditable'] += totalIva(cfdi) * f;
    m[emitido ? 'ivaRetenido' : 'retencionIvaRecibidos'] += i.retencionIva * f;
    m[emitido ? 'retencionIsrEmitidos' : 'retencionIsrRecibidos'] += i.retencionIsr * f;
    m[emitido ? 'totalEmitidos' : 'totalRecibidos'] += cfdi.total * f;
  }
  return [...meses]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([periodo, valores]) => {
      const m = redondear(valores);
      return {
        periodo,
        ...m,
        ivaPorPagar: round2(m.ivaTrasladado - m.ivaAcreditable - m.ivaRetenido),
      };
    });
}

/** Suma de todos los meses; `periodo` queda como "Total". */
export function totalizarResumen(resumen: readonly ResumenMensual[]): ResumenMensual {
  const total = resumenVacio();
  for (const mes of resumen) {
    for (const campo of Object.keys(total) as CampoNumerico[]) total[campo] += mes[campo];
  }
  return { periodo: 'Total', ...redondear(total) };
}

export function buildPorRfc(filas: readonly CfdiClasificado[]): DesgloseRfc[] {
  const grupos = new Map<string, DesgloseRfc>();
  for (const { cfdi, clasificacion, duplicado, contraparteRfc, contraparteNombre } of filas) {
    const f = signo(cfdi) * factorMxn(cfdi);
    if (duplicado || clasificacion === 'Ajeno' || f === 0) continue;
    const nombre = contraparteNombre.replace(/\s+/g, ' ');
    const key = [clasificacion, contraparteRfc, nombre.toUpperCase()].join('|');
    let g = grupos.get(key);
    if (!g) {
      g = {
        rfc: contraparteRfc,
        nombre,
        clasificacion,
        facturas: 0,
        subtotal: 0,
        iva: 0,
        retencionIsr: 0,
        retencionIva: 0,
        total: 0,
      };
      grupos.set(key, g);
    }
    g.facturas += 1;
    g.subtotal += (cfdi.subTotal - cfdi.descuento) * f;
    g.iva += totalIva(cfdi) * f;
    g.retencionIsr += cfdi.impuestos.retencionIsr * f;
    g.retencionIva += cfdi.impuestos.retencionIva * f;
    g.total += cfdi.total * f;
  }
  return [...grupos.values()]
    .map(redondear)
    .sort(
      (a, b) =>
        a.clasificacion.localeCompare(b.clasificacion) || b.total - a.total || a.rfc.localeCompare(b.rfc),
    );
}

export function analizar(cfdis: readonly Cfdi[], miRfc: string = suggestMiRfc(cfdis)): Analisis {
  const filas = clasificarLote(cfdis, miRfc);
  return {
    miRfc: normalizeRfc(miRfc),
    filas,
    resumen: buildResumen(filas),
    porRfc: buildPorRfc(filas),
  };
}
