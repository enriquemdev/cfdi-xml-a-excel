import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeXml, leerRuta, leerZip } from '../src/archivos.js';
import { parseBatch } from '../src/cfdiParser.js';
import { fixture } from './helpers.js';

const UNO = fixture('cfdi33.xml');
const DOS = fixture('rep10.xml');
const comprimir = (archivos: Record<string, string | Uint8Array>): Promise<Uint8Array> => {
  const zip = new JSZip();
  for (const [nombre, contenido] of Object.entries(archivos)) zip.file(nombre, contenido);
  return zip.generateAsync({ type: 'uint8array' });
};

describe('ZIP', () => {
  it('lee subcarpetas y ZIP interiores; ignora PDF, TXT y __MACOSX', async () => {
    const interior = await comprimir({ 'dos.XML': DOS, 'dos.pdf': '%PDF' });
    const zip = await comprimir({ 'octubre/uno.xml': UNO, 'dos.zip': interior, '__MACOSX/._uno.xml': 'x', 'octubre/._uno.xml': 'x', 'leeme.txt': 'hola' });
    const { files, errors } = await leerZip('lote.zip', zip);
    expect(errors).toEqual([]);
    expect(files.map((f) => f.name).sort()).toEqual(['lote.zip/dos.zip/dos.XML', 'lote.zip/octubre/uno.xml']);
    expect(parseBatch(files).cfdis).toHaveLength(2);
  });

  it('un ZIP interior dañado no detiene a los demás', async () => {
    const { files, errors } = await leerZip('lote.zip', await comprimir({ 'malo.zip': 'x', 'uno.xml': UNO }));
    expect(files.map((f) => f.name)).toEqual(['lote.zip/uno.xml']);
    expect(errors).toEqual([{ archivo: 'lote.zip/malo.zip', motivo: expect.stringMatching(/dañado/) }]);
  });

  it('avisa si no trae XML o si hay demasiados niveles', async () => {
    expect((await leerZip('a.zip', await comprimir({ 'a.pdf': 'x' }))).errors[0]?.motivo).toMatch(/no contiene archivos \.xml/);
    let zip = await comprimir({ 'uno.xml': UNO });
    for (let i = 0; i < 4; i++) zip = await comprimir({ 'n.zip': zip });
    expect(await leerZip('a.zip', zip)).toMatchObject({ files: [], errors: [{ motivo: expect.stringMatching(/niveles/) }] });
  });
});

describe('rutas', () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'xml-a-excel-'));
    await mkdir(join(dir, 'lote/sub'), { recursive: true });
    await writeFile(join(dir, 'lote/b.xml'), UNO);
    await writeFile(join(dir, 'lote/a.zip'), await comprimir({ 'dos.xml': DOS }));
    await writeFile(join(dir, 'lote/sub/c.XML'), DOS);
    await writeFile(join(dir, 'lote/b.pdf'), 'x');
  });
  afterAll(() => rm(dir, { recursive: true }));

  it('recorre la carpeta en orden e ignora otros formatos', async () => {
    const { files, errors } = await leerRuta(join(dir, 'lote'));
    expect(errors).toEqual([]);
    expect(files.map((f) => f.name)).toEqual(['a.zip/dos.xml', 'b.xml', 'sub/c.XML']);
  });

  it('acepta un archivo suelto y explica un PDF', async () => {
    expect((await leerRuta(join(dir, 'lote/b.xml'))).files).toEqual([{ name: 'b.xml', content: UNO }]);
    expect((await leerRuta(join(dir, 'lote/b.pdf'))).errors[0]?.motivo).toMatch(/PDF/);
  });
});

it('respeta la codificación declarada', () => {
  const latin = Uint8Array.from('<?xml version="1.0" encoding="ISO-8859-1"?><a>Ñ</a>', (c) => c.charCodeAt(0));
  expect(decodeXml(latin)).toContain('<a>Ñ</a>');
  expect(decodeXml(new TextEncoder().encode('<?xml version="1.0" encoding="utf-16"?><a>Ñ</a>'))).toContain('Ñ');
  expect(decodeXml(Uint8Array.from([0xff, 0xfe, 0x3c, 0, 0xd1, 0]))).toContain('<Ñ');
});
