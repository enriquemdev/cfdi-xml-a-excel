import { fileURLToPath } from 'node:url';
import { leerRuta } from '../src/archivos.js';

export const EJEMPLOS = fileURLToPath(new URL('../ejemplos', import.meta.url));
export const DEMO_FILES = (await leerRuta(EJEMPLOS)).files;
