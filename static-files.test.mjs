import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createStatic } from './static-files.mjs';
import { findPath } from './path.mjs';
import { isBlocked } from './snow-terrain.mjs';

const answer = () => ({ writeHead(code, headers) { this.code = code; this.headers = headers; return this; }, end(body) { this.body = body; } });

test('화면 파일: 글자 파일은 압축하고, 같은 파일을 다시 물으면 304, 고치면 새로 보낸다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gm-static-'));
  try {
    const file = join(dir, 'a.mjs'), url = pathToFileURL(file), send = createStatic();
    writeFileSync(file, 'export const a = 1;\n'.repeat(50));
    const first = answer();
    await send({ headers: { 'accept-encoding': 'gzip' } }, first, url, 'text/javascript');
    assert.equal(first.code, 200);
    assert.equal(gunzipSync(first.body).toString(), 'export const a = 1;\n'.repeat(50));
    const again = answer();
    await send({ headers: { 'if-none-match': first.headers.ETag } }, again, url, 'text/javascript');
    assert.equal(again.code, 304);
    writeFileSync(file, 'export const a = 2;\n');
    const changed = answer();
    await send({ headers: { 'if-none-match': first.headers.ETag } }, changed, url, 'text/javascript');
    assert.equal(changed.code, 200);
    assert.equal(changed.body.toString(), 'export const a = 2;\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('길 찾기 격자는 서리바람 고개에서 다시 쓴다(같은 길을 다시 찾을 때 칸 판정을 새로 묻지 않는다)', () => {
  let asked = 0;
  const blocked = (x, y) => { asked++; return isBlocked(x, y); };
  const run = () => { asked = 0; assert.ok(findPath([130, 300], [1100, 100], blocked)); return asked; };
  const first = run(), second = run();
  assert.ok(second < first, first + ' → ' + second);
});
