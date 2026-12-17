// Builds the Chrome/Edge extension into dist/extension (load it with "Load unpacked").
import { execSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "dist", "extension");

rmSync(out, { recursive: true, force: true });
execSync(`npx vite build --outDir "${out}" --emptyOutDir`, { cwd: path.join(root, "web"), stdio: "inherit" });
cpSync(path.join(root, "extension"), out, { recursive: true });
console.log(`\nExtension ready: ${out}`);
