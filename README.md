<p align="center">
  <img src="./logo/codex-color.svg" width="52" alt="" />
</p>

<h1 align="center">Codex Web UI</h1>

<p align="center">
  <strong>A local workspace for long Codex conversations</strong><br />
  Follow up in branches, fold finished work, and pick up where you left off.
</p>

<p align="center">
  <a href="#conversation-graph">Conversation graph</a> &nbsp;·&nbsp; <a href="#folded-records">Folded records</a> &nbsp;·&nbsp; <a href="#web-companion">Web companion</a><br />
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#local-demo">Local demo</a> &nbsp;·&nbsp;
  <a href="./DEVELOPMENT.md">Development</a> &nbsp;·&nbsp;
  <a href="./ROADMAP.md">Roadmap (中文)</a> &nbsp;·&nbsp;
  <a href="./README.zh-CN.md">简体中文</a>
</p>

## Conversation graph

Follow a conversation from the first question through its branches. Here, **Dashboard UX** and **Release metrics** each get a topic fork. The two copper dashed lines bring their findings into **What should ship in v1?**.

![Two moss-green topic branches lead to separate questions, which connect through copper dashed arrows to the selected v1 question and its reply](./docs/readme/conversation-graph.webp)

1. From an answer, choose **New topic** to start a branch with its own Codex chat.
2. To connect branches, select the destination question, click **Merge here**, select the source questions, and click **Save links**.
3. Click any question node to read its question, merge sources, and Codex reply on the right.

<details>
<summary>See the selected node up close</summary>

![The node's question, two linked source questions, and the full Codex reply](./docs/readme/node-reader.webp)

</details>

## Folded records

Keep a prompt, its execution, and the final reply in one record. Click the title to expand it.

**Collapsed**

![The release dashboard turn collapsed to one row](./docs/readme/folded-record.webp)

**Expanded**

![The same record expanded with its question, execution summary, and final reply](./docs/readme/fold-expanded.webp)

## Web companion

Drag the companion to a free spot in the workspace. Its status follows the current task. Click **Show companion** to bring it back after hiding it.

| Visible | Hidden |
| :---: | :---: |
| ![Companion after dragging, with its status and controls](./docs/readme/web-companion.webp) | ![Show companion button after hiding the companion](./docs/readme/companion-restore.webp) |

<sub>Screenshots show the current interface with fictional data.</sub>

## Quick start

### Windows desktop shortcut

With Node.js and an authenticated Codex CLI available, run these commands once in the project directory.

```powershell
npm.cmd ci
powershell.exe -NoProfile -File .\scripts\windows\Install-Shortcut.ps1
```

Double-click **Codex Web UI** on the desktop. A small control window prepares the current version and opens the browser when ready. The first launch builds the app, and later launches reuse that build until the source or configuration changes. The server remembers its port, using 3045 initially and selecting an available port if needed.

Use **打开界面** to reopen the page and **停止并关闭**, or the control window's close button, to stop the service and its child processes. Keep the control window open while using the app. Opening the shortcut again brings the existing window forward. **查看日志** opens this launch's log for troubleshooting.


Use **Node.js 18.18+** and an authenticated [Codex CLI](https://github.com/openai/codex). If you need to set up the CLI, run these commands.

```bash
npm install -g @openai/codex
codex login
```

In a checkout of this version, install the locked dependencies and start the app.

```bash
npm ci
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000), choose a working directory, and send a prompt. On Windows PowerShell, use `npm.cmd` if the shell blocks `npm.ps1`.

<details>
<summary>Production and alternate ports</summary>

```bash
npm run build
npm start
```

The default port is 3000. If it is occupied, use `npm run dev -- --port 3001` or `npm start -- --port 3001` and open the matching local URL.

</details>

## Organize a conversation

1. Pick **Normal**, **Tree**, or **Folded** above the composer to set the display mode for upcoming turns.
2. In **Tree**, press Enter to record a question, then edit and send drafts individually. Use **Add sibling questions** or **Follow up here** to set where the next question appears.
3. In **Folded**, click a record’s title to open it or choose **Continue this record** to append a turn.
4. To reorganize existing turns, click **Organize messages** and select the first and last turn. The editor includes the complete range. Give the group an optional title and choose tree or folded display. **Restore normal display** ungroups the turns and preserves the messages.

Use the chevron beside a branch question to expand or collapse it. Drag across the question text to select and copy it.

Choose **Original chat** for chronological order or **Show groups** to read folded records and discussion branches. **Open in chat** jumps from the selected graph node to its message in the timeline. The browser saves merge links with the root chat.

### Fork a topic

Choose **New topic** beneath a finished answer and name the topic. Codex creates a separate chat with the history through that answer. Create several topics from the same answer, or fork another topic from a reply inside a topic. Open a topic beneath its source answer or use **Topic tree** to move between the main chat and its branches.

The display-only **Tree** mode still organizes messages within one chat. Topic forks require a Codex CLI that supports `thread/fork` with `lastTurnId`.

### Follow the work

- **Live activity** streams answers, commands, file changes, tool calls, and plans. Expand a process summary to inspect the steps or open a file change to view and copy its diff.
- **History** shows each Codex session once with its Codex title. Opening a reverted session replays the history Codex retained, including any compressed `.jsonl.zst` segments. Use the message rail to jump to a turn.
- **Controls** include model, reasoning effort, collaboration mode, sandbox, approval policy, and working directory. Type `/` for commands or `@` for skills. In **Plan** mode, answer structured questions in the timeline.
- **Reading** supports Markdown, syntax highlighting, LaTeX, and image previews. The interface offers light, dark, and system themes plus English and Simplified Chinese. On narrow screens, open the sidebar from the top-left button and expand **Settings** below the composer.
- **Shared sessions** can be viewed while another Codex client has them open. On Windows the Web UI detects the active writer and pauses sending until the session is available. A blocked question stays in the composer or draft list.
- **Archived sessions** stay readable. Unarchive the session in Codex to send messages again. The composer keeps drafts and displays the reason if a send fails.
- **Memory sources** appear in a collapsed **Sources** section beneath Codex replies that cite them. The copy button copies the reply body.

### Companion settings

The companion animates while a turn runs and briefly celebrates completion. Use the arrow keys when it is focused. The browser remembers its position and visibility and respects reduced motion.

Import a local PNG or WebP sprite sheet for the current page visit. The accepted sizes are **1536 × 1872 (v1)** and **1536 × 2288 (v2)**, up to **20 MiB**. [Sprite format and controls](./docs/pet-research.md)

## Local demo

Once the app is running, open [http://127.0.0.1:3000/showcase](http://127.0.0.1:3000/showcase). The demo uses the same interface with fictional projects, session history, and simulated replies supplied in the browser. You can try the three views and the companion using the demo data alone.

## Configuration and help

The web server binds to `127.0.0.1` for local, single-user use. The browser talks to the local Next.js server, which runs `codex app-server` for live turns and reads Codex rollout files for replay.

| Variable in `.env.local` | When to set it |
| :--- | :--- |
| `CODEX_BIN` | Point to the absolute path of the real Codex executable if detection fails. |
| `CODEX_JS` | Point to the absolute path of `@openai/codex/bin/codex.js` to use the Node launcher. |
| `CODEX_HOME` | Use a different Codex data directory. The default is `~/.codex`. |

If the app cannot find Codex, run `codex --version` in the same shell used to start it, or set `CODEX_BIN`. For binary resolution, session data flow, API boundaries, and contributor commands, see the [development guide](./DEVELOPMENT.md).

---

**v0.1.1** · [MIT License](./LICENSE) · [Third-party notices](./THIRD_PARTY_NOTICES.md)

Independent community project. OpenAI and Codex names and marks belong to OpenAI.
