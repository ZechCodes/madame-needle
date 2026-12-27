import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as everyday from '../site/data/index.js';
import { seasonAt } from '../site/js/season.js';

const plain = (value) => JSON.parse(JSON.stringify(value));

test('out of season she has her everyday lines and scores, and nothing else', () => {
  for (const [now, search] of [[new Date(2026, 6, 1), ''], [new Date(2026, 6, 1), '?season=nonsense'], [new Date(2026, 11, 31), '?season=none']]) {
    const season = seasonAt(now, search);
    const { data, plainData } = season.talk(now);
    assert.equal(season.id, 'none');
    assert.deepEqual(plain(data), plain(everyday));
    assert.deepEqual(plain(plainData), plain(everyday));
    assert.ok(season.matcher.href.endsWith('/site/data/matcher.json'));
  }
});
