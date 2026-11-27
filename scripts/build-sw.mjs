// Writes public/sw.js with a unique version so every deploy is detected as an update.
import { readFileSync, writeFileSync } from "node:fs";
const version = (process.env.VERCEL_GIT_COMMIT_SHA || "").slice(0, 8) || Date.now().toString(36);
const src = readFileSync("scripts/sw-template.js", "utf8").replace("__VERSION__", version);
writeFileSync("public/sw.js", src);
console.log(`Service worker version ${version}`);
