import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultRootDir = path.join(__dirname, "..", "..");
let defaultEnvLoaded = false;

function resolveEnvFiles(rootDir, filenames) {
  return filenames
    .map((name) => (path.isAbsolute(name) ? name : path.join(rootDir, name)))
    .filter((filename) => fs.existsSync(filename));
}

export function loadProjectEnv({
  rootDir = defaultRootDir,
  filenames = [process.env.ENV_FILE || ".env"],
  force = false
} = {}) {
  if (rootDir === defaultRootDir && defaultEnvLoaded && !force) {
    return [];
  }

  const files = resolveEnvFiles(rootDir, filenames);

  for (const file of files) {
    process.loadEnvFile(file);
  }

  if (rootDir === defaultRootDir && !force) {
    defaultEnvLoaded = true;
  }

  return files;
}

loadProjectEnv();
