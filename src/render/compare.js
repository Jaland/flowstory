// ================================================================
// Static comparison view renderer (ADR 0002).
//
// Produces a standalone SVG document from diagram.views.compare.
// Pure string generation: no DOM, no Canvas.
// ================================================================

const THEMES = {
  light: {
    bg: '#f8fafc', panel: '#ffffff', text: '#111827', dim: '#64748b',
    border: '#cbd5e1', groupBg: '#f1f5f9', header: '#e2e8f0',
    neutral: '#64748b', proposed: '#15803d', critical: '#b91c1c', muted: '#94a3b8',
    accent: '#2563eb', error: '#b91c1c',
  },
  dark: {
    bg: '#0d1117', panel: '#161b22', text: '#e6edf3', dim: '#8b949e',
    border: '#30363d', groupBg: '#111827', header: '#1f2937',
    neutral: '#8b949e', proposed: '#3fb950', critical: '#f85149', muted: '#6e7681',
    accent: '#58a6ff', error: '#f85149',
  },
};

const TONE_KEYS = new Set(['neutral', 'proposed', 'critical', 'muted']);

export function renderCompare(diagram, options = {}) {
  const root = options.view || diagram.views?.compare;
  if (!root) throw new Error('renderCompare: diagram.views.compare is required');
  let view = root;
  if (root.flows) {
    const key = options.flow || Object.keys(root.flows)[0];
    view = root.flows[key];
    if (!view) throw new Error(`renderCompare: unknown compare flow "${key}"`);
  }
  if (!Array.isArray(view.columns) || view.columns.length === 0) {
    throw new Error('renderCompare: views.compare.columns must be a non-empty array');
  }

  const theme = THEMES[options.theme || view.theme || diagram.theme || 'light'] || THEMES.light;
  const nodes = diagram.nodes || {};
  const columnWidth = options.columnWidth || view.columnWidth || 560;
  const gap = options.columnGap || view.columnGap || 64;
  const margin = 40;
  const headerHeight = 48;
  const tileHeight = options.tileHeight || view.tileHeight || 70;
  const tileGap = 10;
  const groupPad = 14;
  const tabHeight = 24;
  const groupGap = 22;

  const tileRects = new Map();
  const groupRects = new Map();
  const columns = [];
  let maxHeight = 0;

  view.columns.forEach((column, ci) => {
    const x = margin + ci * (columnWidth + gap);
    let y = margin + headerHeight;
    const groups = [];
    const loose = [];
    const groupDefs = new Map((column.groups || []).map((g) => [g.id, g]));
    const items = column.items || [
      ...(column.groups || []).map((g) => ({ group: g.id })),
      ...(column.loose || []).map((id) => ({ node: id })),
    ];

    for (const item of items) {
      if (item.group) {
        const group = groupDefs.get(item.group);
        if (!group) continue;
        const groupY = y + tabHeight;
        const tileStart = groupY + groupPad;
        const groupTiles = [];
        (group.nodes || []).forEach((id, ti) => {
          const rect = {
            id, x: x + groupPad, y: tileStart + ti * (tileHeight + tileGap),
            w: columnWidth - groupPad * 2, h: tileHeight, node: nodes[id] || {},
          };
          groupTiles.push(rect);
          tileRects.set(id, rect);
        });
        const height = groupPad * 2 + groupTiles.length * tileHeight + Math.max(0, groupTiles.length - 1) * tileGap;
        const groupRect = {
          id: group.id, x, y: groupY, w: columnWidth, h: height,
          label: group.label, tone: group.tone || column.tone || 'neutral',
        };
        groupRects.set(group.id, groupRect);
        groups.push({ rect: groupRect, tiles: groupTiles, tabY: groupY - tabHeight });
        y = groupY + height + groupGap;
      } else if (item.node) {
        const id = item.node;
        const rect = { id, x, y, w: columnWidth, h: tileHeight, node: nodes[id] || {} };
        loose.push(rect);
        tileRects.set(id, rect);
        y += tileHeight + tileGap;
      }
    }

    const height = y - (margin + headerHeight);
    maxHeight = Math.max(maxHeight, height);
    columns.push({ x, heading: column.heading, tone: column.tone || 'neutral', groups, loose });
  });

  const legendHeight = (view.legend && view.legend.length) || view.footnote ? 78 : 20;
  const width = margin * 2 + view.columns.length * columnWidth + (view.columns.length - 1) * gap;
  const height = margin * 2 + headerHeight + maxHeight + legendHeight;

  const calls = renderCalls(view.calls || [], tileRects, groupRects, theme);
  const body = columns.map((column) => renderColumn(column, theme, columnWidth, tileHeight, tabHeight, groupPad)).join('');
  const legend = renderLegend(view, theme, margin, height - legendHeight + 8, width - margin * 2);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Inter, system-ui, -apple-system, Segoe UI, sans-serif">
  <defs>
    ${marker('arrow-blue', theme.accent)}
    ${marker('arrow-green', theme.proposed)}
    ${marker('arrow-red', theme.critical)}
  </defs>
  <style>
    text { fill: ${theme.text}; }
    .title { font-weight: 700; }
    .dim { fill: ${theme.dim}; }
    .mono { font-family: 'SF Mono', Menlo, monospace; }
    .tile-title { font-size: 13px; font-weight: 700; }
    .tile-note { font-size: 10px; fill: ${theme.dim}; }
    .tile-sub { font-size: 10.5px; fill: ${theme.dim}; }
    .group-label { font-size: 11px; font-weight: 700; }
    .column-heading { font-size: 15px; font-weight: 800; letter-spacing: .02em; }
    .legend-text { font-size: 11px; }
  </style>
  <rect width="100%" height="100%" fill="${theme.bg}"/>
  ${columns.map((c) => `<text x="${c.x}" y="${margin + 22}" class="column-heading" fill="${tone(theme, c.tone)}">${esc(c.heading)}</text>`).join('')}
  ${calls}
  ${body}
  ${legend}
</svg>`;
}

function renderColumn(column, theme, width, tileHeight, tabHeight, pad) {
  const parts = [];
  for (const group of column.groups) {
    const g = group.rect;
    const color = tone(theme, g.tone);
    parts.push(`<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="10" fill="${theme.groupBg}" stroke="${color}" stroke-width="1.4" stroke-dasharray="6 4"/>`);
    const tabW = Math.max(120, g.label.length * 6.4 + 26);
    parts.push(`<rect x="${g.x + 14}" y="${group.tabY}" width="${tabW}" height="${tabHeight}" rx="6" fill="${color}"/>`);
    parts.push(`<text x="${g.x + 14 + tabW / 2}" y="${group.tabY + 17}" text-anchor="middle" class="group-label" fill="${theme.bg}">${esc(g.label)}</text>`);
    for (const tile of group.tiles) parts.push(renderTile(tile, theme, tileHeight));
  }
  for (const tile of column.loose) parts.push(renderTile(tile, theme, tileHeight));
  return parts.join('');
}

function renderTile(tile, theme, h) {
  const n = tile.node;
  const color = tone(theme, n.tone || 'neutral');
  const critical = n.tone === 'critical';
  const fill = critical ? tint(theme.critical, theme) : theme.panel;
  const border = critical ? theme.critical : theme.border;
  const parts = [];
  parts.push(`<rect x="${tile.x}" y="${tile.y}" width="${tile.w}" height="${h}" rx="9" fill="${fill}" stroke="${border}" stroke-width="${critical ? 2 : 1.2}"/>`);
  parts.push(iconSvg(n.icon, tile.x + 14, tile.y + 14, color));
  const titleX = tile.x + 42;
  parts.push(`<text x="${titleX}" y="${tile.y + 24}" class="tile-title">${esc(n.label || tile.id)}</text>`);
  if (n.note) {
    parts.push(`<text x="${tile.x + tile.w - 12}" y="${tile.y + 24}" text-anchor="end" class="tile-note">${esc(n.note)}</text>`);
  }
  if (n.sublabel) {
    const lines = wrap(n.sublabel, tile.w - 56, 10.5, false).slice(0, 2);
    lines.forEach((line, i) => {
      parts.push(`<text x="${titleX}" y="${tile.y + 42 + i * 13}" class="tile-sub">${esc(line)}</text>`);
    });
  }
  if (n.tag) {
    parts.push(`<rect x="${tile.x + tile.w - 70}" y="${tile.y + h - 22}" width="58" height="14" rx="7" fill="${theme.header}"/>`);
    parts.push(`<text x="${tile.x + tile.w - 41}" y="${tile.y + h - 12}" text-anchor="middle" class="tile-note">${esc(n.tag)}</text>`);
  }
  return parts.join('');
}

function renderCalls(calls, tileRects, groupRects, theme) {
  return calls.map((call) => {
    const a = tileRects.get(call.from) || groupRects.get(call.from);
    const b = tileRects.get(call.to) || groupRects.get(call.to);
    if (!a || !b) return '';
    const moves = call.style === 'moves';
    const color = moves ? theme.critical : call.style === 'response' ? theme.proposed : theme.accent;
    const mx = moves ? 'arrow-red' : call.style === 'response' ? 'arrow-green' : 'arrow-blue';
    let path;
    let x1;
    let y1;
    let x2;
    let y2;
    if (Math.abs(a.x - b.x) < 2) {
      const down = b.y >= a.y;
      x1 = a.x + a.w / 2;
      y1 = down ? a.y + a.h : a.y;
      x2 = b.x + b.w / 2;
      y2 = down ? b.y : b.y + b.h;
      const bend = Math.max(24, Math.abs(y2 - y1) * 0.4) * (down ? 1 : -1);
      path = `M ${x1} ${y1} C ${x1} ${y1 + bend}, ${x2} ${y2 - bend}, ${x2} ${y2}`;
    } else {
      x1 = a.x + a.w;
      y1 = a.y + a.h / 2;
      x2 = b.x;
      y2 = b.y + b.h / 2;
      const dir = x2 >= x1 ? 1 : -1;
      const c1 = x1 + dir * Math.max(40, Math.abs(x2 - x1) * 0.35);
      const c2 = x2 - dir * Math.max(40, Math.abs(x2 - x1) * 0.35);
      path = `M ${x1} ${y1} C ${c1} ${y1}, ${c2} ${y2}, ${x2} ${y2}`;
    }
    const dash = moves ? ' stroke-dasharray="7 6"' : '';
    const parts = [`<path d="${path}" fill="none" stroke="${color}" stroke-width="2"${dash} marker-end="url(#${mx})"/>`];
    if (call.label) {
      const lx = (x1 + x2) / 2;
      const ly = (y1 + y2) / 2;
      const w = call.label.length * 6.2 + 18;
      parts.push(`<rect x="${lx - w / 2}" y="${ly - 12}" width="${w}" height="22" rx="11" fill="${theme.panel}" stroke="${color}" stroke-width="1.2"/>`);
      parts.push(`<text x="${lx}" y="${ly + 3}" text-anchor="middle" font-size="11" fill="${color}">${esc(call.label)}</text>`);
    }
    return parts.join('');
  }).join('');
}

function renderLegend(view, theme, x, y, width) {
  const icons = [
    ['critical-outline', (cx, cy) => `<rect x="${cx}" y="${cy - 6}" width="18" height="12" rx="3" fill="${theme.panel}" stroke="${theme.critical}" stroke-width="2"/>`],
    ['request', (cx, cy) => `<line x1="${cx}" y1="${cy}" x2="${cx + 22}" y2="${cy}" stroke="${theme.accent}" stroke-width="2" marker-end="url(#arrow-blue)"/>`],
    ['moves', (cx, cy) => `<line x1="${cx}" y1="${cy}" x2="${cx + 22}" y2="${cy}" stroke="${theme.critical}" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#arrow-red)"/>`],
    ['group', (cx, cy) => `<rect x="${cx}" y="${cy - 7}" width="20" height="14" rx="3" fill="none" stroke="${theme.neutral}" stroke-width="1.4" stroke-dasharray="5 3"/>`],
  ];
  const parts = [`<rect x="${x}" y="${y}" width="${width}" height="76" rx="10" fill="${theme.panel}" stroke="${theme.border}"/>`];
  let cx = x + 18;
  const cy = y + 26;
  for (const entry of view.legend || []) {
    const draw = icons.find(([s]) => s === entry.style)?.[1] || icons[1][1];
    parts.push(draw(cx, cy));
    parts.push(`<text x="${cx + 30}" y="${cy + 4}" class="legend-text">${esc(entry.label)}</text>`);
    cx += 34 + entry.label.length * 6.3 + 22;
  }
  if (view.footnote) {
    parts.push(`<text x="${x + 18}" y="${y + 58}" class="legend-text dim">${esc(view.footnote)}</text>`);
  }
  return parts.join('');
}

function marker(id, color) {
  return `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${color}"/></marker>`;
}

function tone(theme, value) {
  return theme[TONE_KEYS.has(value) ? value : 'neutral'];
}

function tint(color, theme) {
  return theme === THEMES.dark ? `${color}22` : `${color}0d`;
}

function iconSvg(token, x, y, color) {
  const paths = {
    hexagon: 'M10 2 L17 6 V14 L10 18 L3 14 V6 Z',
    cube: 'M10 2 L17 6 V14 L10 18 L3 14 V6 Z M3 6 L10 10 L17 6 M10 10 V18',
    shield: 'M10 2 L17 5 V10 C17 14 14 17 10 18 C6 17 3 14 3 10 V5 Z',
    route: 'M4 15 C4 9 16 12 16 5 M13 5 H16 V8',
    sliders: 'M4 5 H16 M4 10 H16 M4 15 H16',
    person: 'M10 4 A3 3 0 1 0 10 10 A3 3 0 1 0 10 4 M4 17 C4 13 7 12 10 12 C13 12 16 13 16 17',
    database: 'M4 5 C4 3 16 3 16 5 V15 C16 17 4 17 4 15 Z M4 10 C4 12 16 12 16 10',
    cloud: 'M6 14 C3 14 3 10 6 10 C6 7 11 6 13 9 C16 9 16 14 13 14 Z',
    gear: 'M10 5 V2 M10 18 V15 M5 10 H2 M18 10 H15 M6.5 6.5 L4.5 4.5 M15.5 15.5 L13.5 13.5 M13.5 6.5 L15.5 4.5 M4.5 15.5 L6.5 13.5 M10 7 A3 3 0 1 0 10 13 A3 3 0 1 0 10 7',
  };
  const path = paths[token] || 'M10 3 A7 7 0 1 0 10 17 A7 7 0 1 0 10 3';
  const fill = ['hexagon', 'cube', 'shield', 'cloud', 'database'].includes(token) ? color : 'none';
  return `<g transform="translate(${x} ${y})"><path d="${path}" fill="${fill}" stroke="${color}" stroke-width="1.7" stroke-linejoin="round"/></g>`;
}

function wrap(text, maxWidth, fontSize, bold) {
  const char = fontSize * (bold ? 0.6 : 0.54);
  const maxChars = Math.max(8, Math.floor(maxWidth / char));
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
