import { describe, expect, it } from 'vitest';
import { parseCfdi } from '../src/cfdiParser.js';
import { cfdi, xml } from './helpers.js';

const conAddenda = (addenda: string) =>
  parseCfdi('a.xml', xml().replace('</cfdi:Comprobante>', `<cfdi:Addenda>${addenda}</cfdi:Addenda></cfdi:Comprobante>`));
const ordenes = (addenda: string) => conAddenda(addenda).ordenesCompra.map((o) => o.numero);

describe('orden de compra en la Addenda', () => {
  it.each([
    'OrdenCompra', 'ordenCompra', 'ORDEN_COMPRA', 'OrdenDeCompra', 'NumeroOrdenCompra', 'numeroOrden', 'NumeroDeOrden', 'NúmeroOrden', 'NumOrden',
    'NoOrden', 'FolioOrden', 'PurchaseOrder', 'PurchaseOrderNumber', 'PONumber',
  ])('reconoce %s como elemento y como atributo', (campo) => {
    expect(ordenes(`<Datos><${campo}>OC-4471</${campo}></Datos>`)).toEqual(['OC-4471']);
    expect(ordenes(`<Datos ${campo}="OC-4471"/>`)).toEqual(['OC-4471']);
  });

  it('ignora el prefijo, declarado o no, y acepta CDATA y ceros a la izquierda', () => {
    expect(ordenes('<x:Datos xmlns:x="urn:x"><x:NumOrden>00123</x:NumOrden></x:Datos>')).toEqual(['00123']);
    expect(ordenes('<x:Datos x:OrdenCompra="00124"/>')).toEqual(['00124']);
    expect(ordenes('<OrdenCompra><![CDATA[ OC 9 ]]></OrdenCompra>')).toEqual(['OC 9']);
  });

  it('lee el número un nivel adentro, no más', () => {
    expect(ordenes('<OrdenCompra><Numero>4471</Numero><Fecha>2026-11-01</Fecha></OrdenCompra>')).toEqual(['4471']);
    expect(ordenes('<OrdenCompra folio="4472" fecha="2026-11-01"/>')).toEqual(['4472']);
    expect(ordenes('<OrdenCompra><Linea><Numero>1</Numero></Linea></OrdenCompra>')).toEqual([]);
  });

  it('no adivina con otros nombres ni con valores que no son un número de orden', () => {
    for (const a of [
      '<Pedido>4471</Pedido>', '<Referencia>4471</Referencia>', '<PO>4471</PO>', '<Orden>4471</Orden>', '<FechaOrdenCompra>2026-11-01</FechaOrdenCompra>',
      '<Campo nombre="OrdenCompra" valor="4471"/>', '<OrdenCompra>N/A</OrdenCompra>', '<OrdenCompra/>', `<OrdenCompra>${'1'.repeat(61)}</OrdenCompra>`,
    ]) expect(ordenes(a), a).toEqual([]);
  });

  it('solo busca en la Addenda', () => {
    expect(cfdi({ attrs: { CondicionesDePago: 'OC 4471' }, complemento: '<OrdenCompra>4471</OrdenCompra>' }).ordenesCompra).toEqual([]);
  });

  it('junta varias órdenes sin repetirlas y dice de dónde salió cada una', () => {
    expect(conAddenda('<L><OrdenCompra>1</OrdenCompra><OrdenCompra>1</OrdenCompra></L><L NumOrden="2"/><OrdenCompra><Folio>3</Folio></OrdenCompra>').ordenesCompra).toEqual([
      { numero: '1', campo: 'OrdenCompra' }, { numero: '2', campo: 'NumOrden' }, { numero: '3', campo: 'OrdenCompra/Folio' },
    ]);
  });

  it('una Addenda rara no cambia el resto de la factura', () => {
    const { ordenesCompra: _, ...limpio } = cfdi();
    for (const rara of ['', 'texto suelto', '<a:b><c d=""/></a:b>', '<cfdi:Concepto Importe="9"/>', '<cfdi:Impuestos TotalImpuestosTrasladados="99"/>']) {
      const { ordenesCompra, ...resto } = conAddenda(rara);
      expect(ordenesCompra).toEqual([]);
      expect(resto).toEqual(limpio);
    }
  });
});
