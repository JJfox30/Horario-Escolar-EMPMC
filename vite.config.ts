import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const ROOT_DIR = import.meta.dirname;

function normalizeBasePath(raw?: string): string {
  if (!raw || raw.trim() === '' || raw.trim() === '/') return '/';
  let b = raw.trim();
  if (!b.startsWith('/')) b = '/' + b;
  if (!b.endsWith('/')) b = b + '/';
  return b;
}

const BASE_PATH = normalizeBasePath(process.env.VITE_BASE_PATH);

function collectPrecacheUrls(distDir: string, basePath: string): string[] {
  const withBase = (relPath: string) =>
    basePath + relPath.replace(/^\/+/, '');
  const urls = new Set<string>([
    basePath,
    withBase('index.html'),
    withBase('manifest.webmanifest'),
  ]);
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        // Skip oversized raw reference documents from eager precache
        if (entry.name === 'aistudio') continue;
        walk(fullPath);
      } else {
        const rel = path.relative(distDir, fullPath).replace(/\\/g, '/');
        if (rel === 'sw.js' || rel === '404.html') continue;
        // PDF/OCR são preguiçosos: não entram no precache do PWA, só
        // baixam quando o usuário importa um horário pronto.
        if (/(pdf|tesseract|ocr|horarioImport|worker\.min)/i.test(rel)) continue;
        if (/\.(js|css|png|jpg|jpeg|svg|webp|ico|woff2?|webmanifest|html)$/i.test(rel)) {
          urls.add(withBase(rel));
        }
      }
    }
  };
  walk(distDir);
  return Array.from(urls).sort();
}

export default defineConfig(() => {
  return {
    base: BASE_PATH,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'inject-sw-precache',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const swPath = path.join(distDir, 'sw.js');
          if (!fs.existsSync(swPath)) return;

          const precacheUrls = collectPrecacheUrls(distDir, BASE_PATH);
          const hash = crypto
            .createHash('sha256')
            .update(precacheUrls.join('|'))
            .update(fs.readFileSync(path.join(distDir, 'index.html')))
            .digest('hex')
            .slice(0, 12);

          const raw = fs.readFileSync(swPath, 'utf-8');
          const injected = raw
            .replaceAll('__CACHE_VERSION__', hash)
            .replaceAll('__BASE_PATH__', BASE_PATH)
            .replaceAll('__PRECACHE_URLS__', JSON.stringify(precacheUrls));

          fs.writeFileSync(swPath, injected, 'utf-8');
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'ocr-tesseract',
                test: /tesseract\.js/,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
