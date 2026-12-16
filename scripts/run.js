#!/usr/bin/env node
/* WorkBuddy Scratch launcher
 * Calls the LOCAL TurboWarp Desktop / Scratch 3 desktop app, injects the
 * WorkBuddy virtual-mouse engine, and builds a Scratch project step by step.
 * The virtual mouse lives inside the app window only; the user's real mouse
 * is never moved. The window can be minimized; building continues.
 *
 * Usage:
 *   node scripts/run.js --demo catwalk|square|catch
 *   node scripts/run.js --steps examples/my-project.json
 *   node scripts/run.js --demo catch --save my-game.sb3
 * Options:
 *   --app <path>     path to TurboWarp/Scratch executable (auto-detected otherwise)
 *   --port <n>       CDP port (default 9222)
 *   --web            fallback: drive https://turbowarp.org/editor in a local Chromium/Chrome/Edge
 *   --speed <x>      build speed multiplier (default 1)
 *   --keep-open      leave the app running after building (default: leave open; use --close to quit)
 *   --close          quit the app after building (only if this script launched it)
 */
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const args = process.argv.slice(2);
function arg(name, def) {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def;
}
function flag(name) { return args.includes('--' + name); }

const PORT = parseInt(arg('port', '9222'), 10);
const DEMO = arg('demo', null);
const STEPS_FILE = arg('steps', null);
const SAVE = arg('save', null);
const SPEED = parseFloat(arg('speed', '1'));
const WEB = flag('web');
const CLOSE = flag('close');
const ENGINE = fs.readFileSync(path.join(__dirname, 'workbuddy.js'), 'utf8');

function log(...a) { console.log('[workbuddy]', ...a); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

function getJSON(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

function findApp() {
  if (arg('app', null)) return arg('app', null);
  if (process.env.WORKBUDDY_SCRATCH_APP) return process.env.WORKBUDDY_SCRATCH_APP;
  const candidates = [];
  if (process.platform === 'win32') {
    const lad = process.env.LOCALAPPDATA || '';
    candidates.push(
      path.join(lad, 'Programs', 'TurboWarp', 'TurboWarp.exe'),
      'C:\\Program Files\\TurboWarp\\TurboWarp.exe',
      path.join(lad, 'Programs', 'Scratch 3', 'Scratch 3.exe'),
      'C:\\Program Files\\Scratch 3\\Scratch 3.exe'
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/TurboWarp.app/Contents/MacOS/TurboWarp',
      '/Applications/Scratch 3.app/Contents/MacOS/Scratch 3'
    );
  } else {
    candidates.push(
      '/opt/TurboWarp/turbowarp-desktop',
      '/usr/bin/turbowarp-desktop',
      '/usr/bin/scratch-desktop',
      '/opt/Scratch 3/scratch-desktop'
    );
  }
  for (const c of candidates) { try { if (fs.existsSync(c)) return c; } catch (e) {} }
  return null;
}

function findBrowser() {
  const candidates = [];
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    );
  } else {
    candidates.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge');
  }
  for (const c of candidates) { try { if (fs.existsSync(c)) return c; } catch (e) {} }
  return null;
}

async function cdpPage() {
  try {
    const targets = await getJSON(`http://127.0.0.1:${PORT}/json/list`);
    return targets.find(t => t.type === 'page') || null;
  } catch (e) { return null; }
}

async function main() {
  if (!DEMO && !STEPS_FILE) {
    console.error('Usage: node scripts/run.js --demo catwalk|square|catch   OR   --steps <file.json>');
    process.exit(2);
  }
  let steps = null;
  if (STEPS_FILE) steps = JSON.parse(fs.readFileSync(STEPS_FILE, 'utf8'));

  let child = null;
  let page = await cdpPage();
  if (page) {
    log('found an already-running app on CDP port', PORT, '-', page.title || page.url);
  } else {
    let exe, exeArgs;
    if (WEB) {
      exe = findBrowser();
      if (!exe) { console.error('No local Chrome/Edge/Chromium found for --web fallback.'); process.exit(1); }
      exeArgs = [`--remote-debugging-port=${PORT}`, '--no-first-run', 'https://turbowarp.org/editor'];
      log('launching local browser for web editor:', exe);
    } else {
      exe = findApp();
      if (!exe) {
        console.error([
          'Local TurboWarp Desktop / Scratch 3 app not found.',
          'Install TurboWarp Desktop (free): https://desktop.turbowarp.org/',
          'Or point to it:  node scripts/run.js --app "<path to TurboWarp executable>" ...',
          'Or use the web fallback:  node scripts/run.js --web ...'
        ].join('\n'));
        process.exit(1);
      }
      exeArgs = [`--remote-debugging-port=${PORT}`];
      if (process.platform === 'linux' && process.getuid && process.getuid() === 0) exeArgs.push('--no-sandbox', '--disable-dev-shm-usage');
      log('launching local app:', exe);
    }
    child = spawn(exe, exeArgs, { detached: true, stdio: 'ignore' });
    child.unref();
    for (let i = 0; i < 60 && !page; i++) { await sleep(1000); page = await cdpPage(); }
    if (!page) { console.error('App did not expose CDP on port', PORT, '- is another instance running without the debug port? Close it and retry.'); process.exit(1); }
  }
  log('connected page:', page.title || page.url);

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    if (msg.method === 'Runtime.consoleAPICalled') {
      const text = (msg.params.args || []).map(a => a.value !== undefined ? String(a.value) : '').join(' ');
      if (text) console.log('[page]', text);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      console.log('[page exception]', JSON.stringify(msg.params.exceptionDetails).slice(0, 400));
    }
  };
  const send = (method, params = {}) => new Promise(resolve => { const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params })); });
  async function evaluate(expression, awaitPromise = false) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error('page exception: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 600));
    return r.result && r.result.result ? r.result.result.value : undefined;
  }
  await send('Runtime.enable');
  await send('Page.enable').catch(() => {});

  const already = await evaluate('!!(window.WorkBuddy && window.WorkBuddy.ready)');
  if (!already) {
    await evaluate(ENGINE);
    log('engine injected, waiting for editor…');
  }
  let ready = false;
  for (let i = 0; i < 120; i++) {
    ready = await evaluate('!!(window.WorkBuddy && window.WorkBuddy.ready)');
    if (ready) break;
    await sleep(500);
  }
  if (!ready) { console.error('Editor did not become ready (window.vm/Blockly not found). TurboWarp Desktop is the recommended host.'); process.exit(1); }
  log('editor ready');

  if (SPEED !== 1) await evaluate(`(() => { const s = document.querySelector('#wb-speed'); if (s) { s.value = ${JSON.stringify(String(SPEED))}; s.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
  await evaluate('window.WorkBuddy.reset()', true);
  await sleep(1200);

  if (steps) await evaluate(`window.WorkBuddy.build(${JSON.stringify(steps)})`);
  else await evaluate(`window.WorkBuddy.runDemo(${JSON.stringify(DEMO)})`);
  log('building… (watch the app window; you may minimize it, building continues)');

  let last = '', done = false;
  for (let i = 0; i < 600; i++) {
    await sleep(1500);
    const cap = await evaluate('document.querySelector("#wb-caption") && document.querySelector("#wb-caption").textContent');
    if (cap && cap !== last) { log('›', cap); last = cap; }
    if (cap && cap.includes('全部搭建完成')) { done = true; break; }
    if (cap && cap.includes('出错')) break;
  }
  await sleep(2500);
  const report = await evaluate(`(() => {
    const vm = window.WorkBuddy.vm;
    const targets = vm.runtime.targets.map(t => ({
      name: t.getName(), isStage: t.isStage,
      blocks: Object.values(t.blocks._blocks || {}).filter(b => !b.shadow).map(b => b.opcode)
    }));
    const logText = document.querySelector('#wb-log') ? document.querySelector('#wb-log').textContent : '';
    return { targets, logText: logText.slice(-3000), caption: document.querySelector('#wb-caption').textContent };
  })()`);
  console.log(JSON.stringify({ done, report }, null, 2));

  if (SAVE && done) {
    const b64 = await evaluate(`(async () => {
      const blob = await window.WorkBuddy.vm.saveProjectSb3();
      const buf = await blob.arrayBuffer();
      let bin = '';
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
      return btoa(bin);
    })()`, true);
    fs.writeFileSync(SAVE, Buffer.from(b64, 'base64'));
    log('saved', SAVE);
  }
  ws.close();
  if (CLOSE && child) { try { process.kill(-child.pid); } catch (e) { try { child.kill(); } catch (e2) {} } }
  process.exit(done ? 0 : 1);
}
main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
