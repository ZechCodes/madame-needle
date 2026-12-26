// Runs the real model in Node, for training the matcher and for checking it.
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Engine } from '../site/js/engine.js';

export const MODEL_PATH = fileURLToPath(new URL('../.cache/needle3.cact', import.meta.url));
const VENDOR = fileURLToPath(new URL('../site/vendor/cactus/', import.meta.url));

export async function createNodeEngine() {
  if (!existsSync(MODEL_PATH)) throw new Error('The model is not here yet. Run `npm run model` first.');
  // The vendored file is CommonJS, and this package is ESM, so it is evaluated by hand.
  const module = { exports: {} };
  new Function('module', 'exports', 'require', '__filename', '__dirname', readFileSync(`${VENDOR}cactus.js`, 'utf8'))(
    module, module.exports, createRequire(import.meta.url), `${VENDOR}cactus.js`, VENDOR);
  const cactus = await module.exports({ wasmBinary: readFileSync(`${VENDOR}cactus.wasm`) });
  return new Engine(cactus, readFileSync(MODEL_PATH));
}

/** Embeds many messages, spread over a few threads. Results keep the input order. */
export async function embedAll(texts) {
  const threads = Math.min(8, Math.max(1, availableParallelism() >> 1), texts.length);
  const parts = await Promise.all(Array.from({ length: threads }, (_, offset) => new Promise((resolve, reject) => {
    const share = texts.filter((_, index) => index % threads === offset);
    const worker = new Worker(new URL(import.meta.url), { workerData: { embed: share } });
    worker.once('message', resolve);
    worker.once('error', reject);
  })));
  return texts.map((_, index) => parts[index % threads][Math.floor(index / threads)]);
}

if (!isMainThread && workerData?.embed) {
  const engine = await createNodeEngine();
  parentPort.postMessage(workerData.embed.map((text) => engine.embed(text)));
}
