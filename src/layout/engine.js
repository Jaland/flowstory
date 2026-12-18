// ================================================================
// Layout compiler.
//
// Takes a semantic diagram (nodes, groups, flows) and computes the
// geometry the renderer needs. The compiler is Node-only; Dagre is a
// dev dependency and is never imported by the browser bundle.
// ================================================================

import dagre from '@dagrejs/dagre';

const GROUP_TYPES = new Set(['container', 'boundary']);

const DEFAULT_NODE_SIZE = {
  box: [200, 60],
  icon: [120, 60],
  database: [160, 70],
  plugin: [220, 50],
  container: [240, 120],
  boundary: [320, 180],
};

const DEFAULT_LAYOUT = {
  engine: 'dagre',
  direction: 'LR',
  nodeGap: 60,
  rankGap: 120,
  nodeWidth: undefined,
  nodeHeight: undefined,
  groupPadding: 24,
  boundaryPadding: 36,
  labelSpace: 24,
  margin: 40,
  autoCanvas: true,
};

/**
 * Compute geometry for a diagram.
 *
 * @param {object} diagram - normalized diagram object (may lack x/y/w/h)
 * @param {object} [options] - overrides for diagram.layout
 * @returns {{ diagram: object, warnings: string[] }}
 */
export function layoutDiagram(diagram, options = {}) {
  const hasLayoutBlock = diagram.layout !== undefined;
  const engine = options.engine ?? diagram.layout?.engine ?? (hasLayoutBlock ? 'dagre' : 'manual');
  const layout = { ...DEFAULT_LAYOUT, ...(diagram.layout || {}), ...options, engine };
  const warnings = [];

  if (layout.engine === 'manual') {
    return { diagram, warnings };
  }
  if (layout.engine !== 'dagre') {
    throw new Error(
      `Layout engine "${layout.engine}" is not implemented. Supported engines: dagre, manual.`
    );
  }
  if (!diagram.nodes || typeof diagram.nodes !== 'object') {
    throw new Error('Diagram has no nodes to lay out');
  }

  const nodes = diagram.nodes;
  const candidateGroups = new Set(
    Object.keys(nodes).filter((id) => GROUP_TYPES.has(nodes[id].type))
  );
  const membership = buildMembership(nodes, candidateGroups, warnings);

  // A container/boundary is a layout group only when it has a member.
  // Otherwise it is a leaf (for example an external provider boundary
  // that arrows point at directly).
  const groupIds = new Set(
    [...candidateGroups].filter((id) =>
      [...membership.values()].some((parent) => parent === id)
    )
  );
  for (const [child, parent] of [...membership]) {
    if (!groupIds.has(parent)) membership.delete(child);
  }

  const graph = new dagre.graphlib.Graph({ compound: true });
  graph.setGraph({
    rankdir: layout.direction,
    nodesep: layout.nodeGap,
    ranksep: layout.rankGap,
    marginx: layout.margin,
    marginy: layout.margin,
  });
  graph.setDefaultEdgeLabel(() => ({}));

  // Register groups first so compound parents exist.
  for (const id of groupIds) {
    graph.setNode(id, {});
  }

  const leaves = Object.keys(nodes).filter((id) => !groupIds.has(id));
  for (const id of leaves) {
    const node = nodes[id];
    const [w, h] = nodeSize(node, layout);
    graph.setNode(id, { width: w, height: h });
    const parent = membership.get(id);
    if (parent && groupIds.has(parent)) graph.setParent(id, parent);
  }

  // Nest groups inside groups.
  for (const id of groupIds) {
    const parent = membership.get(id);
    if (parent && groupIds.has(parent) && parent !== id) {
      graph.setParent(id, parent);
    }
  }

  const edges = collectEdges(diagram.flows, nodes, groupIds, membership, warnings);
  for (const edge of edges.values()) {
    graph.setEdge(edge.from, edge.to, { weight: edge.weight });
  }

  dagre.layout(graph);

  // Apply leaf geometry. Dagre returns node centers.
  for (const id of leaves) {
    const node = nodes[id];
    const pos = graph.node(id);
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      warnings.push(`layout: no position computed for node "${id}"`);
      continue;
    }
    const [w, h] = nodeSize(node, layout);
    node.w = w;
    node.h = h;
    node.x = round(pos.x - w / 2);
    node.y = round(pos.y - h / 2);
  }

  applyOverrides(nodes, warnings);

  // Groups are recomputed from their children, bottom-up.
  computeGroupBounds(nodes, groupIds, membership, layout, warnings);

  normalizeOrigin(nodes);
  applyCanvas(diagram, nodes, layout);

  return { diagram, warnings };
}

// ------------------------------------------------------------------
// Membership
// ------------------------------------------------------------------

/**
 * Build a child -> parent map from explicit `group` fields. When a
 * node has no `group`, infer containment from existing geometry so
 * hand-drawn diagrams can pass through the compiler.
 */
function buildMembership(nodes, groupIds, warnings) {
  const membership = new Map();

  for (const [id, node] of Object.entries(nodes)) {
    if (node.group === undefined) continue;
    if (!groupIds.has(node.group)) {
      warnings.push(
        `layout: node "${id}" references group "${node.group}" which is not a container or boundary`
      );
      continue;
    }
    membership.set(id, node.group);
  }

  for (const [id, node] of Object.entries(nodes)) {
    if (membership.has(id) || groupIds.has(id)) continue;
    const parent = findSmallestContainer(node, nodes, groupIds, id);
    if (parent) membership.set(id, parent);
  }

  for (const id of groupIds) {
    if (membership.has(id)) continue;
    const node = nodes[id];
    const parent = findSmallestContainer(node, nodes, groupIds, id);
    if (parent) membership.set(id, parent);
  }

  return membership;
}

function findSmallestContainer(node, nodes, groupIds, selfId) {
  if (![node.x, node.y, node.w, node.h].every(Number.isFinite)) return null;
  const cx = node.x + node.w / 2;
  const cy = node.y + node.h / 2;
  let best = null;
  let bestArea = Infinity;

  for (const id of groupIds) {
    if (id === selfId) continue;
    const group = nodes[id];
    if (![group.x, group.y, group.w, group.h].every(Number.isFinite)) continue;
    const inside =
      cx >= group.x && cx <= group.x + group.w &&
      cy >= group.y && cy <= group.y + group.h;
    if (!inside) continue;
    const area = group.w * group.h;
    if (area < bestArea) {
      best = id;
      bestArea = area;
    }
  }
  return best;
}

// ------------------------------------------------------------------
// Edges
// ------------------------------------------------------------------

function collectEdges(flows, nodes, groupIds, membership, warnings) {
  const edges = new Map();
  for (const flow of Object.values(flows || {})) {
    for (const step of flow.steps || []) {
      if (step.mode !== 'arrow') continue;
      const from = representative(step.from, nodes, groupIds, membership);
      const to = representative(step.to, nodes, groupIds, membership);
      if (!from || !to) {
        warnings.push(
          `layout: skipped edge ${step.from} -> ${step.to}: endpoint has no layout node`
        );
        continue;
      }
      if (from === to) continue;
      const key = `${from}->${to}`;
      const current = edges.get(key);
      if (current) current.weight += 1;
      else edges.set(key, { from, to, weight: 1 });
    }
  }
  return edges;
}

/**
 * Map an edge endpoint to a leaf node. Group endpoints use their first
 * leaf descendant; edges cannot attach to a compound node in Dagre.
 */
function representative(id, nodes, groupIds, membership, seen = new Set()) {
  if (!id || !nodes[id] || seen.has(id)) return null;
  if (!groupIds.has(id)) return id;
  seen.add(id);
  for (const [childId, parent] of membership) {
    if (parent !== id) continue;
    const leaf = representative(childId, nodes, groupIds, membership, seen);
    if (leaf) return leaf;
  }
  return null;
}

// ------------------------------------------------------------------
// Geometry helpers
// ------------------------------------------------------------------

function nodeSize(node, layout = {}) {
  if (Array.isArray(node.size) && node.size.length === 2) {
    return [Math.max(1, node.size[0]), Math.max(1, node.size[1])];
  }
  const defaults = DEFAULT_NODE_SIZE[node.type] || DEFAULT_NODE_SIZE.box;
  const w = Number.isFinite(node.w)
    ? node.w
    : Number.isFinite(layout.nodeWidth) ? layout.nodeWidth : defaults[0];
  const h = Number.isFinite(node.h)
    ? node.h
    : Number.isFinite(layout.nodeHeight) ? layout.nodeHeight : defaults[1];

  return [w, fitTextHeight(node, w, h)];
}

/**
 * Grow box-like nodes so wrapped label/sublabel text fits. The renderer
 * wraps at draw time; this estimate keeps the box tall enough.
 */
function fitTextHeight(node, width, height) {
  if (!['box', 'plugin', 'database'].includes(node.type || 'box')) return height;
  const fs = node.fontSize || 16;
  const subFs = Math.max(fs - 3, 11);
  const maxWidth = Math.max(24, width - 16);
  const labelLines = estimateLines(node.label || '', fs, maxWidth, 0.58);
  const subLines = node.sublabel
    ? estimateLines(node.sublabel, subFs, maxWidth, 0.54)
    : [];
  const needed =
    labelLines * fs * 1.2 +
    (subLines ? 3 + subLines * subFs * 1.2 : 0) +
    16;
  return Math.max(height, Math.ceil(needed));
}

function estimateLines(text, fontSize, maxWidth, factor) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  let lines = 1;
  let lineWidth = 0;
  for (const word of words) {
    const wordWidth = word.length * fontSize * factor;
    const space = lineWidth ? fontSize * factor : 0;
    if (wordWidth > maxWidth) {
      if (lineWidth) lines += 1;
      lines += Math.max(0, Math.ceil(wordWidth / maxWidth) - 1);
      lineWidth = wordWidth % maxWidth;
    } else if (lineWidth && lineWidth + space + wordWidth > maxWidth) {
      lines += 1;
      lineWidth = wordWidth;
    } else {
      lineWidth += space + wordWidth;
    }
  }
  return lines;
}

function applyOverrides(nodes, warnings) {
  for (const [id, node] of Object.entries(nodes)) {
    if (Array.isArray(node.at) && node.at.length === 2) {
      node.x = round(node.at[0]);
      node.y = round(node.at[1]);
    } else if (node.pin && Number.isFinite(node.x) && Number.isFinite(node.y)) {
      // Keep the hand-placed position.
    } else if (node.pin) {
      warnings.push(`layout: node "${id}" is pinned but has no position`);
    }
  }
}

function computeGroupBounds(nodes, groupIds, membership, layout, warnings) {
  const depth = new Map();
  const depthOf = (id, seen = new Set()) => {
    if (depth.has(id)) return depth.get(id);
    if (seen.has(id)) {
      warnings.push(`layout: group cycle detected at "${id}"`);
      return 0;
    }
    seen.add(id);
    const parent = membership.get(id);
    const value = parent && groupIds.has(parent) ? depthOf(parent, seen) + 1 : 0;
    depth.set(id, value);
    return value;
  };
  for (const id of groupIds) depthOf(id);

  const ordered = [...groupIds].sort((a, b) => depth.get(b) - depth.get(a));

  for (const id of ordered) {
    const group = nodes[id];
    const children = [];
    for (const [childId] of Object.entries(nodes)) {
      if (childId === id) continue;
      if (membership.get(childId) === id) children.push(nodes[childId]);
    }

    if (children.length === 0) {
      if (![group.x, group.y, group.w, group.h].every(Number.isFinite)) {
        const [w, h] = nodeSize(group, layout);
        group.x = layout.margin;
        group.y = layout.margin;
        group.w = w;
        group.h = h;
        warnings.push(`layout: group "${id}" has no children and no geometry`);
      }
      continue;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const child of children) {
      if (![child.x, child.y, child.w, child.h].every(Number.isFinite)) continue;
      minX = Math.min(minX, child.x);
      minY = Math.min(minY, child.y);
      maxX = Math.max(maxX, child.x + child.w);
      maxY = Math.max(maxY, child.y + child.h);
    }
    if (!Number.isFinite(minX)) continue;

    const pad = group.type === 'boundary' ? layout.boundaryPadding : layout.groupPadding;
    const top = layout.labelSpace;
    group.x = round(minX - pad);
    group.y = round(minY - pad - top);
    group.w = round(maxX - minX + pad * 2);
    group.h = round(maxY - minY + pad * 2 + top);
  }
}

function normalizeOrigin(nodes) {
  let minX = 0;
  let minY = 0;
  for (const node of Object.values(nodes)) {
    if (![node.x, node.y].every(Number.isFinite)) continue;
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
  }
  const dx = minX < 0 ? -minX + 40 : 0;
  const dy = minY < 0 ? -minY + 40 : 0;
  if (!dx && !dy) return;

  for (const node of Object.values(nodes)) {
    if (Number.isFinite(node.x)) node.x = round(node.x + dx);
    if (Number.isFinite(node.y)) node.y = round(node.y + dy);
  }
}

function applyCanvas(diagram, nodes, layout) {
  let maxX = 0;
  let maxY = 0;
  let minX = Infinity;
  let minY = Infinity;
  for (const node of Object.values(nodes)) {
    if (![node.x, node.y, node.w, node.h].every(Number.isFinite)) continue;
    minX = Math.min(minX, node.x);
    minY = Math.min(minY, node.y);
    maxX = Math.max(maxX, node.x + node.w);
    maxY = Math.max(maxY, node.y + node.h);
  }
  if (!Number.isFinite(minX)) return;

  const computedW = round(maxX + layout.margin);
  const computedH = round(maxY + layout.margin);
  if (layout.autoCanvas || !diagram.canvas) {
    diagram.canvas = { width: computedW, height: computedH };
    return;
  }
  diagram.canvas.width = Math.max(diagram.canvas.width || 0, computedW);
  diagram.canvas.height = Math.max(diagram.canvas.height || 0, computedH);
}

function round(value) {
  return Math.round(value * 100) / 100;
}
