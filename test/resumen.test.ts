import { describe, expect, it } from 'vitest';
import { analizar, classify, isValidRfc, suggestMiRfc, totalizarResumen } from '../src/resumen.js';
import { parseBatch } from '../src/cfdiParser.js';
import { DEMO_FILES } from './ejemplos.js';
import { MI_RFC, cfdi } from './helpers.js';

const { cfdis: demo, errors } = parseBatch(DEMO_FILES);
const analisis = analizar(demo);
const iva = (base: string, importe: string) =>
  `<c:Impuestos><c:Traslados><c:Traslado Base="${base}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="${importe}"/></c:Traslados></c:Impuestos>`;

describe('Mi RFC', () => {
  it('sugiere el más frecuente', () => {
    expect(errors).toEqual([]);
    expect(demo).toHaveLength(11);
    expect(suggestMiRfc(demo)).toBe(MI_RFC);
    expect(suggestMiRfc([])).toBe('');
  });

  it('desempata igual sin importar el orden y evita RFC genéricos', () => {
    const a = cfdi({ emisor: 'BBB010101AAA', receptor: 'AAA010101AAA' });
    const b = cfdi({ emisor: 'AAA010101AAA', receptor: 'BBB010101AAA' });
    expect(suggestMiRfc([a, b])).toBe('AAA010101AAA');
    expect(suggestMiRfc([b, a])).toBe('AAA010101AAA');
    expect(suggestMiRfc([a])).toBe('BBB010101AAA');
    const ventas = ['AAA010101AAA', 'BBB010101AAA'].map((emisor) => cfdi({ emisor, receptor: 'XAXX010101000' }));
    expect(suggestMiRfc(ventas)).toBe('AAA010101AAA');
  });

  it('clasifica sin distinguir mayúsculas ni espacios', () => {
    const c = cfdi();
    expect(classify(c, ' eku9003173c9 ')).toBe('Emitido');
    expect(classify(c, 'iia040805dz4')).toBe('Recibido');
    expect(classify(c, 'XIA190128J61')).toBe('Ajeno');
    expect(classify(c, '')).toBe('Ajeno');
  });

  it('valida la forma del RFC', () => {
    expect(isValidRfc('h&e951128469')).toBe(true);
    expect(isValidRfc('EKU900')).toBe(false);
  });
});

describe('resumen mensual', () => {
  it('cuadra con la demo', () => {
    expect(analisis.resumen).toEqual([
      {
        periodo: '2026-10', emitidos: 4, recibidos: 2,
        base16Emitidos: 42000, base16Recibidos: 17000, base8Emitidos: 0, base8Recibidos: 0,
        base0Emitidos: 0, base0Recibidos: 0, exentoEmitidos: 0, exentoRecibidos: 0,
        ivaTrasladado: 6720, ivaAcreditable: 2720, ivaRetenido: 0, ivaPorPagar: 4000,
        retencionIsrEmitidos: 0, retencionIsrRecibidos: 1200, retencionIvaRecibidos: 1280,
        totalEmitidos: 48720, totalRecibidos: 17240, ivaCobradoRep: 0, ivaPagadoRep: 0, nomina: 0,
      },
      {
        periodo: '2026-11', emitidos: 1, recibidos: 3,
        base16Emitidos: 0, base16Recibidos: 3000, base8Emitidos: 0, base8Recibidos: 0,
        base0Emitidos: 0, base0Recibidos: 1000, exentoEmitidos: 0, exentoRecibidos: 0,
        ivaTrasladado: 0, ivaAcreditable: 480, ivaRetenido: 0, ivaPorPagar: -480,
        retencionIsrEmitidos: 0, retencionIsrRecibidos: 0, retencionIvaRecibidos: 0,
        totalEmitidos: 0, totalRecibidos: 4480, ivaCobradoRep: 4000, ivaPagadoRep: 400, nomina: 0,
      },
    ]);
    expect(totalizarResumen(analisis.resumen)).toMatchObject({ periodo: 'Total', ivaPorPagar: 3520, totalEmitidos: 48720 });
  });

  it('resta el IVA que los clientes retuvieron', () => {
    const c = cfdi({
      attrs: { Total: '1053.33' },
      impuestos: '<c:Impuestos><c:Retenciones><c:Retencion Impuesto="002" Importe="106.67"/></c:Retenciones><c:Traslados><c:Traslado Base="1000" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.16" Importe="160"/></c:Traslados></c:Impuestos>',
    });
    expect(analizar([c], MI_RFC).resumen[0]).toMatchObject({ ivaTrasladado: 160, ivaRetenido: 106.67, ivaPorPagar: 53.33 });
  });

  it('convierte moneda extranjera', () => {
    const c = cfdi({ attrs: { Moneda: 'USD', TipoCambio: '20', Total: '1160' }, impuestos: iva('1000', '160') });
    expect(analizar([c], MI_RFC).resumen[0]).toMatchObject({ base16Emitidos: 20000, ivaTrasladado: 3200, totalEmitidos: 23200 });
  });

  it('nómina, traslado y ajenos no suman ingresos', () => {
    const cs = [
      cfdi({ attrs: { TipoDeComprobante: 'N' }, uuid: 'n' }),
      cfdi({ attrs: { TipoDeComprobante: 'T' }, uuid: 't' }),
      cfdi({ emisor: 'XIA190128J61', uuid: 'x' }),
    ];
    const a = analizar(cs, MI_RFC);
    expect(a.resumen).toHaveLength(1);
    expect(a.resumen[0]).toMatchObject({ emitidos: 2, totalEmitidos: 0, nomina: 1000 });
    expect(a.porRfc).toEqual([]);
  });
});

it('desglosa por RFC neto de notas de crédito y sin duplicados', () => {
  expect(analisis.porRfc.map((r) => [r.rfc, r.clasificacion, r.facturas, r.subtotal, r.iva, r.retencionIsr, r.retencionIva, r.total])).toEqual([
    ['XIA190128J61', 'Emitido', 1, 25000, 4000, 0, 0, 29000],
    ['IIA040805DZ4', 'Emitido', 3, 17000, 2720, 0, 0, 19720],
    ['CACX7605101P8', 'Recibido', 1, 12000, 1920, 1200, 1280, 11440],
    ['KIJ0906199R1', 'Recibido', 1, 5000, 800, 0, 0, 5800],
    ['URE180429TM6', 'Recibido', 2, 4000, 480, 0, 0, 4480],
  ]);
});
