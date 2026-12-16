// Serves the OCR engine and Thai/English models from this origin (no CDN).
import { cpSync, mkdirSync, rmSync } from 'node:fs';
rmSync('public/ocr', { recursive: true, force: true });
mkdirSync('public/ocr/core', { recursive: true });
mkdirSync('public/ocr/lang', { recursive: true });
cpSync('node_modules/tesseract.js/dist/worker.min.js', 'public/ocr/worker.min.js');
for (const variant of ['', '-simd', '-relaxedsimd'])
  cpSync(`node_modules/tesseract.js-core/tesseract-core${variant}-lstm.wasm.js`, `public/ocr/core/tesseract-core${variant}-lstm.wasm.js`);
for (const language of ['eng', 'tha'])
  cpSync(`node_modules/@tesseract.js-data/${language}/4.0.0_best_int/${language}.traineddata.gz`, `public/ocr/lang/${language}.traineddata.gz`);
