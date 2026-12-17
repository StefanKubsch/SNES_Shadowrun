// Print the current work of docs/PROJECT-STATUS.json without its completed groups.
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { summarizeCurrentWork, serializeStatus } from './project-status-text.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const currentWork = JSON.parse(await readFile(resolve(root, 'docs/PROJECT-STATUS.json'), 'utf8'));
  process.stdout.write(serializeStatus(summarizeCurrentWork(currentWork)));
}
