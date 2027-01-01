// Takes the pictures of the guide and the README with Edge or Chrome. No package needed.
// Start the app with some machines in the monitor, then:
//   node make_guide.mjs http://127.0.0.1:8000 NAME PASSWORD [path of the browser]
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [app, name, password, browser = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"] = process.argv.slice(2);
const PORT = 9333, wait = (ms) => new Promise((done) => setTimeout(done, ms));
const edge = spawn(browser, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "guide-"))}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
let page;
for (let i = 0; i < 40 && !page; i++) { await wait(500); page = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).then((all) => all.find((t) => t.type === "page"), () => undefined); }
const socket = new WebSocket(page.webSocketDebuggerUrl), open = new Map();
await new Promise((done) => (socket.onopen = done));
socket.onmessage = ({ data }) => { const m = JSON.parse(data); open.get(m.id)?.(m); open.delete(m.id); };
let last = 0;
const send = (method, params = {}) => new Promise((done) => { open.set(++last, done); socket.send(JSON.stringify({ id: last, method, params })); });
const run = async (expression) => {
  const { result } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
  return result.result.value;
};
const until = async (test) => { for (let i = 0; i < 120; i++) { if (await run(`!!(${test})`)) return wait(900); await wait(250); } throw new Error(`Never came: ${test}`); };
const go = (hash) => run(`location.hash = ${JSON.stringify(hash)}`);
const shoot = async (file, top = "null") => {
  await run(`scrollTo(0, 0); { const e = ${top}; if (e) scrollTo(0, e.getBoundingClientRect().top - 24); }`); await wait(500);
  const { result } = await send("Page.captureScreenshot", { format: "webp", quality: 82 });
  writeFileSync(new URL(`public/guide/${file}.webp`, import.meta.url), Buffer.from(result.data, "base64"));
  console.log(file);
};
const heading = (text) => `[...document.querySelectorAll("h2")].find((h) => h.textContent === ${JSON.stringify(text)})`;

try {
  await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setScrollbarsHidden", { hidden: true });
  await send("Page.navigate", { url: app });
  await until(`document.querySelector(".look table")`);
  await shoot("start");
  const box = await run(`(() => { const r = document.querySelector(".look").getBoundingClientRect(); return { x: r.x - 16, y: r.y + scrollY - 16, width: r.width + 32, height: r.height + 32, scale: 2 }; })()`);
  const csv = await send("Page.captureScreenshot", { format: "webp", quality: 90, clip: box, captureBeyondViewport: true });
  writeFileSync(new URL("public/guide/csv.webp", import.meta.url), Buffer.from(csv.result.data, "base64"));
  await run(`document.querySelectorAll(".side li button")[1].click()`);
  await until(`document.querySelector(".strip .pen[d^=M]")`);
  await run(`document.querySelector(".inspect").click()`);
  await until(`document.querySelector(".answer")`);
  await shoot("inspect");
  await shoot("answer", `document.querySelector(".answer").closest(".says")`);
  await run(`document.querySelectorAll(".side li button")[0].click()`); await until(`document.querySelector(".inspect")`);
  await go("#/check");
  await until(`document.querySelector(".details .strip svg, .details .chart svg") && document.querySelector(".go:not(:disabled)")`);
  await shoot("history", heading("When was the machine healthy?"));
  await run(`document.querySelector(".go").click()`);
  await until(`document.querySelector(".verdict")`);
  await shoot("result");
  await go("#/warnings"); await until(`document.querySelector("article.one")`); await shoot("warnings");
  await go("#/report"); await until(`document.querySelector(".sheet")`); await shoot("report");
  const login = await run(`fetch("/api/account/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: ${JSON.stringify(JSON.stringify({ name, password }))} }).then((r) => r.ok)`);
  if (!login) throw new Error("The login did not work.");
  await go("#/monitor/warnings"); await until(`document.querySelector("article.one")`); await shoot("monitor");
  // A machine without readings shows how to connect it. The key itself is never in the picture.
  const id = await run(`fetch("/api/machines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Pump in hall 2" }) }).then((r) => r.json()).then((m) => m.id)`);
  await go(`#/monitor/machines/${id}`); await until(`document.querySelector(".connect")`); await shoot("connect");
  await run(`fetch("/api/machines/${id}", { method: "DELETE" }).then((r) => r.ok)`);
  await go("#/monitor/messages"); await until(`document.querySelector(".form")`); await shoot("messages");
} finally { await send("Browser.close"); edge.kill(); }
process.exit(0);
