// HITS Lab Server - serves the lab app and runs student code (C, C++, Java, Python, SQLite)
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const PORT = +process.env.PORT || 3000;
const PARALLEL = +process.env.PARALLEL || Math.max(2, os.cpus().length);
const MAX_QUEUE = +process.env.MAX_QUEUE || 300;
const RUN_S = +process.env.RUN_SECONDS || 5;

const LIMIT = 'ulimit -t 12; ulimit -f 8192; ulimit -n 64; ulimit -c 0'; // cpu seconds, file size, open files
const MEM = 'ulimit -v 786432;';                                   // 768 MB (not for Java)
const LANGS = {
  c:      { file: 'main.c',   compile: ['gcc', '-O2', '-w', '-I/opt/shim', '-o', 'main', 'main.c', '-lm'], run: ['./main'], mem: true },
  cpp:    { file: 'main.cpp', compile: ['g++', '-O2', '-w', '-std=c++17', '-I/opt/shim', '-o', 'main', 'main.cpp'], run: ['./main'], mem: true },
  java:   { compile: null, run: null },
  python: { file: 'main.py',  run: ['python3', 'main.py'], mem: true },
  sql:    { file: 'main.sql', run: ['sqlite3', ':memory:', '.read main.sql'], mem: true },
};

function exec(cmd, args, cwd, input, ms, useMem) {
  return new Promise(resolve => {
    const script = `${LIMIT}; ${useMem ? MEM : ''} exec "$@"`;
    const p = spawn('sh', ['-c', script, 'sh', cmd, ...args], { cwd, detached: true, env: { PATH: process.env.PATH, HOME: cwd, LANG: 'C.UTF-8', JAVA_TOOL_OPTIONS: '' } });
    let out = '', err = '', timedOut = false, over = false;
    const CAP = 64 * 1024, t0 = Date.now();
    const kill = () => { try { process.kill(-p.pid, 'SIGKILL'); } catch (e) {} };
    const timer = setTimeout(() => { timedOut = true; kill(); }, ms);
    const take = (which, d) => { if (which === 'o') { if (out.length < CAP) out += d; else { over = true; kill(); } } else if (err.length < CAP) err += d; };
    p.stdout.on('data', d => take('o', d)); p.stderr.on('data', d => take('e', d));
    p.stdin.on('error', () => {}); p.stdin.end(input || '');
    p.on('error', e => { clearTimeout(timer); resolve({ code: -1, out, err: String(e), timedOut, over, ms: Date.now() - t0 }); });
    p.on('close', code => { clearTimeout(timer); resolve({ code, out, err, timedOut, over, ms: Date.now() - t0 }); });
  });
}

let active = 0; const waiting = [];
const acquire = () => new Promise((ok, no) => { if (active < PARALLEL) { active++; ok(); } else if (waiting.length >= MAX_QUEUE) no(new Error('busy')); else waiting.push(ok); });
const release = () => { const n = waiting.shift(); if (n) n(); else active--; };

async function runCode(language, code, stdin) {
  const L = LANGS[language], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-'));
  try {
    let file = L.file, compile = L.compile, run = L.run;
    if (language === 'java') {
      const m = code.match(/public\s+(?:final\s+)?class\s+(\w+)/) || code.match(/class\s+(\w+)[^{]*\{[\s\S]*?static\s+void\s+main/) || [null, 'Main'];
      const cls = m[1]; file = cls + '.java';
      compile = ['javac', '-encoding', 'UTF-8', file];
      run = ['java', '-Xmx256m', '-Xss16m', '-XX:+UseSerialGC', '-XX:TieredStopAtLevel=1', cls];
    }
    fs.writeFileSync(path.join(dir, file), code);
    if (compile) {
      const c = await exec(compile[0], compile.slice(1), dir, '', language === 'java' ? 25000 : 15000, L.mem);
      if (c.code !== 0) return { status: 'compile_error', compile_output: (c.err || c.out || 'Compilation failed.').slice(0, 8000), stdout: '', stderr: '', exit: c.code, time_ms: c.ms };
    }
    const r = await exec(run[0], run.slice(1), dir, stdin, (language === 'java' ? RUN_S + 4 : RUN_S) * 1000, L.mem);
    const base = { stdout: r.out, stderr: r.err.slice(0, 8000), exit: r.code, time_ms: r.ms };
    if (r.timedOut) return { ...base, status: 'timeout' };
    if (r.over) return { ...base, status: 'runtime_error', stderr: 'Output limit exceeded (too much text printed).' };
    return { ...base, status: r.code === 0 ? 'ok' : 'runtime_error' };
  } finally { fs.rm(dir, { recursive: true, force: true }, () => {}); }
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(obj)); };

http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (url === '/api/health') return send(res, 200, { ok: true, parallel: PARALLEL, running: active, queued: waiting.length });
  if (url === '/api/run' && req.method === 'POST') {
    let body = ''; req.on('data', d => { body += d; if (body.length > 250000) req.destroy(); });
    req.on('end', async () => {
      let d; try { d = JSON.parse(body); } catch (e) { return send(res, 400, { status: 'error', message: 'Bad JSON' }); }
      if (!LANGS[d.language] || typeof d.code !== 'string' || d.code.length > 100000) return send(res, 400, { status: 'error', message: 'Bad request' });
      try { await acquire(); } catch (e) { return send(res, 429, { status: 'error', message: 'Server busy' }); }
      try { send(res, 200, await runCode(d.language, d.code, String(d.stdin || '').slice(0, 20000))); }
      catch (e) { send(res, 200, { status: 'error', message: String(e.message || e) }); }
      finally { release(); }
    });
    return;
  }
  if (url === '/' || url === '/index.html') {
    try {
      const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8').replace('<head>', '<head><script>window.HITS_SELF=true</script>');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html);
    } catch (e) { res.writeHead(500); return res.end('public/index.html missing'); }
  }
  res.writeHead(404); res.end('Not found');
}).listen(PORT, () => console.log(`Lab server on :${PORT} (parallel runs: ${PARALLEL})`));
