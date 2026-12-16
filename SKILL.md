---
name: workbuddy-scratch
description: 用虚拟鼠标调用本地 Scratch3/TurboWarp 软件自动搭建小项目：在隔离窗口打开本地 TurboWarp Desktop（或 Scratch 3 桌面版），一只黑色虚拟鼠标可见地拖拽积木、拼接、填参数、点绿旗运行；不控制用户真实鼠标，窗口可最小化、后台继续搭建。当用户要求做 Scratch 小项目/小游戏/动画、演示积木编程、或提到 WorkBuddy 虚拟鼠标时使用。
---

# WorkBuddy · Scratch 虚拟鼠标自动搭建

## 一句话说明
这个技能让 AI 调用用户电脑上本地安装的 TurboWarp Desktop（或 Scratch 3 桌面版），在软件自己的窗口里用一只黑色虚拟鼠标拖拽积木，把用户想要的小项目一步步搭出来并运行。虚拟鼠标只在 Scratch 窗口内部活动，**不会移动用户的真实鼠标**；窗口可以最小化，搭建在后台继续，用户可以同时干别的。

## 前置条件（动手前先确认）
1. **Node.js 18+**（运行启动脚本；`node -v` 检查）。
2. **本地 Scratch 软件**，二选一：
   - 首选 **TurboWarp Desktop**（免费，https://desktop.turbowarp.org/ 下载对应系统版本）
   - 或官方 **Scratch 3 桌面版**（https://scratch.mit.edu/download）
   - 都没有时可用 `--web` 兜底：用本机 Chrome/Edge/Chromium 打开 TurboWarp 网页版编辑器，虚拟鼠标照常工作。
3. 首次运行前关闭已打开的 TurboWarp/Scratch（脚本需要以调试端口启动它；若软件已带调试端口运行，脚本会自动复用）。

## 快速开始
```bash
# 跑内置演示（猫咪散步 / 画正方形 / 接球小游戏）
node scripts/run.js --demo catwalk
node scripts/run.js --demo square
node scripts/run.js --demo catch --save my-game.sb3

# 按自己的搭建脚本做项目
node scripts/run.js --steps examples/catch.json

# 软件不在默认位置时
node scripts/run.js --demo catch --app "C:\\Program Files\\TurboWarp\\TurboWarp.exe"

# 没有桌面版软件时（网页版兜底）
node scripts/run.js --web --demo catwalk
```
脚本会：找到并启动本地软件 → 注入虚拟鼠标引擎 → 重置为新项目 → 按步骤搭建（窗口里全程可见）→ 点绿旗运行 → 输出 JSON 报告（每个角色的积木清单）。`--save` 会把成品存为 .sb3 文件。

## 搭建脚本格式（步骤数组 JSON）
每一步是一个对象，按顺序执行：
- `{"type":"say","text":"解说文字"}` — 面板字幕解说
- `{"type":"wait","ms":500}` — 等待
- `{"block":"积木opcode","as":"编号","label":"中文名","after":"上一块编号","inputs":{},"fields":{},"cond":{}}` — 拖一块积木并拼到 `after` 之后
  - `inside:"编号"` — 拼进某个 C 型积木（重复执行/如果）的肚子里
  - `inputs`：输入口填值。数字/字符串直接填；`{"random":[-200,200]}` 放入「在…和…间取随机数」；`{"block":"sensing_yposition"}` 放入报表积木；菜单值写字符串，如 `"right arrow"`、`"$cat"`（运行时解析为第一个角色名）
  - `fields`：字段，如变量积木的 `{"VARIABLE":"分数"}`（先用 variable 步骤建变量）
  - `cond`：条件口，如 `{"opcode":"sensing_keypressed","inputs":{"KEY_OPTION":"right arrow"}}`；比较条件用 `{"opcode":"operator_lt","inputs":{"OPERAND1":{"block":"sensing_yposition"},"OPERAND2":-170}}`
- `{"type":"variable","name":"分数"}` — 建立全局变量
- `{"type":"addSprite","sprite":"ball"}` — 添加角色（内置小球；也可传完整 sprite JSON 对象）
- `{"type":"sprite","name":"小球"}` — 切换到该角色继续搭（`"$cat"` = 第一个角色）
- `{"type":"extension","id":"pen"}` — 加载内置扩展（pen 画笔、music 音乐等）
- `{"type":"run"}` — 虚拟鼠标点绿旗运行
- `{"type":"stop"}` — 停止运行

常用 opcode 速查：
- 事件：event_whenflagclicked（当绿旗被点击）、event_whenkeypressed
- 运动：motion_movesteps、motion_turnright、motion_changexby、motion_changeyby、motion_gotoxy、motion_glidesecstoxy
- 外观：looks_say、looks_sayforsecs、looks_switchcostumeto、looks_changesizeby
- 控制：control_repeat、control_forever、control_if、control_if_else、control_wait、control_stop
- 侦测：sensing_keypressed、sensing_touchingobject、sensing_yposition、sensing_xposition
- 运算：operator_random、operator_lt、operator_gt、operator_equals、operator_add/subtract/multiply/divide
- 变量：data_setvariableto、data_changevariableby
- 画笔（先加载 pen 扩展）：pen_clear、pen_penDown、pen_penUp、pen_setPenSizeTo

完整示例见 `examples/`：catwalk.json（猫咪散步）、square.json（画正方形）、catch.json（接球小游戏）。

## AI 的标准工作流
1. **理解需求**：用户想要什么项目（角色、玩法、胜负条件）。不清楚就先问一句，不要瞎搭。
2. **写搭建脚本**：把项目拆成步骤 JSON。先想清：几个角色、几个变量、每条积木链的结构（帽子积木开头、C 型积木嵌套、条件判定）。
3. **运行**：`node scripts/run.js --steps <你的脚本.json> --save <成品.sb3>`。
4. **验收**（没实测不算完成）：
   - 脚本输出 `done: true`，且报告里每个角色的积木清单与预期一致；
   - 运行后角色真的动了/游戏真的能玩（按键类游戏要实际验证判定逻辑，如接球得分）；
   - 有条件时截一张图确认画面正常。
5. **交付**：告诉用户项目已在窗口里跑起来、玩法是什么、.sb3 文件在哪；用户可以自己改积木、点面板「重来」重搭、点「最小化」让它在后台跑。
6. **迭代**：用户要改玩法就改步骤 JSON 重跑（脚本会自动重置项目）。

## 虚拟鼠标与隔离说明（给用户的话术要点）
- 虚拟鼠标是窗口内的一只黑色箭头，只在 Scratch 窗口里移动和拖拽，**不动用户的真鼠标、不碰其他软件和文件**。
- 搭建过程全程可见：点分类、拖积木、拼接、填数字、点绿旗，面板有中文解说和进度。
- 面板可最小化成小胶囊；窗口最小化后搭建继续（个别系统下动画变慢但不会停）。
- 用户随时可暂停/停止/接手自己拖积木。

## 故障排查
- **找不到软件**：装 TurboWarp Desktop，或用 `--app` 指明路径，或 `--web` 兜底。
- **CDP 端口连不上**：软件可能已以普通方式打开（无调试端口）。关掉软件再跑脚本；或换 `--port 9223`。
- **编辑器没就绪**：等软件完全打开再跑；TurboWarp Desktop 兼容性最好，官方 Scratch 桌面版个别版本可能缺少 Blockly 全局对象，此时改用 TurboWarp 或 `--web`。
- **积木栏找不到某块积木**：检查 opcode 拼写；扩展积木先 `{"type":"extension","id":"pen"}` 加载扩展。
- **角色切换后积木引用失效**：同一角色的积木链要在切换角色前搭完（引擎按当前编辑角色建块）。
- **素材加载慢/失败**：角色素材来自 Scratch 素材库，需要联网；离线时优先用默认小猫角色。

## 安全边界
- 只操作 Scratch/TurboWarp 窗口内的编辑器；不读取、不修改用户其他文件（`--save` 指定的 .sb3 除外）。
- 不联网发送用户数据；素材请求只发往 Scratch 官方素材 CDN。
- 脚本以调试端口启动本地软件是标准自动化方式；用完可正常关闭软件。
