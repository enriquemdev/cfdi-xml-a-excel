import { readFileSync } from 'node:fs';
import { parseCfdi } from '../src/cfdiParser.js';
import type { Cfdi } from '../src/types.js';

export const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

export const MI_RFC = 'EKU9003173C9';

interface Options {
  /** Prefijo de CFDI; '' usa el espacio de nombres por defecto. */
  prefix?: string;
  attrs?: Record<string, string>;
  emisor?: string;
  receptor?: string;
  /** Hijos del comprobante; `c:` se sustituye por el prefijo elegido. */
  impuestos?: string;
  conceptos?: string;
  complemento?: string;
  /** null = sin timbre. */
  uuid?: string | null;
}

export function xml(o: Options = {}): string {
  const p = o.prefix === undefined ? 'cfdi:' : o.prefix && `${o.prefix}:`;
  const xmlns = p ? `xmlns:${p.slice(0, -1)}` : 'xmlns';
  const attrs = {
    Version: '4.0', Serie: 'A', Folio: '0012', Fecha: '2026-10-05T10:00:00', SubTotal: '1000.00', Moneda: 'MXN',
    Total: '1000.00', TipoDeComprobante: 'I', MetodoPago: 'PUE', FormaPago: '03', Exportacion: '01',
    LugarExpedicion: '01000', ...o.attrs,
  };
  const uuid = o.uuid === undefined ? 'abcd0000-0000-4000-8000-000000000001' : o.uuid;
  const timbre = uuid
    ? `<t:TimbreFiscalDigital xmlns:t="http://www.sat.gob.mx/TimbreFiscalDigital" UUID="${uuid}" FechaTimbrado="2026-10-05T10:01:00" RfcProvCertif="SPR190613I52"/>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?><c:Comprobante ${xmlns}="http://www.sat.gob.mx/cfd/4" ${Object.entries(attrs)
    .map(([k, v]) => `${k}="${v}"`)
    .join(' ')}>
    <c:Emisor Rfc="${o.emisor ?? MI_RFC}" Nombre="EMISOR DEMO" RegimenFiscal="601"/>
    <c:Receptor Rfc="${o.receptor ?? 'IIA040805DZ4'}" Nombre="RECEPTOR DEMO" DomicilioFiscalReceptor="01000" RegimenFiscalReceptor="601" UsoCFDI="G03"/>
    <c:Conceptos>${o.conceptos ?? ''}</c:Conceptos>${o.impuestos ?? ''}
    <c:Complemento>${o.complemento ?? ''}${timbre}</c:Complemento></c:Comprobante>`.replace(/(<\/?)c:/g, `$1${p}`);
}

export const cfdi = (o: Options = {}, archivo = 'a.xml'): Cfdi => parseCfdi(archivo, xml(o));
