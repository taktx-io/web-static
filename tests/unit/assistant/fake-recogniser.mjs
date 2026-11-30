// A stand-in for the recogniser, for tests only: a minimal WebSocket server (RFC 6455, text and
// binary frames, no extensions) that speaks recogniser wire v1 (babbl_pilot/recogniser/wire.py)
// with a fixed answer. It checks the Bearer key and closes with 4403 like the real service.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function frame(opcode, payload) {
  const len = payload.length;
  const head = len < 126 ? Buffer.from([0x80 | opcode, len])
    : len < 65536 ? Buffer.from([0x80 | opcode, 126, len >> 8, len & 255])
      : (() => { const b = Buffer.alloc(10); b[0] = 0x80 | opcode; b[1] = 127; b.writeBigUInt64BE(BigInt(len), 2); return b; })();
  return Buffer.concat([head, payload]);
}

/**
 * @param {{key?: string, languages?: string[], text?: string, behaviour?: 'ok'|'error'|'silent'}} o
 * @returns {Promise<{url: string, received: {begin: object|null, bytes: number, blocks: number, maxBlock: number, auth: string|null}, close: () => Promise<void>}>}
 */
export async function startFakeRecogniser({ key = 'test-key', languages = ['nl'], text = 'Wat doet TaktX Flow?', behaviour = 'ok' } = {}) {
  const received = { begin: null, bytes: 0, blocks: 0, maxBlock: 0, auth: null };
  const sockets = new Set();
  const server = createServer();
  server.on('upgrade', (req, socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    received.auth = req.headers.authorization ?? null;
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const sendText = (o) => socket.write(frame(1, Buffer.from(JSON.stringify(o))));
    const close = (code) => { const b = Buffer.alloc(2); b.writeUInt16BE(code); socket.end(frame(8, b)); };
    if (req.headers.authorization !== `Bearer ${key}`) return close(4403);
    sendText({ type: 'ready', version: 1, languages, models: ['fake'], speech: '' });
    let buf = Buffer.alloc(0); let turn = 0;
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (buf.length < 2) return;
        const opcode = buf[0] & 15; let len = buf[1] & 127; let off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        const masked = buf[1] & 128; const mask = masked ? buf.subarray(off, off + 4) : null; if (masked) off += 4;
        if (buf.length < off + len) return;
        const data = Buffer.from(buf.subarray(off, off + len)); buf = buf.subarray(off + len);
        if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
        if (opcode === 8) { socket.end(frame(8, data.subarray(0, 2))); return; }
        if (opcode === 2) { received.bytes += data.length; received.blocks++; received.maxBlock = Math.max(received.maxBlock, data.length); sendText({ type: 'partial', turn, text: '…' }); continue; }
        if (opcode !== 1) continue;
        const m = JSON.parse(data.toString('utf8'));
        if (m.type === 'begin') {
          turn++; received.begin = m;
          if (!languages.includes(m.language)) sendText({ type: 'error', turn, code: 'language_unavailable' });
        } else if (m.type === 'end') {
          if (behaviour === 'error') sendText({ type: 'error', turn, code: 'engine_failed' });
          else if (behaviour === 'ok') sendText({ type: 'final', turn, text });
          // 'silent': never answers (timeout)
        }
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `ws://127.0.0.1:${server.address().port}/v1/recognise`,
    received,
    close: () => new Promise((r) => { for (const s of sockets) s.destroy(); server.close(() => r()); }),
  };
}
