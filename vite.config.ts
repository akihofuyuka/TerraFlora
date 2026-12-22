import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, 'package.json'), 'utf8')
);

// Tauri / Capacitor 原生壳打包时禁用 Service Worker，避免 WebView 缓存旧资源
const isNativeBuild = Boolean(process.env.TAURI_ENV_PLATFORM || process.env.CAPACITOR_BUILD);

function emitVersionJsonPlugin(version: string) {
  return {
    name: 'emit-version-json',
    apply: 'build' as const,
    generateBundle(this: { emitFile: (asset: { type: 'asset'; fileName: string; source: string }) => void }) {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version, builtAt: new Date().toISOString() }, null, 2) + '\n',
      });
    },
  };
}

const pwaPlugin = VitePWA({
  registerType: 'autoUpdate',
  includeAssets: [
    'data/items.min.json',
    'data/prefixes.min.json',
    'data/armor-data.json',
    'data/xd-items.json',
    'atlas/items-0.png',
    'atlas/items-1.png',
    'atlas/items-2.png',
    'atlas/items-3.png',
    'atlas/items-4.png',
    'atlas/hairs.png',
    'atlas/player_base.png',
    'atlas/player_hairs.png',
    'atlas/player_hairs_alt.png',
    'atlas/accessories.png',
    'atlas/avatar_wide.png',
    'atlas/dye_noise.png',
    'atlas/dye_prismatic.png',
    'atlas/armor.png',
    'atlas/world_icons.png',
    'atlas/npcs.png',
    'data/dyes.json',
    'data/materials.json',
    'data/tshock-ref.min.json',
    'data/ids-ref.min.json'
  ],
  manifest: {
    name: 'TerraFlora',
    short_name: 'TerraFlora',
    description: 'TerraFlora',
    theme_color: '#2563eb',
    background_color: '#f8fafc',
    display: 'standalone',
    orientation: 'portrait',
    icons: [
      {
        src: 'pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png'
      },
      {
        src: 'pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png'
      }
    ]
  },
  workbox: {
    maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
    globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,json}'],
    globIgnores: ['data/locales/**'],
    runtimeCaching: [
      {
        urlPattern: /\/data\/locales\/.*\.json$/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'terraflora-game-locales',
          expiration: {
            maxEntries: 32,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          },
        },
      },
    ],
  }
});

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    target: 'chrome74',
    cssTarget: 'chrome74',
  },
  plugins: [vue(), emitVersionJsonPlugin(pkg.version), ...(isNativeBuild ? [] : [pwaPlugin])],
});
