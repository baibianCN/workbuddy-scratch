/* WorkBuddy for Scratch/TurboWarp
 * 隔离窗口里的虚拟鼠标：不控制真实鼠标，在 TurboWarp 编辑器上方用一只黑色虚拟鼠标
 * 可见地拖拽积木搭建项目。面板可最小化，搭建在后台继续。
 * 对外 API: window.WorkBuddy = { runDemo(name), build(steps), stop(), reset(), minimize(), download() }
 */
(function () {
'use strict';

/* ---------------- 基础工具 ---------------- */
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function uid() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#%()*+,-./:;=?@[]^_`{|}~';
  let s = '';
  for (let i = 0; i < 20; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

/* ---------------- 状态 ---------------- */
let vm = null, B = null; // B = Blockly
let ready = false;
let initialJSON = null;
let speed = 1;
let paused = false;
let running = false;
let stopFlag = false;
let cursor = { x: innerWidth / 2, y: innerHeight / 2 };
let registry = {};   // as -> Blockly block
let variables = {};  // name -> id
let stepIndex = 0, stepTotal = 0;

const CATEGORY_OF = op => {
  if (op.startsWith('motion_')) return '运动';
  if (op.startsWith('looks_')) return '外观';
  if (op.startsWith('sound_')) return '声音';
  if (op.startsWith('event_')) return '事件';
  if (op.startsWith('control_')) return '控制';
  if (op.startsWith('sensing_')) return '侦测';
  if (op.startsWith('operator_')) return '运算';
  if (op.startsWith('data_')) return '变量';
  if (op.startsWith('pen_')) return '画笔';
  if (op.startsWith('procedures_')) return '自制积木';
  return '运动';
};

// 菜单输入口对应的菜单影子积木（手动拖拽时自带，程序创建时需补上）
const MENU_SHADOWS = {
  KEY_OPTION: 'sensing_keyoptions',
  TOUCHINGOBJECTMENU: 'sensing_touchingobjectmenu',
  DISTANCETOMENU: 'sensing_distancetomenu',
  CURRENTMENU: 'sensing_currentmenu',
  OBJECT: 'sensing_of_object_menu',
  PROPERTY: 'sensing_of_property_menu',
  COSTUME: 'looks_costume',
  BACKDROP: 'looks_backdrops',
  SOUND_MENU: 'sound_sounds_menu',
  BROADCAST_OPTION: 'event_broadcast_menu',
  CLONE_OPTION: 'control_create_clone_of_menu',
  OPERAND: null
};

/* ---------------- 面板 UI ---------------- */
const css = `
#wb-panel{position:fixed;top:56px;left:12px;width:322px;max-width:calc(100vw - 24px);z-index:9990;background:rgba(18,20,28,.92);color:#eef1f8;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:14px 14px 12px;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.45);backdrop-filter:blur(8px)}
#wb-panel h1{font-size:16px;margin:0 0 2px;font-weight:700}
#wb-panel .wb-sub{font-size:12px;color:#9fb0c9;margin-bottom:10px}
#wb-panel select{width:100%;background:#232838;color:#eef1f8;border:1px solid #39415c;border-radius:10px;padding:9px;font-size:14px;margin-bottom:8px}
#wb-panel .wb-row{display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap}
#wb-panel button{background:#2f6fed;color:#fff;border:0;border-radius:10px;padding:9px 12px;font-size:13px;cursor:pointer}
#wb-panel button.wb-ghost{background:#2a3049}
#wb-panel button:disabled{opacity:.45;cursor:default}
#wb-caption{background:#1b2030;border:1px solid #2c3450;border-radius:10px;padding:9px 11px;font-size:13.5px;line-height:1.55;min-height:42px;margin-bottom:8px}
#wb-progress{height:6px;background:#232838;border-radius:3px;overflow:hidden;margin-bottom:8px}
#wb-progress>div{height:100%;width:0;background:#35c759;transition:width .3s}
#wb-log{display:none;background:#10131d;border-radius:8px;padding:7px 9px;font-family:ui-monospace,Menlo,monospace;font-size:11px;line-height:1.5;max-height:110px;overflow:auto;color:#a9f0b2;white-space:pre-wrap;word-break:break-all}
#wb-panel label{font-size:12px;color:#9fb0c9;display:flex;align-items:center;gap:6px}
#wb-panel input[type=range]{flex:1}
#wb-custom{display:none;width:100%;height:90px;background:#10131d;color:#dbe7ff;border:1px solid #2c3450;border-radius:8px;font-size:11px;padding:7px;margin-bottom:8px}
#wb-pill{position:fixed;right:14px;bottom:14px;z-index:9990;background:rgba(18,20,28,.94);color:#eef1f8;border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:9px 14px;font-size:13px;display:none;cursor:pointer;box-shadow:0 8px 30px rgba(0,0,0,.4);font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
#wb-cursor{position:fixed;left:0;top:0;width:30px;height:30px;z-index:10000;pointer-events:none;filter:drop-shadow(0 3px 5px rgba(0,0,0,.45));transition:none}
#wb-cursor svg{display:block}
#wb-label{position:fixed;left:0;top:0;z-index:10001;pointer-events:none;background:rgba(10,12,20,.88);color:#fff;font-size:12px;padding:4px 9px;border-radius:999px;display:none;white-space:nowrap;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
#wb-ripple{position:fixed;left:0;top:0;width:14px;height:14px;margin:-7px 0 0 -7px;border:2px solid #ffd60a;border-radius:50%;z-index:9999;pointer-events:none;display:none}
`;
const styleEl = document.createElement('style');
styleEl.textContent = css;
document.head.appendChild(styleEl);

const panel = document.createElement('div');
panel.id = 'wb-panel';
panel.innerHTML = `
<h1>WorkBuddy · Scratch 自动搭建</h1>
<div class="wb-sub">隔离窗口 · 黑色虚拟鼠标干活，不动你的真鼠标 · 可最小化，后台继续搭建</div>
<select id="wb-demo">
  <option value="catwalk">演示一：猫咪散步</option>
  <option value="square">演示二：画个正方形（画笔）</option>
  <option value="catch">演示三：接球小游戏</option>
</select>
<div class="wb-row">
  <button id="wb-start">开始搭建</button>
  <button id="wb-pause" class="wb-ghost" disabled>暂停</button>
  <button id="wb-stop" class="wb-ghost" disabled>停止</button>
  <button id="wb-reset" class="wb-ghost">重来</button>
</div>
<div id="wb-caption">正在等编辑器加载…</div>
<div id="wb-progress"><div></div></div>
<div class="wb-row">
  <label style="flex:1">速度 <input id="wb-speed" type="range" min="0.5" max="3" step="0.5" value="1"></label>
</div>
<div class="wb-row">
  <button id="wb-dl" class="wb-ghost">下载 .sb3</button>
  <button id="wb-min" class="wb-ghost">最小化</button>
  <button id="wb-logbtn" class="wb-ghost">日志</button>
  <button id="wb-cusbtn" class="wb-ghost">高级脚本</button>
</div>
<textarea id="wb-custom" placeholder="粘贴搭建脚本 JSON（步骤数组），点「运行脚本」"></textarea>
<div class="wb-row" id="wb-cusrow" style="display:none"><button id="wb-cusrun">运行脚本</button></div>
<div id="wb-log"></div>`;
document.body.appendChild(panel);

const pill = document.createElement('div');
pill.id = 'wb-pill';
pill.textContent = 'WorkBuddy 待命 · 点我展开';
document.body.appendChild(pill);

const cursorEl = document.createElement('div');
cursorEl.id = 'wb-cursor';
cursorEl.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2 L20 12 L12.5 13.5 L16 21 L13 22.5 L9.5 15 L5.5 19 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
document.body.appendChild(cursorEl);

const labelEl = document.createElement('div');
labelEl.id = 'wb-label';
document.body.appendChild(labelEl);

const rippleEl = document.createElement('div');
rippleEl.id = 'wb-ripple';
document.body.appendChild(rippleEl);

function placeCursor() {
  cursorEl.style.transform = `translate(${cursor.x}px, ${cursor.y}px)`;
  labelEl.style.transform = `translate(${cursor.x + 22}px, ${cursor.y + 24}px)`;
}
placeCursor();

function log(msg) {
  const el = $('#wb-log');
  if (el) { el.textContent += msg + '\n'; el.scrollTop = el.scrollHeight; }
  console.log('[WorkBuddy]', msg);
}
function caption(text) {
  const el = $('#wb-caption');
  if (el) el.textContent = text;
  pill.textContent = (running ? 'WorkBuddy 搭建中 ' + stepIndex + '/' + stepTotal + ' · ' : 'WorkBuddy · ') + text.slice(0, 26) + ' · 点我展开';
}
function progress() {
  const bar = $('#wb-progress > div');
  if (bar) bar.style.width = (stepTotal ? Math.round(stepIndex / stepTotal * 100) : 0) + '%';
}
window.addEventListener('error', e => { log('页面错误: ' + (e.message || e.error)); });

/* ---------------- 虚拟鼠标动画 ---------------- */
async function waitWhilePaused() {
  while (paused && !stopFlag) await sleep(120);
}
function tweenTo(x, y, onFrame) {
  return new Promise(async resolve => {
    const sx = cursor.x, sy = cursor.y;
    const dx = x - sx, dy = y - sy;
    const dist = Math.hypot(dx, dy);
    const dur = clamp(dist / (950 * speed) * 1000, 220, 1700);
    const cx = sx + dx / 2 - dy * 0.12, cy = sy + dy / 2 + dx * 0.12;
    const t0 = Date.now();
    let lastX = sx, lastY = sy;
    async function frame() {
      if (stopFlag) return resolve(false);
      await waitWhilePaused();
      if (stopFlag) return resolve(false);
      const t = clamp((Date.now() - t0) / dur, 0, 1);
      const e = easeInOut(t);
      const mt = 1 - e;
      const nx = mt * mt * sx + 2 * mt * e * cx + e * e * x;
      const ny = mt * mt * sy + 2 * mt * e * cy + e * e * y;
      const ddx = nx - lastX, ddy = ny - lastY;
      lastX = nx; lastY = ny;
      cursor.x = nx; cursor.y = ny;
      placeCursor();
      if (onFrame) onFrame(ddx, ddy, e);
      if (t >= 1) return resolve(true);
      setTimeout(frame, 16);
    }
    frame();
  });
}
async function pressFx() {
  cursorEl.style.transform += ' scale(0.85)';
  rippleEl.style.display = 'block';
  rippleEl.style.transform = `translate(${cursor.x}px, ${cursor.y}px) scale(0.4)`;
  rippleEl.style.opacity = '1';
  rippleEl.style.transition = 'transform .45s ease-out, opacity .45s ease-out';
  requestAnimationFrame(() => {
    rippleEl.style.transform = `translate(${cursor.x}px, ${cursor.y}px) scale(2.6)`;
    rippleEl.style.opacity = '0';
  });
  await sleep(160 / speed);
  placeCursor();
  setTimeout(() => { rippleEl.style.display = 'none'; }, 480);
}
async function cursorClickAt(x, y, realEl) {
  await tweenTo(x, y);
  await pressFx();
  if (realEl) {
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(type => {
      realEl.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    });
  }
  await sleep(220 / speed);
}
function showLabel(text) { labelEl.textContent = text; labelEl.style.display = 'block'; placeCursor(); }
function hideLabel() { labelEl.style.display = 'none'; }

/* ---------------- 编辑器接入 ---------------- */
function getWS() { return B.getMainWorkspace(); }
async function waitReady() {
  for (let i = 0; i < 200; i++) {
    if (window.vm && window.vm.initialized && window.Blockly && window.Blockly.getMainWorkspace) {
      try {
        const ws = window.Blockly.getMainWorkspace();
        if (ws && ws.getFlyout && window.vm.editingTarget) break;
      } catch (e) { /* continue */ }
    }
    await sleep(300);
  }
  vm = window.vm; B = window.Blockly;
  if (!vm || !B) throw new Error('编辑器没有加载成功');
  // 切中文界面
  try {
    if (window.ReduxStore) window.ReduxStore.dispatch({ type: 'scratch-gui/locales/SELECT_LOCALE', locale: 'zh-cn' });
  } catch (e) { log('切中文失败: ' + e.message); }
  await sleep(900);
  try { initialJSON = vm.toJSON(); } catch (e) { log('读取初始项目失败: ' + e.message); }
  ready = true;
  caption('编辑器就绪。选一个演示，点「开始搭建」，看虚拟鼠标干活。也可以直接自己拖积木玩。');
  log('ready: vm + Blockly ok, editingTarget=' + (vm.editingTarget && vm.editingTarget.getName()));
}

function catName() {
  const t = vm.runtime.targets.find(t => !t.isStage);
  return t ? t.getName() : 'Sprite1';
}
function resolveName(name) { return name === '$cat' ? catName() : name; }

function svgRectOf(block) {
  const root = block.getSvgRoot && block.getSvgRoot();
  return root ? root.getBoundingClientRect() : null;
}
function grabPoint(rect) { return { x: rect.left + 26, y: rect.top + 13 }; }

function findCategoryEl(name) {
  const scopes = [document.querySelector('[class*="toolbox"]'), document].filter(Boolean);
  for (const scope of scopes) {
    const els = scope.querySelectorAll('div,span,li');
    for (const el of els) {
      if (el.textContent && el.textContent.trim() === name) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.width < 220 && r.height > 0 && r.height < 80) return el;
      }
    }
  }
  return null;
}
async function gotoCategory(name) {
  for (let i = 0; i < 6; i++) {
    const el = findCategoryEl(name);
    if (el) {
      const r = el.getBoundingClientRect();
      await cursorClickAt(r.left + r.width / 2, r.top + r.height / 2, el);
      await sleep(420 / speed);
      return true;
    }
    await sleep(300);
  }
  log('找不到分类: ' + name);
  return false;
}
async function flyoutBlock(opcode) {
  for (let i = 0; i < 8; i++) {
    try {
      const fw = getWS().getFlyout().getWorkspace();
      const tops = fw.getTopBlocks(false);
      const found = tops.find(b => b.type === opcode);
      if (found) return found;
    } catch (e) { /* retry */ }
    await sleep(250);
  }
  return null;
}
function workspaceDropPoint() {
  const svg = document.querySelector('.blocklySvg') || getWS().getSvgGroup().ownerSVGElement;
  const r = svg.getBoundingClientRect();
  return { x: r.left + Math.min(230, r.width * 0.32), y: r.top + 120 };
}

/* ---------------- 积木操作 ---------------- */
function createBlock(opcode) {
  const b = getWS().newBlock(opcode);
  b.initSvg();
  b.render();
  return b;
}
function alignBlockToCursor(block) {
  const r = svgRectOf(block);
  if (!r) return;
  const scale = getWS().scale || 1;
  const g = grabPoint(r);
  block.moveBy((cursor.x - g.x) / scale, (cursor.y - g.y) / scale);
}
function firstField(block) {
  for (const input of (block.inputList || [])) {
    for (const f of (input.fieldRow || [])) {
      if (f && f.name) return f;
    }
  }
  return null;
}
function setFirstField(block, value) {
  const f = firstField(block);
  if (f) block.setFieldValue(String(value), f.name);
}
async function fillInput(block, inputName, spec, labelForCaption) {
  const inp = block.getInput(inputName);
  if (!inp || !inp.connection) { log('积木没有输入口 ' + inputName); return; }
  const conn = inp.connection;
  if (spec && typeof spec === 'object' && (spec.block || spec.random)) {
    const repOpcode = spec.random ? 'operator_random' : spec.block;
    const rep = await dragReporter(repOpcode, conn, labelForCaption);
    if (spec.random) {
      await fillInput(rep, 'FROM', spec.random[0]);
      await fillInput(rep, 'TO', spec.random[1]);
    } else if (spec.inputs) {
      for (const [k, v] of Object.entries(spec.inputs)) await fillInput(rep, k, v);
    }
    return;
  }
  let target = conn.targetBlock();
  if (!target && MENU_SHADOWS[inputName]) {
    // 菜单输入口：补上真正的菜单影子积木（和手动拖拽时一样）
    const menu = createBlock(MENU_SHADOWS[inputName]);
    try { conn.connect(menu.outputConnection); menu.setShadow(true); } catch (e) { log('菜单积木连接失败: ' + e.message); }
    target = conn.targetBlock();
  }
  if (target) {
    const r = svgRectOf(target);
    if (r) await cursorClickAt(r.left + r.width / 2, r.top + r.height / 2);
    setFirstField(target, resolveName(spec));
    caption('填入「' + spec + '」');
    await sleep(240 / speed);
  } else {
    const isNum = typeof spec === 'number' || /^-?\d+(\.\d+)?$/.test(String(spec));
    const rep = await dragReporter(isNum ? 'math_number' : 'text', conn, labelForCaption);
    setFirstField(rep, spec);
    caption('填入「' + spec + '」');
    await sleep(200 / speed);
  }
}
async function dragReporter(opcode, targetConn, labelForCaption) {
  await gotoCategory(CATEGORY_OF(opcode));
  const fb = await flyoutBlock(opcode);
  if (fb) {
    const r = svgRectOf(fb);
    if (r) { const g = grabPoint(r); await tweenTo(g.x, g.y); await pressFx(); }
  }
  const rep = createBlock(opcode);
  alignBlockToCursor(rep);
  const tb = targetConn.sourceBlock_;
  const tr = svgRectOf(tb);
  const inputRect = (() => {
    const t = targetConn.targetBlock();
    return t ? svgRectOf(t) : tr;
  })();
  const drop = inputRect ? { x: inputRect.left + inputRect.width / 2, y: inputRect.top + inputRect.height / 2 } : { x: cursor.x + 120, y: cursor.y };
  showLabel(labelForCaption || opcode);
  const scale = getWS().scale || 1;
  await tweenTo(drop.x, drop.y, (ddx, ddy) => { try { rep.moveBy(ddx / scale, ddy / scale); } catch (e) {} });
  await pressFx();
  hideLabel();
  try { targetConn.connect(rep.outputConnection); } catch (e) { log('连接报表积木失败: ' + e.message); }
  await sleep(200 / speed);
  return rep;
}
async function buildCondition(condSpec) {
  const b = createBlock(condSpec.opcode);
  alignBlockToCursor(b);
  if (condSpec.inputs) {
    for (const [k, v] of Object.entries(condSpec.inputs)) await fillInput(b, k, v);
  }
  return b;
}

async function stepBlock(step) {
  const opcode = step.block;
  const label = step.label || opcode;
  caption('拖动积木：' + label);
  await gotoCategory(CATEGORY_OF(opcode));
  const fb = await flyoutBlock(opcode);
  if (fb) {
    const r = svgRectOf(fb);
    if (r) { const g = grabPoint(r); await tweenTo(g.x, g.y); await pressFx(); }
  } else {
    log('积木栏里没找到 ' + opcode + '，直接生成');
  }
  const block = createBlock(opcode);
  alignBlockToCursor(block);
  if (step.as) registry[step.as] = block;

  // 计算落点
  let drop = null, connectFn = null;
  if (step.after && registry[step.after]) {
    const t = registry[step.after];
    const r = svgRectOf(t);
    if (r) drop = { x: r.left + 26, y: r.bottom - 4 };
    connectFn = () => { if (t.nextConnection && block.previousConnection) t.nextConnection.connect(block.previousConnection); };
  } else if (step.inside && registry[step.inside]) {
    const p = registry[step.inside];
    const r = svgRectOf(p);
    if (r) drop = { x: r.left + 44, y: r.top + 36 };
    connectFn = () => {
      const inp = p.getInput('SUBSTACK');
      if (inp && inp.connection && block.previousConnection) inp.connection.connect(block.previousConnection);
    };
  }
  if (!drop) drop = workspaceDropPoint();

  showLabel(label);
  const scale = getWS().scale || 1;
  await tweenTo(drop.x, drop.y, (ddx, ddy) => { try { block.moveBy(ddx / scale, ddy / scale); } catch (e) {} });
  await pressFx();
  hideLabel();
  if (connectFn) { try { connectFn(); } catch (e) { log('拼接失败: ' + e.message); } }
  await sleep(260 / speed);

  if (step.fields) {
    for (const [fname, fval] of Object.entries(step.fields)) {
      const val = (fname === 'VARIABLE' && variables[fval]) ? variables[fval] : fval;
      try { block.setFieldValue(String(val), fname); } catch (e) { log('设置字段失败 ' + fname + ': ' + e.message); }
      caption('设置「' + fval + '」');
      await sleep(200 / speed);
    }
  }
  if (step.cond) {
    caption('放入条件：' + (step.condLabel || ''));
    const cond = await buildCondition(step.cond);
    const inp = block.getInput('CONDITION');
    if (inp && inp.connection) {
      const r = svgRectOf(block);
      if (r) await tweenTo(r.left + 90, r.top + 14, (ddx, ddy) => { try { cond.moveBy(ddx / scale, ddy / scale); } catch (e) {} });
      try { inp.connection.connect(cond.outputConnection); } catch (e) { log('条件连接失败: ' + e.message); }
    }
    await sleep(220 / speed);
  }
  if (step.inputs) {
    for (const [k, v] of Object.entries(step.inputs)) await fillInput(block, k, v, label);
  }
  await sleep(160 / speed);
}

async function stepVariable(step) {
  caption('建立变量「' + step.name + '」');
  await gotoCategory('变量');
  const id = uid();
  variables[step.name] = id;
  try {
    const stage = vm.runtime.getTargetForStage();
    if (stage && !stage.lookupVariableById(id)) stage.createVariable(id, step.name, '');
  } catch (e) { log('VM 建变量失败: ' + e.message); }
  try {
    const map = getWS().getVariableMap();
    if (map && !map.getVariableById(id)) map.createVariable(step.name, '', id);
  } catch (e) { log('工作区建变量失败: ' + e.message); }
  try { getWS().refreshToolboxSelection(); } catch (e) {}
  await sleep(350 / speed);
}

const BALL_SPRITE = {
  name: '小球',
  isStage: false,
  variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {},
  currentCostume: 0,
  costumes: [{
    name: 'ball-a', dataFormat: 'svg',
    assetId: '3c6241985b581284ec191f9d1deffde8',
    md5ext: '3c6241985b581284ec191f9d1deffde8.svg',
    rotationCenterX: 22, rotationCenterY: 22
  }],
  sounds: [],
  volume: 100, visible: true, x: 0, y: 150, size: 70, direction: 90,
  draggable: false, rotationStyle: 'all around', layerOrder: 2
};

async function stepAddSprite(step) {
  caption('添加角色：' + (step.sprite.name || '新角色'));
  // 虚拟鼠标移到角色面板的添加按钮附近（只做动作示意，不打开素材库弹窗）
  const btn = document.querySelector('[class*="add-button"]') || document.querySelector('[title*="角色"]');
  if (btn) { const r = btn.getBoundingClientRect(); await tweenTo(r.left + r.width / 2, r.top + r.height / 2); await pressFx(); }
  const spriteObj = step.sprite === 'ball' ? BALL_SPRITE : step.sprite;
  try {
    await vm.addSprite(JSON.stringify(spriteObj));
  } catch (e) { log('添加角色失败: ' + e.message); throw e; }
  await sleep(600 / speed);
  const t = vm.runtime.targets.find(t => t.getName() === spriteObj.name);
  if (t) { vm.setEditingTarget(t.id); await sleep(500 / speed); }
}

async function stepSprite(step) {
  const name = resolveName(step.name);
  caption('切换到角色「' + name + '」');
  const t = vm.runtime.targets.find(t => t.getName() === name);
  if (!t) { log('找不到角色 ' + name); return; }
  // 点角色缩略图（找包含角色名的元素）
  let clicked = false;
  const els = document.querySelectorAll('div,span');
  for (const el of els) {
    if (el.textContent && el.textContent.trim() === name) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.width < 160 && r.left > innerWidth * 0.55) {
        await cursorClickAt(r.left + r.width / 2, r.top + r.height / 2, el);
        clicked = true;
        break;
      }
    }
  }
  if (!clicked || vm.editingTarget.getName() !== name) vm.setEditingTarget(t.id);
  await sleep(550 / speed);
}

async function stepExtension(step) {
  caption('加载扩展：' + step.id);
  try {
    if (vm.extensionManager.loadExtensionIdSync) vm.extensionManager.loadExtensionIdSync(step.id);
    else await vm.extensionManager.loadExtensionURL(step.id);
  } catch (e) { log('扩展加载失败: ' + e.message); }
  await sleep(700 / speed);
  try { getWS().refreshToolboxSelection(); } catch (e) {}
}

async function stepRun() {
  caption('搭好了，点击绿旗运行！');
  const flag = document.querySelector('[class*="green-flag"]');
  const btn = flag ? (flag.closest('button') || flag) : null;
  if (btn) {
    const r = btn.getBoundingClientRect();
    await cursorClickAt(r.left + r.width / 2, r.top + r.height / 2, btn);
  } else {
    vm.greenFlag();
  }
  await sleep(400 / speed);
  caption('运行中！看舞台上的表演。想停就点面板上的停止，或舞台上方的红色按钮。');
}

/* ---------------- 演示项目 ---------------- */
const DEMOS = {
  catwalk: [
    { type: 'say', text: '演示一「猫咪散步」：先拖出绿旗积木当开头。' },
    { block: 'event_whenflagclicked', as: 'flag', label: '当绿旗被点击' },
    { block: 'looks_sayforsecs', as: 'say1', after: 'flag', label: '说 你好！2 秒', inputs: { MESSAGE: '你好！我是小奶蛙', SECS: 2 } },
    { block: 'control_repeat', as: 'rep', after: 'say1', label: '重复执行 10 次', inputs: { TIMES: 10 } },
    { block: 'motion_movesteps', as: 'mv', inside: 'rep', label: '移动 10 步', inputs: { STEPS: 10 } },
    { block: 'control_wait', as: 'w', after: 'mv', label: '等待 0.1 秒', inputs: { DURATION: 0.1 } },
    { block: 'looks_say', as: 'done', after: 'rep', label: '说 散步完成！', inputs: { MESSAGE: '散步完成！' } },
    { type: 'run' }
  ],
  square: [
    { type: 'extension', id: 'pen' },
    { type: 'say', text: '演示二「画个正方形」：给小猫装上画笔。' },
    { block: 'event_whenflagclicked', as: 'flag', label: '当绿旗被点击' },
    { block: 'pen_clear', as: 'clr', after: 'flag', label: '全部擦除' },
    { block: 'pen_setPenSizeTo', as: 'size', after: 'clr', label: '笔的粗细设为 5', inputs: { SIZE: 5 } },
    { block: 'pen_penDown', as: 'down', after: 'size', label: '落笔' },
    { block: 'control_repeat', as: 'rep', after: 'down', label: '重复执行 4 次', inputs: { TIMES: 4 } },
    { block: 'motion_movesteps', as: 'mv', inside: 'rep', label: '移动 100 步', inputs: { STEPS: 100 } },
    { block: 'motion_turnright', as: 'turn', after: 'mv', label: '右转 90 度', inputs: { DEGREES: 90 } },
    { block: 'pen_penUp', as: 'up', after: 'rep', label: '抬笔' },
    { block: 'looks_say', as: 'done', after: 'up', label: '说 正方形画好啦！', inputs: { MESSAGE: '正方形画好啦！' } },
    { type: 'run' }
  ],
  catch: [
    { type: 'say', text: '演示三「接球小游戏」：先给小猫加左右移动。' },
    { type: 'variable', name: '分数' },
    { block: 'event_whenflagclicked', as: 'cflag', label: '当绿旗被点击' },
    { block: 'data_setvariableto', as: 'setv', after: 'cflag', label: '把「分数」设为 0', fields: { VARIABLE: '分数' }, inputs: { VALUE: 0 } },
    { block: 'control_forever', as: 'cforever', after: 'setv', label: '重复执行（一直）' },
    { block: 'control_if', as: 'cifR', inside: 'cforever', label: '如果按下右方向键', condLabel: '按下右方向键？', cond: { opcode: 'sensing_keypressed', inputs: { KEY_OPTION: 'right arrow' } } },
    { block: 'motion_changexby', as: 'cxr', inside: 'cifR', label: 'x 增加 10', inputs: { DX: 10 } },
    { block: 'control_if', as: 'cifL', after: 'cifR', label: '如果按下左方向键', condLabel: '按下左方向键？', cond: { opcode: 'sensing_keypressed', inputs: { KEY_OPTION: 'left arrow' } } },
    { block: 'motion_changexby', as: 'cxl', inside: 'cifL', label: 'x 增加 -10', inputs: { DX: -10 } },
    { type: 'addSprite', sprite: 'ball' },
    { type: 'say', text: '现在给小球写下落、被接住的程序。' },
    { block: 'event_whenflagclicked', as: 'bflag', label: '当绿旗被点击' },
    { block: 'motion_gotoxy', as: 'bgo', after: 'bflag', label: '移到上方随机位置', inputs: { X: { random: [-200, 200] }, Y: 170 } },
    { block: 'control_forever', as: 'bforever', after: 'bgo', label: '重复执行（一直）' },
    { block: 'motion_changeyby', as: 'bfall', inside: 'bforever', label: 'y 减少 5（下落）', inputs: { DY: -5 } },
    { block: 'control_if', as: 'bifCatch', after: 'bfall', label: '如果碰到小猫', condLabel: '碰到小猫？', cond: { opcode: 'sensing_touchingobject', inputs: { TOUCHINGOBJECTMENU: '$cat' } } },
    { block: 'data_changevariableby', as: 'bscore', inside: 'bifCatch', label: '分数增加 1', fields: { VARIABLE: '分数' }, inputs: { VALUE: 1 } },
    { block: 'motion_gotoxy', as: 'bgo2', after: 'bscore', label: '回到上方', inputs: { X: { random: [-200, 200] }, Y: 170 } },
    { block: 'control_if', as: 'bifMiss', after: 'bifCatch', label: '如果掉到最下面', condLabel: 'y 小于 -170？', cond: { opcode: 'operator_lt', inputs: { OPERAND1: { block: 'sensing_yposition' }, OPERAND2: -170 } } },
    { block: 'motion_gotoxy', as: 'bgo3', inside: 'bifMiss', label: '回到上方', inputs: { X: { random: [-200, 200] }, Y: 170 } },
    { type: 'say', text: '搭好了！运行后用左右方向键移动小猫接球。' },
    { type: 'run' }
  ]
};

/* ---------------- 执行引擎 ---------------- */
async function execStep(step) {
  if (stopFlag) return;
  await waitWhilePaused();
  if (step.block) return stepBlock(step);
  switch (step.type) {
    case 'say': caption(step.text); await sleep(900 / speed); break;
    case 'wait': await sleep(step.ms / speed); break;
    case 'variable': await stepVariable(step); break;
    case 'addSprite': await stepAddSprite(step); break;
    case 'sprite': await stepSprite(step); break;
    case 'extension': await stepExtension(step); break;
    case 'run': await stepRun(); break;
    case 'stop': vm.stopAll(); break;
    default: log('未知步骤: ' + JSON.stringify(step).slice(0, 80));
  }
}
function setRunningUI(on) {
  running = on;
  $('#wb-start').disabled = on;
  $('#wb-pause').disabled = !on;
  $('#wb-stop').disabled = !on;
  $('#wb-pause').textContent = paused ? '继续' : '暂停';
}
async function build(steps) {
  if (!ready) { caption('编辑器还没加载好，稍等一下再试。'); return; }
  if (running) return;
  stopFlag = false; paused = false;
  registry = {}; variables = {};
  stepIndex = 0; stepTotal = steps.length;
  setRunningUI(true);
  progress();
  try {
    for (const step of steps) {
      if (stopFlag) break;
      stepIndex++;
      progress();
      await execStep(step);
    }
    if (!stopFlag) caption('全部搭建完成！可以自己改积木，也可以下载 .sb3 保存。');
  } catch (e) {
    log('搭建出错: ' + e.message);
    caption('这一步出错了：' + e.message + '（详情看日志）');
  } finally {
    hideLabel();
    setRunningUI(false);
    progress();
  }
}
async function resetProject() {
  if (!ready) return;
  stopFlag = true; paused = false;
  try { vm.stopAll(); } catch (e) {}
  await sleep(300);
  if (initialJSON) {
    try { await vm.loadProject(initialJSON); } catch (e) { log('重置失败: ' + e.message); }
  }
  registry = {}; variables = {};
  stepIndex = 0; progress();
  caption('已重来，回到空白项目。选一个演示再搭一次吧。');
  setRunningUI(false);
}
function downloadSb3() {
  if (!ready) return;
  vm.saveProjectSb3().then(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'workbuddy-project.sb3';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }).catch(e => log('下载失败: ' + e.message));
}

/* ---------------- 面板事件 ---------------- */
$('#wb-start').onclick = () => build(DEMOS[$('#wb-demo').value]);
$('#wb-pause').onclick = () => { paused = !paused; setRunningUI(running); caption(paused ? '已暂停，虚拟鼠标停在原地。' : '继续搭建。'); };
$('#wb-stop').onclick = () => { stopFlag = true; paused = false; caption('已停止搭建。积木保留在工作区，可以自己接着改。'); };
$('#wb-reset').onclick = resetProject;
$('#wb-dl').onclick = downloadSb3;
$('#wb-speed').oninput = e => { speed = parseFloat(e.target.value); };
$('#wb-min').onclick = () => { panel.style.display = 'none'; pill.style.display = 'block'; };
pill.onclick = () => { pill.style.display = 'none'; panel.style.display = 'block'; };
$('#wb-logbtn').onclick = () => { const el = $('#wb-log'); el.style.display = el.style.display === 'block' ? 'none' : 'block'; };
$('#wb-cusbtn').onclick = () => {
  const t = $('#wb-custom'), r = $('#wb-cusrow');
  const show = t.style.display !== 'block';
  t.style.display = show ? 'block' : 'none';
  r.style.display = show ? 'flex' : 'none';
};
$('#wb-cusrun').onclick = () => {
  try {
    const steps = JSON.parse($('#wb-custom').value);
    build(steps);
  } catch (e) { caption('脚本 JSON 解析失败：' + e.message); }
};

window.WorkBuddy = {
  runDemo: name => build(DEMOS[name]),
  build,
  stop: () => { stopFlag = true; },
  reset: resetProject,
  download: downloadSb3,
  minimize: () => { panel.style.display = 'none'; pill.style.display = 'block'; },
  get vm() { return vm; },
  get ready() { return ready; }
};

waitReady().then(() => {
  const q = new URLSearchParams(location.search);
  const demo = q.get('demo');
  if (demo && DEMOS[demo]) {
    $('#wb-demo').value = demo;
    if (q.get('autoplay') === '1') setTimeout(() => build(DEMOS[demo]), 600);
  }
}).catch(e => { caption('编辑器加载失败：' + e.message); log(e.stack || e.message); });
})();
