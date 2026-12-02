import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

test('weight arithmetic is exact to four decimals and distinguishes zero from missing grades', async () => {
  const compiled = await build({ entryPoints: ['./src/features/classroom/gradebook/gradebookUtils.ts'],
    bundle: true, platform: 'node', format: 'esm', write: false });
  const source = compiled.outputFiles[0].text;
  const { parseWeightUnits, formatGrade } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  assert.equal(parseWeightUnits('33.3333'), 333333);
  assert.equal(parseWeightUnits('66.6667'), 666667);
  assert.equal(parseWeightUnits('100.0000'), 1000000);
  assert.equal(parseWeightUnits('33.33333'), null);
  assert.equal(parseWeightUnits('-1'), null);
  assert.equal(formatGrade(0, 10), '0 / 10');
  assert.equal(formatGrade(null, 10), '—');
});
