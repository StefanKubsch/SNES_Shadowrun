import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PROJECT_STATUS_OUTPUT_LIMIT,
  projectStatusTextFindings,
  summarizeCurrentWork,
} from './project-status-text.mjs';

const currentWork = {
  updated: '2026-10-31',
  focus: 'Repository cleanup',
  next_step: 'Inspect generator dependencies',
  porting_resume: 'Resume data analysis after cleanup',
  open_issues: ['Browser recording'],
  accepted_model_assumptions: ['Nominal hardware response'],
  implementation_limits: ['Two wire slots'],
  optional_quality_checks: ['Combined curved-image comparison'],
  references: ['docs/STRATEGY.md'],
};

test('Current work is summarized unchanged', () => {
  const before = structuredClone(currentWork);
  assert.deepEqual(summarizeCurrentWork(currentWork), { current_work: currentWork });
  assert.deepEqual(currentWork, before);
});

test('Current work descriptions stay concise as notes grow', () => {
  const work = {
      ...currentWork,
      focus: 'focus '.repeat(1000),
      next_step: 'next '.repeat(1000),
      porting_resume: 'resume '.repeat(1000),
      open_issues: ['issue '.repeat(1000)],
      phase3_completion: { groups: [{ scope: 'detailed completion scope '.repeat(1000) }] },
      phase4_completion: { groups: [{ scope: 'detailed content scope '.repeat(1000) }] },
    },
    before = structuredClone(work);
  assert.ok(JSON.stringify(summarizeCurrentWork(work)).length < 2500);
  assert.deepEqual(work, before);
});

test('CLI prints the current status without the completed groups', () => {
  const script = fileURLToPath(new URL('./status-next.mjs', import.meta.url));
  const current = execFileSync(process.execPath, [script], { encoding: 'utf8' });
  const recorded = JSON.parse(
    readFileSync(new URL('../docs/PROJECT-STATUS.json', import.meta.url), 'utf8'),
  );
  const completed = Object.keys(recorded).filter((name) => name.endsWith('_completion'));
  const recordedSummary = Object.fromEntries(
    Object.entries(recorded).filter(([name]) => !completed.includes(name)),
  );
  assert.deepEqual(JSON.parse(current).current_work, recordedSummary);
  for (const name of completed) {
    assert.ok(recorded[name].groups.length > 0, `${name}: the detailed plan remains in the file`);
    assert.equal(Object.hasOwn(JSON.parse(current).current_work, name), false);
  }
  assert.deepEqual(projectStatusTextFindings(JSON.stringify(recorded)), []);
  assert.ok(Buffer.byteLength(current) < PROJECT_STATUS_OUTPUT_LIMIT);
});
