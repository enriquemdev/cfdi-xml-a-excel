import type { OrdenCompra } from './types.js';
import type { XmlNode } from './xmlTree.js';

/**
 * La Addenda no tiene formato oficial: cada cliente define la suya. Solo se reconocen nombres de campo que hablan de una
 * orden de compra; adivinar con otros ("Referencia", "Pedido") llenaría la columna de datos que no lo son.
 */
const CAMPO = /^(?:(?:numero|num|no|nro|folio)(?:de)?orden(?:(?:de)?compra)?|orden(?:de)?compra(?:numero|num|no|nro|folio)?|purchaseorder(?:number|num|no)?|ponumber)$/;
/** Dentro de un elemento reconocido el número puede venir un nivel abajo: <OrdenCompra><Numero>4471</Numero></OrdenCompra>. */
const NUMERO = /^(?:numero|num|no|nro|folio|number|valor|value)$/;
const LARGO_MAXIMO = 60;

/** "Número_de-Orden" y "numeroDeOrden" son el mismo nombre. */
const normalizar = (nombre: string) => nombre.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();

/** Sin un dígito no es un folio: descarta "N/A", "true" y similares. */
const esNumero = (valor: string) => valor.length <= LARGO_MAXIMO && /\d/.test(valor);

/** Órdenes de compra distintas, en el orden en que aparecen. */
export function ordenesDeCompra(addendas: readonly XmlNode[]): OrdenCompra[] {
  const ordenes = new Map<string, string>();
  const anotar = (campo: string, valor: string) => {
    const numero = valor.replace(/\s+/g, ' ').trim();
    if (esNumero(numero) && !ordenes.has(numero)) ordenes.set(numero, campo);
  };
  const recorrer = (nodo: XmlNode, padre: string | null) => {
    const nombre = normalizar(nodo.name);
    const campo = CAMPO.test(nombre) ? nodo.name : null;
    if (campo) anotar(campo, nodo.text);
    else if (padre && NUMERO.test(nombre)) anotar(`${padre}/${nodo.name}`, nodo.text);
    for (const [atributo, valor] of Object.entries(nodo.attrs)) {
      const local = normalizar(atributo.slice(atributo.indexOf(':') + 1));
      if (CAMPO.test(local)) anotar(atributo, valor);
      else if (campo && NUMERO.test(local)) anotar(`${campo}/${atributo}`, valor);
    }
    for (const hijo of nodo.children) recorrer(hijo, campo);
  };
  for (const addenda of addendas) recorrer(addenda, null);
  return [...ordenes].map(([numero, campo]) => ({ numero, campo }));
}
