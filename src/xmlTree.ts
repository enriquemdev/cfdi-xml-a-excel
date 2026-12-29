import { XMLParser, XMLValidator } from 'fast-xml-parser';

/** Nodo XML con el espacio de nombres ya resuelto; el prefijo literal deja de importar. */
export interface XmlNode {
  /** Nombre local, sin prefijo. */
  name: string;
  /** URI del espacio de nombres, o '' si no se declaró. */
  ns: string;
  /** Prefijo usado en el archivo; solo sirve de respaldo si falta la declaración xmlns. */
  prefix: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  /** Texto propio del elemento, sin el de sus hijos. El CFDI usa atributos; esto sirve para la Addenda. */
  text: string;
}

type RawNode = Record<string, unknown>;

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  // Los atributos se conservan como texto: "0012" no debe volverse 12.
  parseAttributeValue: false,
  parseTagValue: false,
  // Necesario para referencias numéricas como &#209; (Ñ).
  htmlEntities: true,
});

function splitName(qname: string): [prefix: string, local: string] {
  const i = qname.indexOf(':');
  return i < 0 ? ['', qname] : [qname.slice(0, i), qname.slice(i + 1)];
}

function convert(raw: RawNode, scope: ReadonlyMap<string, string>): XmlNode | null {
  const tag = Object.keys(raw).find((k) => k !== ':@');
  if (!tag || tag.startsWith('#') || tag.startsWith('?')) return null;

  const attrs = (raw[':@'] ?? {}) as Record<string, string>;
  let current = scope;
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'xmlns' || key.startsWith('xmlns:')) {
      if (current === scope) current = new Map(scope);
      (current as Map<string, string>).set(key === 'xmlns' ? '' : key.slice(6), value.trim());
    }
  }

  const [prefix, name] = splitName(tag);
  const children: XmlNode[] = [];
  let text = '';
  for (const child of raw[tag] as RawNode[]) {
    if ('#text' in child) text += String(child['#text']);
    const node = convert(child, current);
    if (node) children.push(node);
  }
  return { name, ns: current.get(prefix) ?? '', prefix, attrs, children, text: text.trim() };
}

/** Devuelve el elemento raíz, o null si el texto no es XML bien formado. */
export function parseXml(content: string): XmlNode | null {
  if (XMLValidator.validate(content) !== true) return null;
  for (const raw of parser.parse(content) as RawNode[]) {
    const node = convert(raw, new Map());
    if (node) return node;
  }
  return null;
}
