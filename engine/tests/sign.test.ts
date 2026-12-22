import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const { sha256, hmac, hex, code } = await import(pathToFileURL(resolve('../app/src/main/assets/remote/sign.js')).href);

test('the phone page signs exactly like Node and Android do', () => {
  for (const size of [...Array(140).keys(), 1000, 65_537, 1_000_003]) {
    const bytes = randomBytes(size);
    assert.equal(hex(sha256(bytes)), createHash('sha256').update(bytes).digest('hex'), `${size} bytes`);
  }
  for (const key of ['k', 'x'.repeat(64), 'long '.repeat(30)]) assert.equal(hmac(key, 'Größe|✓'), createHmac('sha256', key).update('Größe|✓').digest('hex'));
  assert.match(code('secret', 'id'), /^\d{4}$/);
});
