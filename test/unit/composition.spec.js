import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mergeDiagrams } from '../../src/schema/loader.js';
import { loadDiagramFile } from '../../src/schema/file-loader.js';

test('extends inherits nodes and flows', () => {
  const diagram = loadDiagramFile('examples/intent/praxis-error-flow.json');
  assert.equal(diagram.nodes['model-to-header'].label, 'Model to Header Plugin');
  assert.ok(diagram.flows.base, 'base flow should be inherited');
  assert.ok(diagram.flows['invalid-key'], 'child flow should be added');
  assert.equal(diagram.meta.title, 'Praxis v3 Inference — Invalid Key');
  assert.equal(diagram.defaultFlow, 'invalid-key');
});

test('extends keeps base node geometry', () => {
  const base = loadDiagramFile('flows/praxis-v3/diagram.json');
  const diagram = loadDiagramFile('examples/intent/praxis-error-flow.json');
  assert.equal(diagram.nodes.praxis.x, base.nodes.praxis.x);
  assert.equal(diagram.nodes.praxis.w, base.nodes.praxis.w);
});

test('child node overrides merge field by field', () => {
  const merged = mergeDiagrams(
    { nodes: { a: { label: 'A', color: '#111111' } } },
    { nodes: { a: { label: 'B' }, b: { label: 'Bee' } } }
  );
  assert.equal(merged.nodes.a.label, 'B');
  assert.equal(merged.nodes.a.color, '#111111');
  assert.equal(merged.nodes.b.label, 'Bee');
});

test('arrays replace instead of concatenate', () => {
  const merged = mergeDiagrams(
    { legend: [{ label: 'A', color: '#111' }, { label: 'B', color: '#222' }] },
    { legend: [{ label: 'C', color: '#333' }] }
  );
  assert.deepEqual(merged.legend, [{ label: 'C', color: '#333' }]);
});
