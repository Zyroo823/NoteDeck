import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {brotliCompressSync, gzipSync} from 'node:zlib';
import {readFileSync, writeFileSync} from 'node:fs';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), {
      name: 'compress-production-assets',
      apply: 'build',
      // Compress the written files after Vite has rewritten preload references.
      writeBundle: {
        order: 'post',
        handler(options, bundle) {
          if (!options.dir) return;
          for (const name of Object.keys(bundle)) {
            if (!/\.(js|css)$/.test(name)) continue;
            const file = path.join(options.dir, name);
            const source = readFileSync(file);
            if (source.length < 1024) continue;
            writeFileSync(`${file}.br`, brotliCompressSync(source));
            writeFileSync(`${file}.gz`, gzipSync(source));
          }
        },
      },
    }],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      fs: {
        // Keep Vite's default private-file patterns and block the local data store.
        deny: [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**", "**/.data/**"],
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
