// Shared early check for edits, block tests, releases and the local Git hook.
// --staged checks exactly the index contents, never the unstaged working copy.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectStatusTextFindings } from './project-status-text.mjs';
export function checkProjectStatus(root, { staged = false } = {}) {
  const read = (path) =>
    staged
      ? execFileSync('git', ['show', `:${path}`], {
          cwd: root,
          encoding: 'utf8',
          windowsHide: true,
        })
      : readFileSync(resolve(root, path), 'utf8');
  return projectStatusTextFindings(read('docs/PROJECT-STATUS.json'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  try {
    const findings = checkProjectStatus(root, { staged: process.argv.includes('--staged') });
    if (findings.length) {
      console.error(
        findings.map(({ line, text }) => `docs/PROJECT-STATUS.json:${line}: ${text}`).join('\n'),
      );
      process.exitCode = 1;
    } else console.log('Project status: text and complete CLI output fit their limits.');
  } catch (error) {
    console.error(`Project status check failed: ${error.message}`);
    process.exitCode = 1;
  }
}
