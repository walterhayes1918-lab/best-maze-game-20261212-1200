// main.ts — make.fun entry point for THE MAZE REMEMBERS.
//
// Copies the playable game and its screenshots into the output directory
// and writes a dossier describing the submission. The output directory
// itself is never removed; only its contents are refreshed.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || "/output");

// Safety: never write build output into the repository itself.
if (outDir === repoDir || outDir.startsWith(repoDir + sep)) {
  console.error(`Refusing to use output directory inside the repository: ${outDir}`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

// Clear the previous build's contents, but keep the directory itself.
for (const entry of readdirSync(outDir)) {
  rmSync(join(outDir, entry), { recursive: true, force: true });
}

for (const name of ["game", "screenshots"]) {
  const src = join(repoDir, name);
  if (!existsSync(src)) {
    console.error(`Missing required directory: ${src}`);
    process.exit(1);
  }
  cpSync(src, join(outDir, name), { recursive: true });
}

const dossier = await buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});

// buildDossier returns the dossier (JSON text or object) rather than
// writing it; persist it as dossier.json, preserving text verbatim.
const dossierPath = join(outDir, "dossier.json");
if (!existsSync(dossierPath) && dossier !== undefined) {
  const text =
    typeof dossier === "string" ? dossier
    : ArrayBuffer.isView(dossier) ? new TextDecoder().decode(dossier as ArrayBufferView)
    : JSON.stringify(dossier, null, 2);
  writeFileSync(dossierPath, text.endsWith("\n") ? text : text + "\n");
}

if (!existsSync(dossierPath)) {
  console.error("buildDossier produced no dossier.json — failing the build.");
  process.exit(1);
}
const gameFiles = readdirSync(join(outDir, "game")).length;
const shotFiles = readdirSync(join(outDir, "screenshots")).length;
console.log(`THE MAZE REMEMBERS built into ${outDir}`);
console.log(`game files: ${gameFiles}, screenshots: ${shotFiles}, dossier: ${dossierPath}`);
