import { createReadStream, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const cesiumAssetsPath = fileURLToPath(new URL('./node_modules/cesium/Build/Cesium', import.meta.url));
const cesiumAssetDirectories = ['Assets', 'ThirdParty', 'Widgets', 'Workers'];
const cesiumAssetTypes: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.ktx2': 'application/octet-stream',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.xml': 'application/xml',
};

function cesiumAssetsPlugin(): Plugin {
  return {
    name: 'cesium-runtime-assets',
    configureServer(server) {
      server.middlewares.use('/cesiumStatic', (request, response, next) => {
        if (request.method !== 'GET' || !request.url) {
          next();
          return;
        }

        let relativePath: string;
        try {
          relativePath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
        } catch (error) {
          next(error);
          return;
        }

        const assetPath = resolve(cesiumAssetsPath, `.${relativePath}`);
        if (!assetPath.startsWith(`${cesiumAssetsPath}${sep}`)) {
          next();
          return;
        }

        const stream = createReadStream(assetPath);
        stream.on('error', (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT' || error.code === 'EISDIR') {
            next();
            return;
          }
          next(error);
        });
        response.setHeader(
          'Content-Type',
          cesiumAssetTypes[extname(assetPath).toLowerCase()] || 'application/octet-stream'
        );
        response.setHeader('Cache-Control', 'public, max-age=3600');
        stream.pipe(response);
      });
    },
    generateBundle() {
      const emitDirectory = (directory: string, relativePath: string) => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
          const sourcePath = resolve(directory, entry.name);
          const assetPath = relativePath ? `${relativePath}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            emitDirectory(sourcePath, assetPath);
          } else if (statSync(sourcePath).isFile()) {
            this.emitFile({
              type: 'asset',
              fileName: `cesiumStatic/${assetPath}`,
              source: readFileSync(sourcePath),
            });
          }
        }
      };

      for (const directory of cesiumAssetDirectories) {
        emitDirectory(resolve(cesiumAssetsPath, directory), directory);
      }
    },
  };
}

export default defineConfig({
  plugins: [cesiumAssetsPlugin(), react(), tailwindcss()],
  envDir: '..',
  define: {
    CESIUM_BASE_URL: JSON.stringify('/cesiumStatic/'),
  },
  server: {
    port: 5173,
    headers: {
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
  },
});
