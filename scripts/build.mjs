// Writes the finished page to dist/madame-needle, ready to be copied into any static host.
// `npm run build [-- --base /some/path/]`
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const DEFAULT_BASE = '/experiments/madame-needle/';
const SITE = fileURLToPath(new URL('../site', import.meta.url));
export const OUTPUT = fileURLToPath(new URL('../dist/madame-needle', import.meta.url));

/** Without a <base>, relative URLs break when the page is opened without its trailing slash. */
export function addBase(html, base) {
  if (!/^\/([\w.~-]+\/)*$/.test(base)) throw new Error(`--base must be a path that starts and ends with a slash, not "${base}"`);
  const marker = '<meta charset="utf-8">';
  if (!html.includes(marker)) throw new Error('index.html has no charset tag to put the base after');
  return html.replace(marker, `${marker}\n  <base href="${base}">`);
}

export function build(base = DEFAULT_BASE) {
  const html = addBase(readFileSync(`${SITE}/index.html`, 'utf8'), base);
  rmSync(OUTPUT, { recursive: true, force: true });
  cpSync(SITE, OUTPUT, { recursive: true });
  writeFileSync(`${OUTPUT}/index.html`, html);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { base: { type: 'string', default: DEFAULT_BASE } } });
  build(values.base);
  console.log(`Built ${OUTPUT}, to be served at ${values.base}`);
}
