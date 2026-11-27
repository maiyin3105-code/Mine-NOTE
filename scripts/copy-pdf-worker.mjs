import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public", { recursive: true });
copyFileSync("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "public/pdf.worker.min.mjs");
console.log("Copied pdf.js worker to public/");

// Self-host OCR files (worker, engine, Vietnamese + English language data) so OCR
// works without any third-party CDN.
import { readdirSync } from "node:fs";
mkdirSync("public/tesseract/lang", { recursive: true });
copyFileSync("node_modules/tesseract.js/dist/worker.min.js", "public/tesseract/worker.min.js");
for (const f of readdirSync("node_modules/tesseract.js-core")) {
  if (f.endsWith("lstm.wasm.js")) copyFileSync(`node_modules/tesseract.js-core/${f}`, `public/tesseract/${f}`);
}
for (const l of ["vie", "eng"]) {
  copyFileSync(`node_modules/@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`, `public/tesseract/lang/${l}.traineddata.gz`);
}
console.log("Copied OCR files to public/tesseract/");
