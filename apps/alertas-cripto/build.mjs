import { copyFile, mkdir, readdir } from 'node:fs/promises';

const out = 'dist';
const ocr = out + '/vendor/ocr';
await mkdir(ocr + '/core', { recursive: true });
await mkdir(ocr + '/lang', { recursive: true });
for (const name of await readdir('.')) {
  if (name !== 'build.mjs' && /\.(html|webmanifest|png|m?js)$/.test(name)) {
    await copyFile(name, out + '/' + name);
  }
}
for (const name of ['pdf.mjs', 'pdf.worker.mjs']) {
  await copyFile('node_modules/pdfjs-dist/build/' + name, out + '/vendor/' + name);
}
for (const name of ['tesseract.min.js', 'worker.min.js']) {
  await copyFile('node_modules/tesseract.js/dist/' + name, ocr + '/' + name);
}
for (const name of await readdir('node_modules/tesseract.js-core')) {
  if (/^tesseract-core.*\.wasm(?:\.js)?$/.test(name)) {
    await copyFile('node_modules/tesseract.js-core/' + name, ocr + '/core/' + name);
  }
}
await copyFile('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', ocr + '/lang/eng.traineddata.gz');
