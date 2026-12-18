// ================================================================
// JSON Schema Validator for FlowStory diagram definitions.
//
// Pure JS -- no external dependencies.  Returns { valid, errors }.
// ================================================================

/**
 * Validate a parsed FlowStory diagram JSON object.
 *
 * Checks:
 *   - `meta` exists and has `title` (string)
 *   - `nodes` exists and is a non-empty object; each node has
 *     x, y, w, h (numbers) and label (string)
 *   - `flows` exists and is a non-empty object; each flow has
 *     `label` (string) and `steps` (array)
 *   - Each step has `text` (string) and `mode` ("arrow" or "lightup")
 *   - Arrow steps must have `from`, `to`, `color`, `num`
 *   - Lightup steps must have `target` and `badge`
 *   - All node references in steps (from, to, target) must exist in nodes
 *   - Optional sections (tooltips, inspector, canvas, theme) validated
 *     when present
 *
 * @param {object} diagram -- the parsed diagram object
 * @returns {{ valid: boolean, errors?: string[] }}
 */
export function validateDiagram(diagram) {
  const errors = [];

  if (diagram == null || typeof diagram !== 'object' || Array.isArray(diagram)) {
    return { valid: false, errors: ['Diagram must be a non-null object'] };
  }

  // ------------------------------------------------------------------
  // meta
  // ------------------------------------------------------------------
  validateMeta(diagram.meta, errors);

  // ------------------------------------------------------------------
  // nodes
  // ------------------------------------------------------------------
  const geometryRequired = !diagram.layout || diagram.layout.engine === 'manual';
  const nodeIds = validateNodes(diagram.nodes, errors, geometryRequired);
  validateNodeGroups(diagram.nodes, errors);

  // ------------------------------------------------------------------
  // flows
  // ------------------------------------------------------------------
  validateFlows(diagram.flows, nodeIds, errors);

  // ------------------------------------------------------------------
  // optional top-level sections
  // ------------------------------------------------------------------
  if (diagram.tooltips !== undefined) {
    validateTooltips(diagram.tooltips, nodeIds, errors);
  }
  if (diagram.inspector !== undefined) {
    validateInspector(diagram.inspector, errors);
  }
  if (diagram.canvas !== undefined) {
    validateCanvas(diagram.canvas, errors);
  }
  if (diagram.theme !== undefined) {
    validateTheme(diagram.theme, errors);
  }
  if (diagram.layout !== undefined) {
    validateLayout(diagram.layout, errors);
  }
  if (diagram.views !== undefined) {
    validateViews(diagram.views, nodeIds, errors);
  }

  return errors.length === 0
    ? { valid: true }
    : { valid: false, errors };
}

// ====================================================================
// Section validators
// ====================================================================

function validateMeta(meta, errors) {
  if (meta == null || typeof meta !== 'object' || Array.isArray(meta)) {
    errors.push('meta: must be an object');
    return;
  }
  if (typeof meta.title !== 'string' || meta.title.length === 0) {
    errors.push('meta.title: must be a non-empty string');
  }
  // meta.version, meta.description, etc. are optional -- no validation
}

function validateNodes(nodes, errors, geometryRequired = true) {
  const ids = new Set();

  if (nodes == null || typeof nodes !== 'object' || Array.isArray(nodes)) {
    errors.push('nodes: must be a non-empty object');
    return ids;
  }

  const keys = Object.keys(nodes);
  if (keys.length === 0) {
    errors.push('nodes: must contain at least one node');
    return ids;
  }

  for (const key of keys) {
    ids.add(key);
    const node = nodes[key];
    const prefix = `nodes.${key}`;

    if (node == null || typeof node !== 'object' || Array.isArray(node)) {
      errors.push(`${prefix}: must be an object`);
      continue;
    }

    if (geometryRequired) {
      requireFiniteNumber(node, 'x', prefix, errors);
      requireFiniteNumber(node, 'y', prefix, errors);
      requireFiniteNumber(node, 'w', prefix, errors);
      requireFiniteNumber(node, 'h', prefix, errors);
    } else {
      for (const field of ['x', 'y', 'w', 'h']) {
        if (node[field] !== undefined) {
          requireFiniteNumber(node, field, prefix, errors);
        }
      }
    }

    if (node.type !== 'boundary') {
      if (typeof node.label !== 'string' || node.label.length === 0) {
        errors.push(`${prefix}.label: must be a non-empty string`);
      }
    } else if (node.label !== undefined && typeof node.label !== 'string') {
      errors.push(`${prefix}.label: must be a string`);
    }
    if (node.type !== undefined) {
      const types = ['box', 'icon', 'database', 'plugin', 'container', 'boundary'];
      if (!types.includes(node.type)) {
        errors.push(`${prefix}.type: must be one of ${types.join(', ')}`);
      }
    }
    if (node.group !== undefined && typeof node.group !== 'string') {
      errors.push(`${prefix}.group: must be a string node id`);
    }
    if (node.note !== undefined && typeof node.note !== 'string') {
      errors.push(`${prefix}.note: must be a string`);
    }
    if (node.icon !== undefined && typeof node.icon !== 'string') {
      errors.push(`${prefix}.icon: must be a string`);
    }
    if (node.tag !== undefined && typeof node.tag !== 'string') {
      errors.push(`${prefix}.tag: must be a string`);
    }
    if (node.tone !== undefined && !['neutral','proposed','critical','muted'].includes(node.tone)) {
      errors.push(`${prefix}.tone: must be neutral, proposed, critical, or muted`);
    }
    validatePoint(node.at, 'at', prefix, errors);
    validatePoint(node.size, 'size', prefix, errors);
  }

  return ids;
}

function validatePoint(value, field, prefix, errors) {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length !== 2) {
    errors.push(`${prefix}.${field}: must be a [number, number] tuple`);
    return;
  }
  for (const part of value) {
    if (typeof part !== 'number' || !isFinite(part)) {
      errors.push(`${prefix}.${field}: values must be finite numbers`);
      return;
    }
  }
}

function validateNodeGroups(nodes, errors) {
  if (nodes == null || typeof nodes !== 'object' || Array.isArray(nodes)) return;
  for (const [key, node] of Object.entries(nodes)) {
    if (!node || typeof node !== 'object' || node.group === undefined) continue;
    const parent = nodes[node.group];
    if (!parent || typeof parent !== 'object') {
      errors.push(`nodes.${key}.group: references unknown node "${node.group}"`);
    } else if (parent.type !== 'container' && parent.type !== 'boundary') {
      errors.push(
        `nodes.${key}.group: "${node.group}" must be a container or boundary`
      );
    }
  }
}

function validateViews(views, nodeIds, errors) {
  if (views == null || typeof views !== 'object' || Array.isArray(views)) {
    errors.push('views: must be an object');
    return;
  }
  if (views.compare !== undefined) {
    validateCompareView(views.compare, nodeIds, errors);
  }
}

function validateCompareView(compare, nodeIds, errors) {
  if (compare == null || typeof compare !== 'object' || Array.isArray(compare)) {
    errors.push('views.compare: must be an object');
    return;
  }
  if (compare.flows !== undefined) {
    if (compare.flows == null || typeof compare.flows !== 'object' || Array.isArray(compare.flows)) {
      errors.push('views.compare.flows: must be an object keyed by flow id');
    } else {
      for (const [id, flowView] of Object.entries(compare.flows)) {
        validateCompareView(flowView, nodeIds, errors, `views.compare.flows.${id}.`);
      }
    }
    return;
  }
  if (!Array.isArray(compare.columns) || compare.columns.length === 0) {
    errors.push('views.compare.columns: must be a non-empty array');
    return;
  }
  const groupIds = new Set();
  compare.columns.forEach((column, ci) => {
    const prefix = `views.compare.columns[${ci}]`;
    if (typeof column.heading !== 'string' || !column.heading) {
      errors.push(`${prefix}.heading: must be a non-empty string`);
    }
    if (column.tone !== undefined && !['neutral','proposed','critical','muted'].includes(column.tone)) {
      errors.push(`${prefix}.tone: must be neutral, proposed, critical, or muted`);
    }
    if (column.groups !== undefined) {
      if (!Array.isArray(column.groups)) {
        errors.push(`${prefix}.groups: must be an array`);
      } else {
        column.groups.forEach((group, gi) => {
          const gp = `${prefix}.groups[${gi}]`;
          if (typeof group.id !== 'string' || !group.id) errors.push(`${gp}.id: required`);
          else groupIds.add(group.id);
          if (typeof group.label !== 'string' || !group.label) errors.push(`${gp}.label: required`);
          if (!Array.isArray(group.nodes)) {
            errors.push(`${gp}.nodes: must be an array`);
          } else {
            for (const id of group.nodes) {
              if (!nodeIds.has(id)) errors.push(`${gp}.nodes: unknown node "${id}"`);
            }
          }
        });
      }
    }
    if (column.loose !== undefined) {
      if (!Array.isArray(column.loose)) {
        errors.push(`${prefix}.loose: must be an array`);
      } else {
        for (const id of column.loose) {
          if (!nodeIds.has(id)) errors.push(`${prefix}.loose: unknown node "${id}"`);
        }
      }
    }
    if (column.items !== undefined) {
      if (!Array.isArray(column.items)) {
        errors.push(`${prefix}.items: must be an array`);
      } else {
        for (const item of column.items) {
          if (item.group !== undefined && typeof item.group !== 'string') {
            errors.push(`${prefix}.items.group: must be a group id`);
          }
          if (item.node !== undefined && !nodeIds.has(item.node)) {
            errors.push(`${prefix}.items.node: unknown node "${item.node}"`);
          }
        }
      }
    }
  });
  const refs = new Set([...nodeIds, ...groupIds]);
  if (compare.calls !== undefined) {
    if (!Array.isArray(compare.calls)) errors.push('views.compare.calls: must be an array');
    else compare.calls.forEach((call, i) => {
      const p = `views.compare.calls[${i}]`;
      if (!refs.has(call.from)) errors.push(`${p}.from: unknown node or group "${call.from}"`);
      if (!refs.has(call.to)) errors.push(`${p}.to: unknown node or group "${call.to}"`);
    });
  }
  if (compare.legend !== undefined && !Array.isArray(compare.legend)) {
    errors.push('views.compare.legend: must be an array');
  }
}

function validateLayout(layout, errors) {
  if (layout == null || typeof layout !== 'object' || Array.isArray(layout)) {
    errors.push('layout: must be an object');
    return;
  }
  if (layout.engine !== undefined && !['dagre', 'manual'].includes(layout.engine)) {
    errors.push('layout.engine: must be "dagre" or "manual"');
  }
  if (
    layout.direction !== undefined &&
    !['LR', 'RL', 'TB', 'BT'].includes(layout.direction)
  ) {
    errors.push('layout.direction: must be one of LR, RL, TB, BT');
  }
  for (const field of [
    'nodeGap', 'rankGap', 'groupPadding', 'boundaryPadding', 'labelSpace', 'margin',
    'nodeWidth', 'nodeHeight',
  ]) {
    if (layout[field] !== undefined) {
      if (typeof layout[field] !== 'number' || !isFinite(layout[field]) || layout[field] < 0) {
        errors.push(`layout.${field}: must be a non-negative number`);
      }
    }
  }
}

function validateFlows(flows, nodeIds, errors) {
  if (flows == null || typeof flows !== 'object' || Array.isArray(flows)) {
    errors.push('flows: must be a non-empty object');
    return;
  }

  const keys = Object.keys(flows);
  if (keys.length === 0) {
    errors.push('flows: must contain at least one flow');
    return;
  }

  for (const flowKey of keys) {
    const flow = flows[flowKey];
    const prefix = `flows.${flowKey}`;

    if (flow == null || typeof flow !== 'object' || Array.isArray(flow)) {
      errors.push(`${prefix}: must be an object with label and steps`);
      continue;
    }

    if (typeof flow.label !== 'string' || flow.label.length === 0) {
      errors.push(`${prefix}.label: must be a non-empty string`);
    }

    if (flow.hidden !== undefined && typeof flow.hidden !== 'boolean') {
      errors.push(`${prefix}.hidden: must be a boolean`);
    }

    if (!Array.isArray(flow.steps)) {
      errors.push(`${prefix}.steps: must be an array`);
      continue;
    }

    for (let i = 0; i < flow.steps.length; i++) {
      validateStep(flow.steps[i], `${prefix}.steps[${i}]`, nodeIds, errors);
    }
  }
}

function validateStep(step, prefix, nodeIds, errors) {
  if (step == null || typeof step !== 'object' || Array.isArray(step)) {
    errors.push(`${prefix}: must be an object`);
    return;
  }

  // text is required on every step
  if (typeof step.text !== 'string' || step.text.length === 0) {
    errors.push(`${prefix}.text: must be a non-empty string`);
  }

  // mode is required
  if (step.mode !== 'arrow' && step.mode !== 'lightup') {
    errors.push(`${prefix}.mode: must be "arrow" or "lightup"`);
    return; // can't validate mode-specific fields without a valid mode
  }

  if (step.mode === 'arrow') {
    requireNonEmptyString(step, 'from', prefix, errors);
    requireNonEmptyString(step, 'to', prefix, errors);
    requireNonEmptyString(step, 'color', prefix, errors);

    if (step.num === undefined) {
      errors.push(`${prefix}.num: required for arrow steps`);
    } else if (typeof step.num !== 'number' || !isFinite(step.num)) {
      errors.push(`${prefix}.num: must be a finite number`);
    }

    // Validate node references exist
    validateNodeRef(step.from, 'from', prefix, nodeIds, errors);
    validateNodeRef(step.to, 'to', prefix, nodeIds, errors);
  }

  if (step.mode === 'lightup') {
    requireNonEmptyString(step, 'target', prefix, errors);

    if (step.badge === undefined) {
      errors.push(`${prefix}.badge: required for lightup steps`);
    }

    // Validate node reference
    validateNodeRef(step.target, 'target', prefix, nodeIds, errors);
  }
}

// ------------------------------------------------------------------
// Optional sections
// ------------------------------------------------------------------

function validateTooltips(tooltips, nodeIds, errors) {
  if (typeof tooltips !== 'object' || Array.isArray(tooltips) || tooltips == null) {
    errors.push('tooltips: must be an object');
    return;
  }
  for (const key of Object.keys(tooltips)) {
    if (!nodeIds.has(key)) {
      errors.push(`tooltips.${key}: references unknown node "${key}"`);
    }
    const tip = tooltips[key];
    if (tip == null || typeof tip !== 'object' || Array.isArray(tip)) {
      errors.push(`tooltips.${key}: must be an object`);
      continue;
    }
    if (typeof tip.title !== 'string' || tip.title.length === 0) {
      errors.push(`tooltips.${key}.title: must be a non-empty string`);
    }
  }
}

function validateInspector(inspector, errors) {
  if (typeof inspector !== 'object' || Array.isArray(inspector) || inspector == null) {
    errors.push('inspector: must be an object');
    return;
  }
  if (inspector.initialHeaders !== undefined && !Array.isArray(inspector.initialHeaders)) {
    errors.push('inspector.initialHeaders: must be an array');
  }
  if (inspector.initialBody !== undefined && !Array.isArray(inspector.initialBody)) {
    errors.push('inspector.initialBody: must be an array');
  }
  if (inspector.mutations !== undefined) {
    if (typeof inspector.mutations !== 'object' || Array.isArray(inspector.mutations) || inspector.mutations == null) {
      errors.push('inspector.mutations: must be an object keyed by flow name');
    }
  }
}

function validateCanvas(canvas, errors) {
  if (typeof canvas !== 'object' || Array.isArray(canvas) || canvas == null) {
    errors.push('canvas: must be an object');
    return;
  }
  if (canvas.width !== undefined) {
    if (typeof canvas.width !== 'number' || !isFinite(canvas.width) || canvas.width <= 0) {
      errors.push('canvas.width: must be a positive number');
    }
  }
  if (canvas.height !== undefined) {
    if (typeof canvas.height !== 'number' || !isFinite(canvas.height) || canvas.height <= 0) {
      errors.push('canvas.height: must be a positive number');
    }
  }
}

function validateTheme(theme, errors) {
  if (typeof theme === 'string') {
    if (theme !== 'dark' && theme !== 'light') {
      errors.push('theme: must be "dark", "light", or an object');
    }
  } else if (typeof theme !== 'object' || Array.isArray(theme) || theme == null) {
    errors.push('theme: must be "dark", "light", or an object');
  }
}

// ====================================================================
// Helpers
// ====================================================================

function requireFiniteNumber(obj, field, prefix, errors) {
  if (obj[field] === undefined) {
    errors.push(`${prefix}.${field}: required`);
  } else if (typeof obj[field] !== 'number' || !isFinite(obj[field])) {
    errors.push(`${prefix}.${field}: must be a finite number`);
  }
}

function requireNonEmptyString(obj, field, prefix, errors) {
  if (typeof obj[field] !== 'string' || obj[field].length === 0) {
    errors.push(`${prefix}.${field}: must be a non-empty string`);
  }
}

function validateNodeRef(value, field, prefix, nodeIds, errors) {
  if (typeof value === 'string' && value.length > 0 && nodeIds.size > 0) {
    if (!nodeIds.has(value)) {
      errors.push(`${prefix}.${field}: references unknown node "${value}"`);
    }
  }
}
