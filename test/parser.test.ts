import { describe, expect, it } from 'vitest';
import { parseBatch, parseCfdi } from '../src/cfdiParser.js';
import { DEMO_FILES } from './ejemplos.js';
import { cfdi, fixture, xml } from './helpers.js';

const demo = (n: string) => {
  const file = DEMO_FILES.find((f) => f.name.startsWith(n));
  if (!file) throw new Error(n);
  return parseCfdi(file.name, file.content);
};

describe('encabezado', () => {
  it('lee un CFDI 4.0', () => {
    expect(demo('01')).toMatchObject({
      version: '4.0', tipo: 'I', serie: 'A', folio: '0101', fecha: '2026-10-05T10:15:00', moneda: 'MXN',
      formaPago: '03', metodoPago: 'PUE', lugarExpedicion: '37160', exportacion: '01', condicionesDePago: 'Contado',
      subTotal: 10000, descuento: 0, total: 11600,
      emisor: { rfc: 'EKU9003173C9', nombre: 'EMPRESA DEMO DEL BAJIO', regimenFiscal: '601' },
      receptor: {
        rfc: 'IIA040805DZ4', nombre: 'INDUSTRIAS FICTICIAS DEL NORTE', usoCfdi: 'G03',
        domicilioFiscal: '64000', regimenFiscal: '601',
      },
      timbre: {
        uuid: 'DE300000-0000-4000-8000-000000000001', fechaTimbrado: '2026-10-05T10:15:42', rfcProvCertif: 'SPR190613I52',
      },
    });
  });

  it('lee un CFDI 3.3, con entidades y UUID en minúsculas', () => {
    const c = parseCfdi('33.xml', fixture('cfdi33.xml'));
    expect(c).toMatchObject({
      version: '3.3', folio: '0009', metodoPago: 'PPD',
      receptor: { rfc: 'H&E951128469', nombre: 'HERRERIA & ELÉCTRICOS FICTICIOS' },
      timbre: { uuid: 'AAAA1111-0000-4000-8000-000000000033' },
    });
    expect(c.conceptos[0]).toMatchObject({ noIdentificacion: '00045', descripcion: 'Producto gravado "especial"' });
  });

  it.each(['cfdi', 'x', ''])('resuelve por URI con el prefijo "%s"', (prefix) => {
    const c = cfdi({
      prefix,
      impuestos: '<c:Impuestos><c:Traslados><c:Traslado Base="10" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="1.60"/></c:Traslados></c:Impuestos>',
    });
    expect(c.folio).toBe('0012');
    expect(c.impuestos.iva16).toBe(1.6);
    expect(c.timbre?.uuid).toBe('ABCD0000-0000-4000-8000-000000000001');
  });

  it('acepta BOM, sin timbre y moneda extranjera', () => {
    const c = parseCfdi('b.xml', `\uFEFF${xml({ uuid: null, attrs: { Moneda: 'USD', TipoCambio: '18.5' } })}`);
    expect(c).toMatchObject({ timbre: null, moneda: 'USD', tipoCambio: 18.5 });
  });

  it('clasifica nómina 1.2 sin fallar', () => {
    const c = cfdi({
      attrs: { TipoDeComprobante: 'N' },
      complemento: '<n:Nomina xmlns:n="http://www.sat.gob.mx/nomina12" Version="1.2" TipoNomina="O" FechaPago="2026-10-15" TotalPercepciones="1200" TotalDeducciones="200"/>',
    });
    expect(c.tipo).toBe('N');
    expect(c.nomina).toMatchObject({ totalPercepciones: 1200, totalDeducciones: 200 });
  });
});

describe('impuestos', () => {
  const t = (imp: string, tasa: string, base: string, importe: string) =>
    `<c:Traslado Base="${base}" Impuesto="${imp}" TipoFactor="Tasa" TasaOCuota="${tasa}" Importe="${importe}"/>`;
  const traslados = [
    t('002', '0.160000', '1000', '160'),
    t('002', '0.080000', '500', '40'),
    t('002', '0.000000', '300', '0'),
    '<c:Traslado Base="200" Impuesto="002" TipoFactor="Exento"/>',
    t('003', '0.265000', '100', '26.5'),
  ].join('');
  const retenciones =
    '<c:Retencion Impuesto="001" Importe="100"/><c:Retencion Impuesto="002" Importe="106.67"/>';
  const bloque = `<c:Impuestos><c:Retenciones>${retenciones}</c:Retenciones><c:Traslados>${traslados}</c:Traslados></c:Impuestos>`;
  const esperado = {
    base16: 1000, iva16: 160, base8: 500, iva8: 40, base0: 300, baseExenta: 200, ieps: 26.5,
    retencionIsr: 100, retencionIva: 106.67, totalTraslados: 226.5, totalRetenciones: 206.67,
  };

  it('separa 16%, 8%, 0%, exento, IEPS y retenciones a nivel comprobante', () => {
    expect(cfdi({ impuestos: bloque }).impuestos).toMatchObject(esperado);
  });

  it('suma los conceptos si falta el nivel comprobante', () => {
    expect(cfdi({ conceptos: `<c:Concepto Importe="1">${bloque}</c:Concepto>` }).impuestos).toMatchObject(esperado);
  });

  it('no duplica cuando existen ambos niveles', () => {
    const c = cfdi({ impuestos: bloque, conceptos: `<c:Concepto Importe="1">${bloque}</c:Concepto>` });
    expect(c.impuestos).toMatchObject(esperado);
  });

  it('en 3.3 toma bases y exento de los conceptos', () => {
    expect(parseCfdi('33.xml', fixture('cfdi33.xml')).impuestos).toMatchObject({
      base16: 1000, iva16: 160, baseExenta: 500, totalTraslados: 160,
    });
  });

  it('lee impuestos locales', () => {
    const c = cfdi({
      complemento: '<l:ImpuestosLocales xmlns:l="http://www.sat.gob.mx/implocal" version="1.0" TotaldeRetenciones="0" TotaldeTraslados="30.00"/>',
    });
    expect(c.impuestos).toMatchObject({ trasladosLocales: 30, totalTraslados: 30 });
  });
});

it('lee los CFDI relacionados con su tipo de relación', () => {
  expect(demo('04').relacionados).toEqual([{ tipoRelacion: '01', uuid: 'DE300000-0000-4000-8000-000000000001' }]);
  expect(demo('01').relacionados).toEqual([]);
});

it('extrae los conceptos', () => {
  const { conceptos } = demo('06');
  expect(conceptos).toHaveLength(2);
  expect(conceptos[0]).toEqual({
    claveProdServ: '44121600', noIdentificacion: 'PAP-77', cantidad: 40, claveUnidad: 'H87', unidad: 'Pieza',
    descripcion: 'Paquete de artículos de oficina', valorUnitario: 100, importe: 4000, descuento: 500, objetoImp: '02',
    impuestos: {
      base16: 3500, iva16: 560, base8: 0, iva8: 0, base0: 0, baseExenta: 0, ivaOtrasTasas: 0, ieps: 0, retencionIsr: 0, retencionIva: 0,
    },
  });
});

describe('complemento de pagos', () => {
  it('REP 2.0 con totales', () => {
    const cp = demo('07').complementoPagos;
    expect(cp?.version).toBe('2.0');
    expect(cp?.totales).toMatchObject({ montoTotalPagos: 29000, totalTrasladosImpuestoIva16: 4000 });
    expect(cp?.pagos[0]).toMatchObject({ fechaPago: '2026-11-09T12:00:00', formaDePago: '03', moneda: 'MXN', tipoCambio: 1, monto: 29000 });
    expect(cp?.pagos[0]?.documentos[0]).toEqual({
      idDocumento: 'DE300000-0000-4000-8000-000000000002', serie: 'A', folio: '0102', monedaDR: 'MXN',
      numParcialidad: '1', impSaldoAnt: 29000, impPagado: 29000, impSaldoInsoluto: 0, objetoImpDR: '02', equivalencia: 1,
      impuestos: {
        base16: 25000, iva16: 4000, base8: 0, iva8: 0, base0: 0, baseExenta: 0, ivaOtrasTasas: 0, ieps: 0, retencionIsr: 0, retencionIva: 0,
      },
    });
  });

  it('REP 1.0', () => {
    const cp = parseCfdi('rep10.xml', fixture('rep10.xml')).complementoPagos;
    expect(cp).toMatchObject({ version: '1.0', totales: null });
    expect(cp?.pagos[0]?.documentos[0]).toMatchObject({
      idDocumento: 'AAAA1111-0000-4000-8000-000000000033', numParcialidad: '2', impSaldoAnt: 1500, impPagado: 1000, impSaldoInsoluto: 500, equivalencia: null, impuestos: null,
    });
  });
});

it('registra archivos inválidos y continúa el lote', () => {
  const { cfdis, errors } = parseBatch([
    { name: 'vacio.xml', content: '  ' },
    { name: 'roto.xml', content: xml().slice(0, 300) },
    { name: 'texto.xml', content: 'hola' },
    { name: 'otro.xml', content: '<nota><a/></nota>' },
    { name: 'ajeno.xml', content: '<Comprobante xmlns="http://ejemplo.mx" Version="4.0"/>' },
    { name: 'v32.xml', content: '<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/3" version="3.2"/>' },
    { name: 'bueno.xml', content: xml() },
  ]);
  expect(cfdis.map((c) => c.archivo)).toEqual(['bueno.xml']);
  expect(errors.map((e) => e.archivo)).toEqual(['vacio.xml', 'roto.xml', 'texto.xml', 'otro.xml', 'ajeno.xml', 'v32.xml']);
  expect(errors[0]?.motivo).toMatch(/vacío/);
  expect(errors[1]?.motivo).toMatch(/mal formado/);
  expect(errors[3]?.motivo).toMatch(/<nota>/);
  expect(errors[5]?.motivo).toMatch(/3\.2/);
});
