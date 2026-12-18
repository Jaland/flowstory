import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadDiagramFile } from '../../src/schema/file-loader.js';
import { renderCompare } from '../../src/render/compare.js';

const file = 'flows/external-model-praxis/diagram.json';

test('compare view renders one SVG per flow', () => {
  const diagram = loadDiagramFile(file);
  for (const flow of Object.keys(diagram.views.compare.flows)) {
    const svg = renderCompare(diagram, { flow });
    assert.match(svg, /^<svg /);
    assert.ok(svg.includes('<text'), `${flow} should render text`);
    assert.ok(svg.includes('</svg>'));
  }
});

test('per-flow view contains the expected heading and tile', () => {
  const svg = renderCompare(loadDiagramFile(file), { flow: 'today' });
  assert.match(svg, /TODAY: ENVOY CONNECTS TO THE PROVIDER/);
  assert.match(svg, /ext_proc, before Kuadrant/);
  assert.match(svg, /connects to the provider/);
});

test('side-by-side view contains both columns', () => {
  const svg = renderCompare(loadDiagramFile(file), { flow: 'comparison' });
  assert.match(svg, /TODAY: ENVOY CONNECTS TO THE PROVIDER/);
  assert.match(svg, /WITH PRAXIS: THE PROXY CONNECTS TO THE PROVIDER/);
});

test('unknown compare flow throws', () => {
  assert.throws(
    () => renderCompare(loadDiagramFile(file), { flow: 'missing' }),
    /unknown compare flow/
  );
});
