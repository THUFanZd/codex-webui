/* eslint-disable @typescript-eslint/no-require-imports -- This CommonJS launcher runs directly in Node. */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const readline = require("node:readline");
const { spawn } = require("node:child_process");

const root = path.resolve(__dirname, "../..");
const runtimeDirectory = path.join(root, ".tmp", "desktop");
const buildDirectory = ".tmp/desktop/build";
const configPath = ".tmp/desktop/tsconfig.json";
const cachePath = path.join(runtimeDirectory, "build.json");
const token = crypto.randomBytes(24).toString("hex");
let application;
let server;
let building;
let stopping = false;

function report(event) {
  process.stdout.write(`CODEX_WEBUI ${JSON.stringify(event)}\n`);
}

function fingerprint() {
  const hash = crypto.createHash("sha256").update("desktop-build-v1");
  const directories = ["app", "components", "hooks", "lib", "stores", "types", "public"];
  const files = ["package.json", "package-lock.json", "next.config.ts", "tsconfig.json",
    "tailwind.config.ts", "postcss.config.mjs", "middleware.ts", ".env", ".env.local", ".env.production", ".env.production.local"];
  function visit(relative) {
    const absolute = path.join(root, relative);
    if (!fs.existsSync(absolute)) return;
    if (fs.statSync(absolute).isDirectory()) {
      for (const name of fs.readdirSync(absolute).sort()) visit(path.join(relative, name));
      return;
    }
    hash.update(relative.replaceAll("\\", "/")).update("\0");
    hash.update(fs.readFileSync(absolute)).update("\0");
  }
  for (const relative of [...files, ...directories].sort()) visit(relative);
  return hash.digest("hex");
}

async function prepareBuild() {
  const nextCLI = require.resolve("next/dist/bin/next", { paths: [root] });
  fs.mkdirSync(runtimeDirectory, { recursive: true });
  process.env.NEXT_DIST_DIR = buildDirectory;
  process.env.CODEX_WEBUI_TSCONFIG = configPath;
  const sources = ["app", "components", "hooks", "lib", "stores", "types"];
  const config = {
    extends: "../../tsconfig.json",
    compilerOptions: { baseUrl: "../..", paths: { "@/*": ["./*"] }, incremental: false },
    include: ["../../next-env.d.ts", ...sources.flatMap(directory =>
      [`../../${directory}/**/*.ts`, `../../${directory}/**/*.tsx`]), "build/types/**/*.ts"],
    exclude: ["../../node_modules"],
  };
  fs.writeFileSync(path.join(root, configPath), JSON.stringify(config, null, 2));
  const current = fingerprint();
  let cached;
  try { cached = JSON.parse(fs.readFileSync(cachePath, "utf8")); } catch { /* First launch. */ }
  if (cached?.fingerprint === current && fs.existsSync(path.join(root, buildDirectory, "BUILD_ID"))) return;

  report({ type: "phase", message: "正在准备当前版本，首次启动需要一点时间…" });
  await new Promise((resolve, reject) => {
    building = spawn(process.execPath, [nextCLI, "build"], {
      cwd: root, env: process.env, stdio: ["ignore", "inherit", "inherit"], windowsHide: true,
    });
    building.once("error", reject);
    building.once("exit", code => {
      building = null;
      if (code === 0) resolve();
      else reject(new Error(`生产构建未完成（退出码 ${code}），请查看日志。`));
    });
  });
  if (stopping) return;
  if (fingerprint() !== current) throw new Error("构建期间源文件发生变化，请重新启动。");
  fs.writeFileSync(cachePath, JSON.stringify({ fingerprint: current }));
}

async function start() {
  report({ type: "phase", message: "正在检查本地依赖…" });
  if (!fs.existsSync(path.join(root, "node_modules", "next", "package.json"))) {
    throw new Error("缺少项目依赖，请先在项目目录运行 npm.cmd ci。");
  }
  await prepareBuild();
  if (stopping) return;
  report({ type: "phase", message: "正在启动本地服务…" });
  const next = require(require.resolve("next", { paths: [root] }));
  application = next({ dev: false, dir: root, hostname: "127.0.0.1", port: 0 });
  await application.prepare();
  if (stopping) return;
  const handle = application.getRequestHandler();
  server = http.createServer((request, response) => {
    if (request.url === "/__desktop_health") {
      response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify({ token, pid: process.pid }));
      return;
    }
    Promise.resolve(handle(request, response)).catch(error => {
      console.error(error);
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  const portPath = path.join(runtimeDirectory, "port.json");
  let preferredPort = 3045;
  try {
    const saved = JSON.parse(fs.readFileSync(portPath, "utf8"));
    if (Number.isInteger(saved.port) && saved.port >= 1024 && saved.port <= 65535) preferredPort = saved.port;
  } catch { /* Use the dedicated default port on the first launch. */ }
  function listen(port) {
    return new Promise((resolve, reject) => {
      const failed = error => { server.removeListener("listening", ready); reject(error); };
      const ready = () => { server.removeListener("error", failed); resolve(); };
      server.once("error", failed);
      server.once("listening", ready);
      server.listen(port, "127.0.0.1");
    });
  }
  try { await listen(preferredPort); }
  catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    await listen(0);
  }
  fs.writeFileSync(portPath, JSON.stringify({ port: server.address().port }));
  report({ type: "ready", url: `http://127.0.0.1:${server.address().port}`, token, pid: process.pid });
}

async function stop() {
  if (stopping) return;
  stopping = true;
  if (building) building.kill();
  if (server) {
    server.close();
    server.closeAllConnections();
  }
  if (application) await application.close();
  process.exit(0);
}

const input = readline.createInterface({ input: process.stdin });
let started = false;
input.on("line", command => {
  if (command === "start" && !started) {
    started = true;
    start().catch(error => {
      report({ type: "error", message: error.message });
      console.error(error);
      process.exit(1);
    });
  } else if (command === "stop") {
    stop().catch(error => { console.error(error); process.exit(1); });
  }
});
input.on("close", () => { stop().catch(() => process.exit(1)); });
