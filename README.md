# WorkBuddy · Scratch 虚拟鼠标自动搭建

让 AI 调用你电脑上的 **TurboWarp Desktop / Scratch 3**，用一只黑色虚拟鼠标在窗口里拖拽积木，帮你把 Scratch 小项目一步步搭出来并运行。

- 虚拟鼠标只在 Scratch 窗口里活动，**不动你的真鼠标**
- 全过程可见：点分类、拖积木、拼接、填数字、点绿旗，带中文解说
- 窗口可以最小化，搭建在后台继续，你可以同时干别的
- 搭完自动运行，成品可保存为 `.sb3` 文件

![虚拟鼠标拖拽积木](assets/demo-drag.png)

![搭建完成运行中](assets/demo-done.png)

## 安装

先装技能（给你的 AI 助手用）：

```bash
npx skills add baibianCN/workbuddy-scratch
```

或者直接克隆仓库手动用：

```bash
git clone https://github.com/baibianCN/workbuddy-scratch.git
cd workbuddy-scratch
```

## 前置条件

1. **Node.js 18+**：https://nodejs.org/
2. **TurboWarp Desktop**（免费，推荐）：https://desktop.turbowarp.org/
   - 也可以用官方 Scratch 3 桌面版：https://scratch.mit.edu/download
   - 都没装？可以用网页版兜底（见下）

## 快速开始

```bash
# 演示一：猫咪散步
node scripts/run.js --demo catwalk

# 演示二：画个正方形（画笔）
node scripts/run.js --demo square

# 演示三：接球小游戏，并保存成品
node scripts/run.js --demo catch --save my-game.sb3
```

运行后 TurboWarp 会自动打开，虚拟鼠标开始干活。窗口最小化也没关系，搭完它会自己点绿旗运行。

没有桌面版软件时，用网页版兜底：

```bash
node scripts/run.js --web --demo catwalk
```

## 做自己的项目

把项目写成一份步骤 JSON（格式见 SKILL.md），然后：

```bash
node scripts/run.js --steps examples/catch.json
```

`examples/` 里有三个完整示例：`catwalk.json`、`square.json`、`catch.json`。照着改就能做出自己的游戏。也可以直接让你的 AI 助手用这个技能帮你写步骤、跑搭建、验收成品。

## 它是怎么工作的

1. 启动脚本找到并打开本地 TurboWarp/Scratch 软件（带调试端口）
2. 注入虚拟鼠标引擎：黑色箭头光标 + 搭建面板（暂停/停止/重来/最小化/下载 .sb3）
3. 引擎按步骤操作编辑器：切换积木分类 → 从积木栏拖出积木 → 拼接 → 填参数 → 点绿旗
4. 输出搭建报告（每个角色的积木清单），可保存 `.sb3`

## 常见问题

- **提示找不到软件**：装 TurboWarp Desktop，或用 `--app "路径"` 指明，或 `--web` 兜底。
- **软件已经打开了**：先关掉它再跑脚本（脚本需要以调试端口启动）。
- **最小化后变慢**：个别系统会降低后台窗口动画帧率，搭建会继续，不会停。
- **想自己改积木**：随时可以，虚拟鼠标只是帮你搭，编辑器还是你的。

## 许可

MIT。TurboWarp 与 Scratch 为其各自权利方的商标；本技能与 TurboWarp、Scratch 官方无关。
