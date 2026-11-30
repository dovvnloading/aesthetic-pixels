import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const notices = [
  'node_modules/three/LICENSE',
  'public/fonts/DM-Sans-OFL.txt',
  'public/fonts/Instrument-Serif-OFL.txt',
].map(path => readFileSync(new URL(path, import.meta.url), 'utf8')).join('\n\n');

// Fonts, paintings and licenses travel with the portable HTML release.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile(), {
    name: 'aftertide-license-notices',
    transformIndexHtml: () => [{
      tag: 'script', attrs: { type: 'text/plain', id: 'third-party-notices' },
      children: notices, injectTo: 'body',
    }],
  }],
  build: { chunkSizeWarningLimit: 5000 },
});
