// Creates .env from .env.example (if missing) and sets values passed in
// SET_<KEY> environment variables, e.g. SET_ADMIN_PASSWORD=secret SET_PORT=3000.
// Used by setup.sh and setup.ps1 so both write the file the same way (UTF-8,
// no BOM, special characters in the password kept as they are).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, '.env');
if (!fs.existsSync(file)) fs.copyFileSync(path.join(root, '.env.example'), file);

let text = fs.readFileSync(file, 'utf8');
for (const key of ['ADMIN_PASSWORD', 'PORT']) {
  const value = process.env[`SET_${key}`];
  if (!value) continue;
  if (/["\r\n]/.test(value)) {
    console.error(`${key}: " and line breaks are not allowed`);
    process.exit(1);
  }
  const line = `${key}="${value}"`;
  const re = new RegExp(`^#?\\s*${key}=.*$`, 'm');
  // a function replacer: "$" in a password must not be read as a regex group
  text = re.test(text) ? text.replace(re, () => line) : `${text.trimEnd()}\n${line}\n`;
}
fs.writeFileSync(file, text);
