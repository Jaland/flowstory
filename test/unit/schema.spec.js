import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { validateDiagram } from '../../src/schema/validator.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const schemaDoc = readFileSync(resolve(root, 'docs/schema.md'), 'utf8');

test('canonical schema documents every top-level key', () => {
  for (const key of [
    'meta', 'canvas', 'layout', 'nodes', 'tooltips', 'flows',
    'inspector', 'legend', 'flowOrder', 'defaultFlow', 'theme', 'views',
    'extends', 'render',
  ]) {
    assert.match(schemaDoc, new RegExp('`' + key + '`'), `docs/schema.md must mention ${key}`);
  }
});

test('canonical schema documents every node type', () => {
  for (const type of ['box', 'icon', 'database', 'plugin', 'container', 'boundary']) {
    assert.match(schemaDoc, new RegExp(type), `docs/schema.md must mention ${type}`);
  }
});

test('hello-world example validates', () => {
  const diagram = JSON.parse(
    readFileSync(resolve(root, 'examples/hello-world/diagram.json'), 'utf8')
  );
  const result = validateDiagram(diagram);
  assert.deepEqual(result.errors, undefined);
  assert.equal(result.valid, true);
});

test('non-boundary node requires a label', () => {
  const diagram = {
    meta: { title: 'Missing label' },
    nodes: { a: { x: 0, y: 0, w: 10, h: 10 } },
    flows: { f: { label: 'F', steps: [] } },
  };
  const result = validateDiagram(diagram);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('nodes.a.label')));
});

test('flow hidden accepts a boolean and rejects other types', () => {
  const base = {
    meta: { title: 'Hidden flow' },
    nodes: { a: { x: 0, y: 0, w: 10, h: 10, label: 'A' } },
    flows: { f: { label: 'F', steps: [], hidden: true } },
  };
  assert.equal(validateDiagram(base).valid, true);

  const bad = {
    ...base,
    flows: { f: { label: 'F', steps: [], hidden: 'yes' } },
  };
  const result = validateDiagram(bad);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('flows.f.hidden')));
});
