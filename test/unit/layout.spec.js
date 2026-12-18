import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { layoutDiagram } from '../../src/layout/engine.js';
import { validateDiagram } from '../../src/schema/validator.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function load(relativePath) {
  return JSON.parse(readFileSync(resolve(root, relativePath), 'utf8'));
}

function assertGeometry(nodes) {
  for (const [id, node] of Object.entries(nodes)) {
    for (const field of ['x', 'y', 'w', 'h']) {
      assert.equal(
        typeof node[field],
        'number',
        `${id}.${field} should be computed`
      );
      assert.ok(Number.isFinite(node[field]), `${id}.${field} should be finite`);
    }
  }
}

test('geometry is optional when layout.engine is dagre', () => {
  const diagram = load('examples/intent/request-response.json');
  const result = validateDiagram(diagram);
  assert.equal(result.valid, true, result.errors?.join('\n'));
});

test('geometry is required without a layout block', () => {
  const diagram = load('examples/intent/request-response.json');
  delete diagram.layout;
  const result = validateDiagram(diagram);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('nodes.client.x')));
});

test('dagre layout computes every node', () => {
  const diagram = load('examples/intent/nested-cluster.json');
  const { diagram: laidOut, warnings } = layoutDiagram(diagram);
  assert.deepEqual(warnings, []);
  assertGeometry(laidOut.nodes);
});

test('group bounds contain their members', () => {
  const diagram = load('examples/intent/request-response.json');
  const { diagram: laidOut } = layoutDiagram(diagram);
  const gateway = laidOut.nodes.gateway;
  for (const id of ['auth', 'router']) {
    const child = laidOut.nodes[id];
    assert.ok(child.x >= gateway.x, `${id} should be inside gateway`);
    assert.ok(child.y >= gateway.y, `${id} should be inside gateway`);
    assert.ok(child.x + child.w <= gateway.x + gateway.w, `${id} should fit horizontally`);
    assert.ok(child.y + child.h <= gateway.y + gateway.h, `${id} should fit vertically`);
  }
});

test('manual layout leaves geometry untouched', () => {
  const diagram = load('examples/hello-world/diagram.json');
  const before = JSON.stringify(diagram.nodes);
  diagram.layout = { engine: 'manual' };
  const { diagram: out } = layoutDiagram(diagram);
  assert.equal(JSON.stringify(out.nodes), before);
});

test('edges to a boundary with no members are not dropped', () => {
  const diagram = {
    meta: { title: 'Boundary target' },
    layout: { engine: 'dagre' },
    nodes: {
      a: { label: 'A' },
      provider: { label: 'Provider', type: 'boundary' },
    },
    flows: {
      f: {
        label: 'F',
        steps: [
          { text: 'Go', mode: 'arrow', from: 'a', to: 'provider', color: '#58a6ff', num: 1 },
        ],
      },
    },
  };
  const { warnings } = layoutDiagram(diagram);
  assert.deepEqual(warnings, []);
});
