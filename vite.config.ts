import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const ROOT_DIR = import.meta.dirname;

function collectPrecacheUrls(distDir: string): string[] {
  const urls = new Set<string>(['/', '/index.html', '/manifest.webmanifest']);
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        // Skip oversized raw reference documents from eager precache
        if (entry.name === 'aistudio') continue;
        walk(fullPath);
      } else {
        const rel = '/' + path.relative(distDir, fullPath).replace(/\\/g, '/');
        if (rel === '/sw.js') continue;
        if (/\.(js|css|png|jpg|jpeg|svg|webp|ico|woff2?|webmanifest|html)$/i.test(rel)) {
          urls.add(rel);
        }
      }
    }
  };
  walk(distDir);
  return Array.from(urls).sort();
}

export default defineConfig(() => {
  return {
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

          const precacheUrls = collectPrecacheUrls(distDir);
          const hash = crypto
            .createHash('sha256')
            .update(precacheUrls.join('|'))
            .update(fs.readFileSync(path.join(distDir, 'index.html')))
            .digest('hex')
            .slice(0, 12);

          const raw = fs.readFileSync(swPath, 'utf-8');
          const injected = raw
            .replace('__CACHE_VERSION__', hash)
            .replace('__PRECACHE_URLS__', JSON.stringify(precacheUrls));

          fs.writeFileSync(swPath, injected, 'utf-8');
        },
      },
    ],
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
