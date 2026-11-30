// Limits probe (temporary): asks the platform what it allows, from inside our own app.
const http = require('http'), os = require('os'), fs = require('fs'), crypto = require('crypto'), dns = require('dns').promises, https = require('https')
const { Worker } = require('worker_threads')
const { spawnSync } = require('child_process')
const ID = crypto.randomBytes(4).toString('hex'), BOOT = Date.now(), mem = new Map()
const J = (res, o, code = 200) => { const b = JSON.stringify(o); res.writeHead(code, { 'content-type': 'application/json', 'x-replica': ID, 'cache-control': 'no-store', 'access-control-allow-origin': '*' }); res.end(b) }
const tryWrite = (dir, mb = 1) => { const p = dir + '/probe-' + ID; try { fs.writeFileSync(p, Buffer.alloc(mb * 1048576)); const s = fs.statSync(p).size; fs.unlinkSync(p); return 'ok ' + s } catch (e) { return e.code || e.message } }
const body = (req, cap = 20 * 1048576) => new Promise((ok, no) => { let n = 0; req.on('data', (c) => { n += c.length; if (n > cap) { no(new Error('cap')); req.destroy() } }); req.on('end', () => ok(n)); req.on('error', no) })
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'), q = u.searchParams
  try {
    if (u.pathname === '/') return J(res, { ok: true, id: ID })
    if (u.pathname === '/whoami') return J(res, { id: ID, upSec: Math.round((Date.now() - BOOT) / 1000), cpus: os.cpus().length, totalMemMB: Math.round(os.totalmem() / 1048576), rssMB: Math.round(process.memoryUsage().rss / 1048576), heapLimitMB: Math.round(require('v8').getHeapStatistics().heap_size_limit / 1048576), node: process.version, uid: process.getuid && process.getuid(), hostLen: os.hostname().length, nets: Object.keys(os.networkInterfaces()), env: Object.keys(process.env).sort(), headers: Object.keys(req.headers).sort(), proto: req.httpVersion })
    if (u.pathname === '/kv' && req.method === 'POST') { const n = await body(req); mem.set(q.get('k'), { at: Date.now(), n }); return J(res, { id: ID, stored: true, size: mem.size }) }
    if (u.pathname === '/kv') return J(res, { id: ID, found: mem.has(q.get('k')), size: mem.size })
    if (u.pathname === '/write') return J(res, { id: ID, cwd: tryWrite('.'), tmp: tryWrite('/tmp'), tmp60: tryWrite('/tmp', 60), tmp80: tryWrite('/tmp', 80), home: tryWrite(os.homedir()), varTmp: tryWrite('/var/tmp') })
    if (u.pathname === '/wait') { const s = Number(q.get('s') || 1); return setTimeout(() => J(res, { id: ID, waited: s }), s * 1000) }
    if (u.pathname === '/sse') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); let i = 0; const t = setInterval(() => { res.write(`data: ${++i} ${Date.now()}\n\n`); if (i >= 5) { clearInterval(t); res.end() } }, 1000); return }
    if (u.pathname === '/big') { const mb = Number(q.get('mb') || 1); res.writeHead(200, { 'content-type': 'application/octet-stream' }); return res.end(Buffer.alloc(mb * 1048576, 'a')) }
    if (u.pathname === '/post') { const n = await body(req, 40 * 1048576); return J(res, { id: ID, got: n }) }
    if (u.pathname === '/egress') { const out = {}; for (const h of ['example.com', 'api.github.com']) { out[h] = await dns.lookup(h).then((r) => 'dns ok', (e) => e.code); out[h + ' https'] = await new Promise((r) => { const x = https.get('https://' + h + '/', { timeout: 4000 }, (y) => { r('status ' + y.statusCode); y.resume() }); x.on('error', (e) => r(e.code)); x.on('timeout', () => { x.destroy(); r('timeout') }) }) } return J(res, { id: ID, out }) }
    if (u.pathname === '/proc') { const w = await new Promise((r) => { try { const t = new Worker('require("worker_threads").parentPort.postMessage(1)', { eval: true }); t.on('message', () => r('ok')); t.on('error', (e) => r(e.message)) } catch (e) { r(e.message) } }); let sp; try { const p = spawnSync(process.execPath, ['-e', 'console.log(1)']); sp = p.status === 0 ? 'ok' : String(p.error || p.stderr) } catch (e) { sp = e.message } return J(res, { id: ID, worker: w, spawn: sp }) }
    J(res, { error: 'unknown' }, 404)
  } catch (e) { try { J(res, { error: String(e.message || e) }, 500) } catch {} }
})
server.on('upgrade', (req, sock) => { const a = crypto.createHash('sha1').update((req.headers['sec-websocket-key'] || '') + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64'); sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + a + '\r\n\r\n'); sock.end() })
server.listen(process.env.PORT || 3000, '0.0.0.0')
