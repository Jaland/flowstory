// ================================================================
// Node-side diagram loader.
//
// Resolves `extends` against the filesystem, merges the chain, then
// reuses the shared normalizer so builds behave like the browser.
// ================================================================

import { readFileSync } from 'fs';
import { dirname, resolve } from 'path';

import { mergeDiagrams, normalizeDiagram } from './loader.js';

/**
 * Load a diagram JSON file, resolving every parent in its `extends` chain.
 *
 * @param {string} file - path to a diagram JSON file
 * @returns {object} normalized diagram
 */
export function loadDiagramFile(file) {
  const absolute = resolve(file);
  return normalizeDiagram(readRawDiagram(absolute, new Set()));
}

function readRawDiagram(file, seen) {
  if (seen.has(file)) {
    throw new Error(`Circular "extends" chain at "${file}"`);
  }
  seen.add(file);

  let diagram;
  try {
    diagram = JSON.parse(readFileSync(file, 'utf-8'));
  } catch (e) {
    throw new Error(`Failed to load diagram from "${file}": ${e.message}`);
  }

  if (diagram.extends === undefined) return diagram;

  let merged = {};
  for (const parent of toArray(diagram.extends)) {
    const parentFile = resolve(dirname(file), parent);
    merged = mergeDiagrams(merged, readRawDiagram(parentFile, seen));
  }
  delete diagram.extends;
  return mergeDiagrams(merged, diagram);
}

function toArray(value) {
  return Array.isArray(value) ? value : [value];
}
