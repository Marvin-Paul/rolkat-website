// Regenerates public/ (the files Vercel serves statically) from the theme,
// so the theme stays the only copy anyone edits.
const { cpSync, mkdirSync, readdirSync, rmSync } = require("node:fs");
const path = require("node:path");

const projectRoot = path.join(__dirname, "..");
const theme = path.join(projectRoot, "wp-content", "themes", "rolkat");
const output = path.join(projectRoot, "public");

rmSync(output, { recursive: true, force: true });
mkdirSync(path.join(output, "documents"), { recursive: true });

for (const entry of ["assets", "admin", "style.css"]) {
  cpSync(path.join(theme, entry), path.join(output, entry), { recursive: true });
}
for (const file of readdirSync(projectRoot).filter((name) => name.toLowerCase().endsWith(".pdf"))) {
  cpSync(path.join(projectRoot, file), path.join(output, "documents", file));
}
console.log("Built public/ from the ROLKAT theme.");
