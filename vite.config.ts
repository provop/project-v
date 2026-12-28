import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'project-v-offline',
      apply: 'build',
      generateBundle(_, bundle) {
        const files = Object.keys(bundle).filter(
          (file) => !file.endsWith('.map'),
        )
        const hash = createHash('sha256')
        files.forEach((file) => {
          const entry = bundle[file]
          hash
            .update(file)
            .update(entry.type === 'chunk' ? entry.code : entry.source)
        })
        const publicFiles = ['ridge.webp', 'studies.webp', 'manifest.webmanifest', 'film-192.png', 'film-512.png']
        for (const file of publicFiles) {
          hash.update(file).update(readFileSync('public/' + file))
        }
        // Bump cache name when SW logic changes so older poisoned caches are purged.
        hash.update('sw-v2')
        const revision = hash.digest('hex').slice(0, 12)
        const precachedFiles = files.filter((file) => file !== 'index.html')
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `
const cacheName = 'project-v-${revision}';
const assets = ${JSON.stringify([...new Set(['./', ...publicFiles.map((file) => './' + file), ...precachedFiles.map((file) => './' + file)])])};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('project-v-') && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));
        });
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    if (event.request.mode === 'navigate') {
      const cached = await cache.match('./');
      return (cached && !cached.redirected) ? cached : fetch(event.request);
    }
    return (await cache.match(event.request, { ignoreVary: true })) || fetch(event.request);
  }));
});
`,
        })
      },
    },
  ],
})
