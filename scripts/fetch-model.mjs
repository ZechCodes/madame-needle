// Downloads the pinned weights for the Node scripts. The browser fetches its own copy.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadWeights } from '../site/js/weights.js';
import { MODEL_PATH } from './node-engine.mjs';

const bytes = await loadWeights(() => {});
mkdirSync(dirname(MODEL_PATH), { recursive: true });
writeFileSync(`${MODEL_PATH}.part`, bytes);
renameSync(`${MODEL_PATH}.part`, MODEL_PATH);
console.log(`Saved ${bytes.length} bytes, checksum verified.`);
