// 화면 파일 보내기. 바뀌지 않은 파일은 304 로 답해 다시 받지 않게 하고, 글자 파일은 압축해 보낸다.
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const TEXT = /^(text\/|application\/(json|manifest\+json))/;

export function createStatic() {
  const packed = new Map();   // 경로 → { tag, data }
  return async function send(req, res, url, type) {
    const info = await stat(url);
    const tag = '"' + info.size.toString(36) + '-' + Math.round(info.mtimeMs).toString(36) + '"';
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: tag };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, headers).end(); return; }
    const gzip = TEXT.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    if (TEXT.test(type)) headers.Vary = 'Accept-Encoding';
    if (!gzip) { res.writeHead(200, headers).end(await readFile(url)); return; }
    let hit = packed.get(url.href);
    if (hit?.tag !== tag) packed.set(url.href, hit = { tag, data: gzipSync(await readFile(url)) });
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' }).end(hit.data);
  };
}
