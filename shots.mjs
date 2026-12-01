// Take the entry's screenshots: serve game/ locally, open each scripted
// scene in headless Chromium, wait for the scene to stage itself, and save a
// JPEG. Run from the repo root:
//   node shots.mjs
// Screenshots land in screenshots/ as 1-start.jpg, 2-play.jpg, 3-end.jpg
// (1280x800, JPEG quality 82, each well under 256 KiB).

import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = dirname(fileURLToPath(import.meta.url));
const GAME_DIR = join(ROOT, 'game');
const OUT_DIR = join(ROOT, 'screenshots');

const MIME = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

const SCENES = [
  { scene: 'start', file: '1-start.jpg', query: '?shot=start&seed=1' },
  { scene: 'play', file: '2-play.jpg', query: '?shot=play&seed=1' },
  { scene: 'end', file: '3-end.jpg', query: '?shot=end&seed=1' },
];

function serve() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      const path = join(GAME_DIR, url === '/' ? 'index.html' : url);
      if (!existsSync(path)) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
      res.end(readFileSync(path));
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function main() {
  const { server, port } = await serve();
  const browser = await chromium.launch();
  try {
    for (const shot of SCENES) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      await page.goto(`http://127.0.0.1:${port}/index.html${shot.query}`, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: join(OUT_DIR, shot.file), type: 'jpeg', quality: 82 });
      console.log(`shot ${shot.file} (${shot.scene}) errors: ${errors.length ? errors.join(' | ') : 'none'}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log('done');
}

main();
