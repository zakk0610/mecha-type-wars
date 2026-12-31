import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';

const isSingle = process.env.SINGLE_FILE === 'true';

export default defineConfig({
  base: './',
  plugins: isSingle ? [viteSingleFile()] : [],
  build: {
    target: 'es2020',
    assetsInlineLimit: isSingle ? 100000 : 4096,
    ...(isSingle
      ? {}
      : {
          rollupOptions: {
            input: {
              main: fileURLToPath(new URL('index.html', import.meta.url)),
              pvz: fileURLToPath(new URL('pvz.html', import.meta.url)),
            },
          },
        }),
  },
});
