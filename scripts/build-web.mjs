// Monta o site estático em dist/ (Cloudflare Pages: comando "node scripts/build-web.mjs", saída "dist").
// Copia web/ e o núcleo src/core/ (o mesmo código do motor usado nos testes e, depois, no Worker).
import { cpSync, rmSync, mkdirSync } from 'node:fs';
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
cpSync('web', 'dist', { recursive: true });
cpSync('src/core', 'dist/core', { recursive: true });
console.log('dist/ pronto');
