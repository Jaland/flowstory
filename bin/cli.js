#!/usr/bin/env node

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve, dirname, basename, extname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const command = args[0];

switch (command) {
  case 'validate': {
    const file = args[1];
    if (!file) {
      console.error('Usage: flowstory validate <diagram.json>');
      process.exit(1);
    }
    const { loadDiagramFile } = await import('../src/schema/file-loader.js');
    try {
      loadDiagramFile(file);
      console.log('✓ Valid FlowStory diagram');
      process.exit(0);
    } catch (e) {
      console.error('✗ Invalid diagram:');
      console.error(`  ${e.message}`);
      process.exit(1);
    }
    break;
  }

  case 'build': {
    const file = args[1];
    if (!file || file.startsWith('-')) {
      console.error('Usage: flowstory build <diagram.json> [-o <output>] [--stdout] [--engine dagre|manual] [--view compare] [--flow <id>] [--all-flows] [--theme light|dark] [--force]');
      process.exit(1);
    }

    const raw = JSON.parse(readFileSync(resolve(file), 'utf-8'));
    const hadCanvas = raw.canvas !== undefined;
    const viewIndex = args.indexOf('--view');
    const view = viewIndex >= 0 ? args[viewIndex + 1] : 'layout';
    const flowIndex = args.indexOf('--flow');
    const flow = flowIndex >= 0 ? args[flowIndex + 1] : undefined;
    const themeIndex = args.indexOf('--theme');
    const theme = themeIndex >= 0 ? args[themeIndex + 1] : undefined;
    const stdout = args.includes('--stdout');
    const force = args.includes('--force');
    const engineIndex = args.indexOf('--engine');
    const engine = engineIndex >= 0 ? args[engineIndex + 1] : undefined;
    const outIndex = args.indexOf('-o');
    const outFile = outIndex >= 0 ? args[outIndex + 1] : (view === 'compare' ? defaultComparePath(file, flow) : defaultLayoutPath(file));

    const { loadDiagramFile } = await import('../src/schema/file-loader.js');
    const { validateDiagram } = await import('../src/schema/validator.js');

    const diagram = loadDiagramFile(file);

    if (view === 'compare') {
      const { renderCompare } = await import('../src/render/compare.js');
      if (args.includes('--all-flows')) {
        const flows = Object.keys(diagram.views?.compare?.flows || {});
        if (!flows.length) {
          console.error('✗ --all-flows requires views.compare.flows');
          process.exit(1);
        }
        for (const id of flows) {
          const output = defaultComparePath(file, id);
          mkdirSync(resolve(output, '..'), { recursive: true });
          writeFileSync(resolve(output), renderCompare(diagram, { flow: id, theme }));
          console.log(`✓ Wrote ${output}`);
        }
        process.exit(0);
      }
      const svg = renderCompare(diagram, { flow, theme });
      if (stdout) process.stdout.write(svg);
      else {
        mkdirSync(resolve(outFile, '..'), { recursive: true });
        writeFileSync(resolve(outFile), svg);
        console.log(`✓ Wrote ${outFile}`);
      }
      process.exit(0);
    }

    const { layoutDiagram } = await import('../src/layout/engine.js');
    const { diagram: laidOut, warnings } = layoutDiagram(diagram, {
      autoCanvas: !hadCanvas,
      ...(engine ? { engine } : {}),
    });
    for (const warning of warnings) console.error(`warning: ${warning}`);

    const result = validateDiagram(laidOut);
    if (!result.valid) {
      console.error('✗ Layout produced an invalid diagram:');
      result.errors.forEach((e) => console.error(`  ${e}`));
      if (!force) process.exit(1);
    }

    const json = JSON.stringify(laidOut, null, 2) + '\n';
    if (stdout) {
      process.stdout.write(json);
    } else {
      writeFileSync(resolve(outFile), json);
      console.log(`✓ Wrote ${outFile}`);
    }
    process.exit(result.valid ? 0 : 1);
    break;
  }

  case 'export': {
    const file = args[1];
    if (!file || file.startsWith('-')) {
      console.error('Usage: flowstory export <diagram.json> --view compare [-o <output.png>] [--flow <id>] [--theme light|dark]');
      process.exit(1);
    }
    const viewIndex = args.indexOf('--view');
    const view = viewIndex >= 0 ? args[viewIndex + 1] : 'compare';
    if (view !== 'compare') {
      console.error('Only --view compare is supported');
      process.exit(1);
    }
    const flowIndex = args.indexOf('--flow');
    const flow = flowIndex >= 0 ? args[flowIndex + 1] : undefined;
    const themeIndex = args.indexOf('--theme');
    const theme = themeIndex >= 0 ? args[themeIndex + 1] : undefined;
    const outIndex = args.indexOf('-o');
    const outFile = outIndex >= 0 ? args[outIndex + 1] : defaultComparePath(file, flow).replace(/\.svg$/, '.png');

    const { loadDiagramFile } = await import('../src/schema/file-loader.js');
    const { renderCompare } = await import('../src/render/compare.js');
    const svg = renderCompare(loadDiagramFile(file), { flow, theme });

    let chromium;
    try {
      ({ chromium } = await import('playwright'));
    } catch {
      console.error('Playwright is required for PNG export. Run: npm install');
      process.exit(1);
    }
    const launch = { channel: 'chrome' };
    if (existsSync('/usr/bin/google-chrome')) launch.executablePath = '/usr/bin/google-chrome';
    const browser = await chromium.launch(launch);
    const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:#fff}</style>${svg}`);
    mkdirSync(resolve(outFile, '..'), { recursive: true });
    const el = await page.$('svg');
    await el.screenshot({ path: resolve(outFile) });
    await browser.close();
    console.log(`✓ Wrote ${outFile}`);
    process.exit(0);
    break;
  }

  case 'prompt': {
    const promptPath = resolve(__dirname, '..', 'docs', 'schema.md');
    try {
      const content = readFileSync(promptPath, 'utf-8');
      console.log(content);
    } catch {
      console.error('docs/schema.md not found at', promptPath);
      process.exit(1);
    }
    break;
  }

  case 'dev': {
    const port = args[1] || 9000;
    const { createServer } = await import('http');
    const { readFile } = await import('fs/promises');
    const { join, extname } = await import('path');

    const mimeTypes = {
      '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
      '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
    };

    createServer(async (req, res) => {
      const url = req.url === '/' ? '/index.html' : req.url;
      const filePath = join(process.cwd(), url);
      try {
        const data = await readFile(filePath);
        const ext = extname(filePath);
        res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    }).listen(port, () => {
      console.log(`FlowStory dev server running at http://localhost:${port}`);
    });
    break;
  }

  default:
    console.log(`FlowStory CLI

Usage:
  flowstory build <diagram.json> [-o <out>] [--stdout] [--engine dagre|manual]
                                     Compute geometry and write a resolved diagram
  flowstory build <diagram.json> --view compare [-o <out.svg>] [--flow <id>] [--all-flows]
                                     Render a static comparison view as SVG
  flowstory export <diagram.json> --view compare [-o <out.png>] [--flow <id>]
                                     Rasterize the comparison view to PNG
  flowstory validate <diagram.json>  Validate a diagram against the schema
  flowstory prompt                   Print the canonical schema to stdout
  flowstory dev [port]               Start a dev server (default: 9000)
`);
    break;
}

function defaultLayoutPath(file) {
  const ext = extname(file);
  const stem = basename(file, ext);
  return resolve(dirname(file), `${stem}.layout${ext || '.json'}`);
}

function defaultComparePath(file, flow) {
  const ext = extname(file);
  const stem = basename(file, ext);
  return resolve(dirname(file), 'compare', `${stem}${flow ? `.${flow}` : ''}.svg`);
}
