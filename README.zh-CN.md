<p align="center">
  <img src="./logo/codex-color.svg" width="52" alt="" />
</p>

<h1 align="center">Codex Web UI</h1>

<p align="center">
  <strong>用浏览器整理和续接 Codex 长对话</strong><br />
  分支追问、收起执行过程，随时回到上次做到的地方。
</p>

<p align="center">
  <a href="#折叠记录">折叠</a> &nbsp;·&nbsp; <a href="#树状问答">树状</a> &nbsp;·&nbsp; <a href="#网页桌宠">桌宠</a><br />
  <a href="#快速开始">快速开始</a> &nbsp;·&nbsp;
  <a href="#本地演示">本地演示</a> &nbsp;·&nbsp;
  <a href="./DEVELOPMENT.md">开发说明</a> &nbsp;·&nbsp;
  <a href="./README.md">English</a>
</p>

## 折叠记录

把提问、执行过程和最终回复收进一条记录。点击标题可展开查看。

**收起后**

![一轮问答收起后只占一行](./docs/readme/folded-record.jpg)

**展开后（节选）**

![展开同一条记录，显示提问、命令与文件变更计数及最终回复](./docs/readme/fold-expanded.jpg)

## 树状问答

先记录并列问题，再逐个发送，也可以在某条回答下继续追问。图中「按发布版本筛选」是「汇总指标」的子问题，「空状态」与「汇总指标」并列。

![两条同级问题，以及第一条回答下缩进显示的追问](./docs/readme/question-tree.jpg)

显示模式共用同一个 Codex 会话。分组、展开状态和未发送的草稿会按会话保存在浏览器中。

## 网页桌宠

把桌宠拖到工作区的空白处，它会随当前任务更新状态。隐藏后点击 **显示桌宠** 即可恢复。

| 显示时 | 隐藏后 |
| :---: | :---: |
| ![拖动到新位置的桌宠及状态和操作按钮](./docs/readme/web-companion.jpg) | ![隐藏后出现的显示桌宠按钮](./docs/readme/companion-restore.jpg) |

<sub>截图均来自使用虚构数据的本地演示。</sub>

## 快速开始

### Windows 桌面快捷方式

电脑已安装 Node.js 并登录 Codex CLI 后，在项目目录执行一次以下命令。

```powershell
npm.cmd ci
powershell.exe -NoProfile -File .\scripts\windows\Install-Shortcut.ps1
```

双击桌面的 **Codex Web UI**。小控制窗口会准备当前版本，服务就绪后自动打开浏览器。首次启动会构建应用，之后在源代码或配置更新时才重新构建。服务会记住使用的端口，初始端口为 3045，遇到占用时自动选择空闲端口。

使用期间保留控制窗口。点击 **打开界面** 可重新打开网页，点击 **停止并关闭** 或窗口右上角的关闭按钮，可结束本次服务及其子进程。重复双击快捷方式会回到已有窗口。遇到启动问题时，点击 **查看日志** 查看本次记录。


需要 **Node.js 18.18+** 和已登录的 [Codex CLI](https://github.com/openai/codex)。如需安装 CLI，可执行以下命令。

```bash
npm install -g @openai/codex
codex login
```

在当前版本的项目目录中安装依赖并启动。

```bash
npm ci
npm run dev
```

打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)，选择工作目录后发送消息。如果 Windows PowerShell 拦截 `npm.ps1`，可以用 `npm.cmd` 执行相同命令。

<details>
<summary>生产模式和端口切换</summary>

```bash
npm run build
npm start
```

默认端口为 3000。若端口被占用，可运行 `npm run dev -- --port 3001` 或 `npm start -- --port 3001`，再打开对应的本地地址。

</details>

## 整理对话

1. 在输入区上方选择 **普通**、**树状** 或 **折叠**，为接下来的问答设置显示方式。
2. 在 **树状** 模式下按 Enter 记录问题，再编辑草稿并逐个发送。用 **添加并列问题** 或 **追问此问题** 选择新问题显示的位置。
3. 在 **折叠** 模式下，点击记录标题可展开，点击 **继续此记录** 可追加新一轮问答。
4. 要整理已有问答，点击 **整理消息** 并选定起止轮次，编辑器会自动选中整个区间。可填写标题，再选择树状或折叠显示。**恢复普通显示** 可解除分组并保留消息。

### 跟进执行

- **实时过程**会显示回答、命令、文件变更、工具调用和计划。可展开过程摘要查看步骤，或打开文件变更查看和复制 diff。
- **历史会话**可浏览、回放和续接，支持压缩的 `.jsonl.zst` 归档。用消息导航可跳到指定轮次。
- **会话配置**包括模型、推理强度、协作模式、沙箱、审批策略和工作目录。输入 `/` 查找命令，输入 `@` 查找技能。**Plan** 模式中的结构化提问可直接在时间线上回答。
- **阅读体验**支持 Markdown、代码高亮、LaTeX 和图片预览，可切换浅色、深色或跟随系统，也可切换简体中文和英语。窄屏上可通过左上角按钮打开侧栏，并在输入区下方展开**配置**。
- **记忆引用**显示在回复下方的「参考来源」中，默认收起。复制按钮只复制回复正文。

### 桌宠设置

桌宠在任务运行时活动，完成后短暂庆祝。聚焦后可用方向键移动。浏览器会保存位置与显示状态，动效遵循系统的减少动态效果设置。

也可以导入本地 PNG 或 WebP 精灵图供本次访问使用。支持 **1536 × 1872（v1）** 和 **1536 × 2288（v2）**，大小不超过 **20 MiB**。[精灵图格式与操作说明](./docs/pet-research.md)

## 本地演示

启动应用后打开 [http://127.0.0.1:3000/showcase](http://127.0.0.1:3000/showcase)。这里用同一套界面呈现虚构项目、会话历史和浏览器内模拟回复，可以直接试用三种显示方式和桌宠。

## 配置与帮助

Web 服务绑定 `127.0.0.1`，供本地单用户使用。浏览器连接本机 Next.js 服务，由它启动 `codex app-server` 执行实时任务，并读取 Codex 的 rollout 文件来回放历史。

| `.env.local` 变量 | 何时设置 |
| :--- | :--- |
| `CODEX_BIN` | 自动查找失败时，指定真实 Codex 可执行文件的绝对路径。 |
| `CODEX_JS` | 使用 Node 启动器时，指定 `@openai/codex/bin/codex.js` 的绝对路径。 |
| `CODEX_HOME` | 使用其他 Codex 数据目录时设置，默认为 `~/.codex`。 |

如果界面找不到 Codex，请在启动应用的同一个 shell 中运行 `codex --version` 确认，或设置 `CODEX_BIN`。二进制解析、会话数据流、API 边界和开发命令见[开发说明](./DEVELOPMENT.md)。

---

**v0.1.1** · [MIT 协议](./LICENSE) · [第三方声明](./THIRD_PARTY_NOTICES.md)

本项目由社区独立维护。OpenAI 与 Codex 的名称和标识归 OpenAI 所有。
