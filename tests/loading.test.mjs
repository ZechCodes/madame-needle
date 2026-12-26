import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { afterEach, test } from 'node:test';
import { Spirits } from '../site/js/spirits.js';
import { loadWeights } from '../site/js/weights.js';

const content = new Uint8Array(1000).map((_, index) => index % 251);
const file = { url: 'https://example.test/w', bytes: 1000, sha256: createHash('sha256').update(content).digest('hex') };
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete globalThis.caches;
});

function fakeCaches({ kept, full = false } = {}) {
  const store = new Map(kept ? [[file.url, kept]] : []);
  const names = new Set(['madame-needle-old', 'someone-elses']);
  globalThis.caches = {
    open: async (name) => {
      names.add(name);
      return {
        match: async (url) => (store.has(url) ? new Response(store.get(url)) : undefined),
        put: async (url, response) => {
          if (full) throw new Error('QuotaExceededError');
          store.set(url, new Uint8Array(await response.arrayBuffer()));
        },
        delete: async (url) => store.delete(url),
      };
    },
    keys: async () => [...names],
    delete: async (name) => names.delete(name),
  };
  return { store, names };
}

test('downloads with real progress, keeps a copy and clears older ones', async () => {
  const { store, names } = fakeCaches();
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(content.slice(0, 400));
      controller.enqueue(content.slice(400));
      controller.close();
    },
  }));
  const progress = [];
  assert.deepEqual(await loadWeights((loaded) => progress.push(loaded), { file }), content);
  assert.deepEqual(progress, [0, 400, 1000]);
  assert.deepEqual(store.get(file.url), content);
  assert.ok(!names.has('madame-needle-old') && names.has('someone-elses'));
});

test('uses the kept copy without the network, and replaces a damaged one', async () => {
  fakeCaches({ kept: content });
  globalThis.fetch = () => assert.fail('should not download');
  assert.deepEqual(await loadWeights(() => {}, { file }), content);
  const { store } = fakeCaches({ kept: new Uint8Array(1000) });
  globalThis.fetch = async () => new Response(content);
  assert.deepEqual(await loadWeights(() => {}, { file }), content);
  assert.deepEqual(store.get(file.url), content);
});

test('a full disk does not stop the show', async (t) => {
  t.mock.method(console, 'warn', () => {});
  fakeCaches({ full: true });
  globalThis.fetch = async () => new Response(content);
  assert.deepEqual(await loadWeights(() => {}, { file }), content);
});

for (const [name, code, respond] of [
  ['no network', 'download', async () => { throw new TypeError('Failed to fetch'); }],
  ['a server error', 'download', async () => new Response('', { status: 503 })],
  ['a cut connection', 'download', async () => new Response(content.slice(0, 10))],
  ['the wrong bytes', 'damaged', async () => new Response(new Uint8Array(1000))],
  ['too many bytes', 'damaged', async () => new Response(new Uint8Array(2000))],
  ['a stalled download', 'download', (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))],
]) {
  test(`reports ${name} as "${code}"`, async () => {
    globalThis.fetch = respond;
    await assert.rejects(loadWeights(() => {}, { file, stallMs: 20 }), { code });
  });
}

/** A worker that answers each job from a script: a value, or an Error to report. */
function scriptedWorkers(...scripts) {
  const workers = [];
  const create = () => {
    const replies = scripts[workers.length];
    const worker = {
      terminated: false,
      terminate() { this.terminated = true; },
      postMessage({ id, job }) {
        const reply = replies[job];
        queueMicrotask(() => this.onmessage({ data: reply instanceof Error ? { id, error: { code: reply.code ?? 'engine', message: reply.message } } : { id, value: reply } }));
      },
    };
    workers.push(worker);
    return worker;
  };
  return { create, workers };
}

test('a failed engine is replaced on the next question', async () => {
  const { create, workers } = scriptedWorkers({ load: null, embed: new Error('trap') }, { load: null, embed: [1] });
  const spirits = new Spirits(create);
  await assert.rejects(spirits.embed('a'), { code: 'engine' });
  assert.ok(workers[0].terminated);
  assert.deepEqual(await spirits.embed('b'), [1]);
  assert.equal(workers.length, 2);
});

test('a failed load can be tried again', async () => {
  const offline = Object.assign(new Error('offline'), { code: 'download' });
  const { create } = scriptedWorkers({ load: offline }, { load: null, whisper: 'boo' });
  const spirits = new Spirits(create);
  await assert.rejects(spirits.load(), { code: 'download' });
  assert.equal(await spirits.whisper('a'), 'boo');
});
