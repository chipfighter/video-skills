#!/usr/bin/env node
/*
remotion-lint.mjs: scan a Remotion project for code that renders wrong, flickers or is not reproducible.

Usage:
  node remotion-lint.mjs [project dir or files ...]
    A directory with a src/ folder: only src/ is scanned, plus the directory's package.json.
    A directory without src/: the whole directory is scanned (node_modules, out, public and similar are skipped).
    Default: the current directory.
Exit code: 1 when any ERROR is found, 0 otherwise (WARN only, or clean), 2 when a path does not exist.
Put `remotion-lint-ignore` in a comment on a line, or on the line above it, to skip that line.

Rules adapted from remotion-starter's .claude/hooks/hard-rules-guard.mjs
(Copyright (c) 2026 陈与小金 (Chen & Xiaojin), MIT License; full text in THIRD_PARTY.md next to this file),
plus rules from Remotion's official skill (3d.md: no useFrame) and video-style-recipes/references/local-env.md.
*/
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";

const SKIP_DIRS = new Set(["node_modules", ".git", "out", "build", "dist", ".remotion", "public", "coverage", ".next", ".cache"]);
const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const CSS_EXTS = new Set([".css", ".scss"]);
const SKIP_FILE = /(\.d\.ts$|\.config\.|^eslint|tailwind|\.test\.|\.spec\.)/i;
const IGNORE_MARK = "remotion-lint-ignore";

// ---------- text helpers ----------

// Blank out // and /* */ comments in JS/TS while keeping strings and line numbers intact.
function blankJsComments(src) {
  let out = "";
  let quote = null;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const d = src[i + 1];
    if (quote) {
      out += c;
      if (c === "\\") { out += d ?? ""; i++; continue; }
      if (c === quote) quote = null;
      else if (c === "\n" && quote !== "`") quote = null; // a '...' or "..." string never spans lines
      continue;
    }
    if (c === "'" || c === '"' || c === "`") { quote = c; out += c; continue; }
    if (c === "/" && d === "/") {
      while (i < src.length && src[i] !== "\n") { out += " "; i++; }
      if (i < src.length) out += "\n";
      continue;
    }
    if (c === "/" && d === "*") {
      out += "  ";
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) { out += src[i] === "\n" ? "\n" : " "; i++; }
      if (i < src.length) { out += "  "; i++; }
      continue;
    }
    out += c;
  }
  return out;
}

// Blank out the text inside string literals (same length, newlines kept), so code shown as text in a video
// is not flagged. Expressions inside template literals (`...${expr}...`) are kept, since they run.
function blankStrings(src) {
  let out = "";
  const stack = [{ type: "code", depth: 0 }];
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const top = stack[stack.length - 1];
    if (top.type === "sq" || top.type === "dq") {
      if (c === "\\") { out += " " + (src[i + 1] === "\n" ? "\n" : " "); i++; continue; }
      if (c === (top.type === "sq" ? "'" : '"')) { out += c; stack.pop(); continue; }
      if (c === "\n") { out += "\n"; stack.pop(); continue; }
      out += " ";
      continue;
    }
    if (top.type === "tpl") {
      if (c === "\\") { out += " " + (src[i + 1] === "\n" ? "\n" : " "); i++; continue; }
      if (c === "`") { out += c; stack.pop(); continue; }
      if (c === "$" && src[i + 1] === "{") { out += "${"; i++; stack.push({ type: "code", depth: 0 }); continue; }
      out += c === "\n" ? "\n" : " ";
      continue;
    }
    if (c === "'") { stack.push({ type: "sq" }); out += c; continue; }
    if (c === '"') { stack.push({ type: "dq" }); out += c; continue; }
    if (c === "`") { stack.push({ type: "tpl" }); out += c; continue; }
    if (c === "{") { top.depth++; out += c; continue; }
    if (c === "}") {
      if (top.depth === 0 && stack.length > 1) { stack.pop(); out += c; continue; }
      top.depth--;
      out += c;
      continue;
    }
    out += c;
  }
  return out;
}

const blankCssComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));

function lineStarts(s) {
  const starts = [0];
  for (let i = 0; i < s.length; i++) if (s[i] === "\n") starts.push(i + 1);
  return starts;
}

function lineOf(starts, index) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= index) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

// Index of the ")" that closes the "(" at `open`, skipping strings; -1 if not found nearby.
function matchParen(s, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < s.length && i < open + 6000; i++) {
    const c = s[i];
    if (quote) {
      if (c === "\\") { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") { quote = c; continue; }
    if (c === "(") depth++;
    else if (c === ")") { depth--; if (depth === 0) return i; }
  }
  return -1;
}

// Split a call's argument text at top-level commas.
function splitArgs(s) {
  const out = [];
  let depth = 0;
  let quote = null;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      cur += c;
      if (c === "\\") { cur += s[i + 1] ?? ""; i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") { quote = c; cur += c; continue; }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    if (c === "," && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

const CSSISH = /(\d*\.?\d+m?s\b)|\b(ease|ease-in|ease-out|ease-in-out|linear|steps|cubic-bezier|infinite|alternate|forwards|backwards|all)\b/i;
const literalValue = (raw) => raw.match(/^(['"`])([\s\S]*)\1\s*;?$/)?.[2];

// ---------- rules for JS/TS ----------

// `code` has comments blanked; `bare` additionally has string contents blanked (same length, same indexes).
// Rules about calls and tags read `bare`; rules about CSS values, class names and imports read `code`.
function lintCode(code) {
  const found = [];
  const add = (index, level, rule, msg) => found.push({ index, level, rule, msg });
  const bare = blankStrings(code);

  for (const m of bare.matchAll(/\bMath\.random\s*\(/g))
    add(m.index, "ERROR", "random", "Math.random() 每次渲染结果都不同，画面会闪、不可复现。改用 remotion 的 random(seed)，seed 固定。");

  for (const m of bare.matchAll(/\b(?:Date\.now|performance\.now)\s*\(|\bnew\s+Date\s*\(\s*\)/g))
    add(m.index, "ERROR", "clock", `${m[0].startsWith("new") ? "new Date()" : m[0].replace(/\s*\($/, "()")} 读的是真实时间，每次渲染不同。动画用 useCurrentFrame() 算，秒数用 frame / fps；要固定日期就写死，例如 new Date("2026-01-01")。`);

  for (const m of bare.matchAll(/\b(setTimeout|setInterval|requestAnimationFrame)\s*\(/g))
    add(m.index, "WARN", "timer", `${m[1]} 按真实时间触发，渲染时不会按帧发生。动画用帧号算；等资源加载用 delayRender() / continueRender()。`);

  if (/from\s+['"]@react-three\/fiber['"]/.test(code))
    for (const m of bare.matchAll(/\buseFrame\s*\(/g))
      add(m.index, "ERROR", "r3f-useFrame", "@react-three/fiber 的 useFrame 按真实时间跑，渲染时不按帧（官方 3d.md 明确禁止）。用 useCurrentFrame() 算出位置、角度，再传给物体。");

  // CSS transitions written as style keys: transition, transitionDuration, ...
  for (const m of code.matchAll(/(?<![\w$.-])(transition(?:Property|Duration|TimingFunction|Delay)?)\s*:\s*([^,\n}]*)/g)) {
    const key = m[1];
    const raw = m[2].trim();
    const value = literalValue(raw);
    const msg = `CSS 过渡（${key}）按浏览器的真实时间跑，渲染时每帧是独立截图，过渡会丢失或错位，而且没有能对齐到帧的写法。改成用 interpolate() / spring() 按帧算，写进 style。`;
    if (value !== undefined) {
      if (key !== "transition" || (CSSISH.test(value) && value.trim() !== "none")) add(m.index, "ERROR", "css-transition", msg);
    } else if (key !== "transition") {
      add(m.index, "ERROR", "css-transition", msg);
    } else if (/^[a-z_$][\w$.]*\s*$/.test(raw) && !/^(true|false|null|undefined)$/.test(raw)) {
      add(m.index, "WARN", "css-transition", "transition 的值是变量，看一下它是不是 CSS 过渡；是的话改成按帧算。只是数据字段就忽略，或在这一行加 remotion-lint-ignore。");
    }
  }

  // CSS animations: @keyframes and animation keys. "Frame-pinned" animations (paused + negative delay) are a WARN.
  const pinned = /animationPlayState\s*:\s*['"`]paused['"`]/.test(code) || /animation-play-state\s*:\s*paused/.test(code);
  const animMsg = "CSS 动画按浏览器的真实时间跑，渲染时会丢失或错位（官方文档反对所有 CSS 动画）。改成用 interpolate() / spring() 按帧算。";
  if (pinned) {
    const at = code.search(/animationPlayState|animation-play-state/);
    add(at, "WARN", "css-animation-pinned", "用了 animationPlayState: 'paused' 加负 animationDelay 的钉帧写法：官方不背书。确认 delay 由 useCurrentFrame() 算出，拿不准就改成 interpolate() / spring()。");
  } else {
    for (const m of code.matchAll(/@keyframes\b/g)) add(m.index, "ERROR", "css-animation", animMsg);
    for (const m of code.matchAll(/(?<![\w$.-])(animation(?:Name|Duration|TimingFunction|Delay|IterationCount|Direction|FillMode)?)\s*:\s*([^,\n}]*)/g)) {
      const key = m[1];
      const raw = m[2].trim();
      const value = literalValue(raw);
      if (value !== undefined ? key !== "animation" || CSSISH.test(value) : key !== "animation")
        add(m.index, "ERROR", "css-animation", animMsg);
    }
  }

  // Tailwind animation utilities in className / class
  for (const m of code.matchAll(/\b(?:className|class)\s*=\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`|\{([^}]*)\})/g)) {
    const value = m[1] ?? m[2] ?? m[3] ?? m[4] ?? "";
    const bad = new Set();
    for (const token of value.split(/[\s'"`{}()+,?:]+/)) {
      const t = token.split(":").pop();
      if (/^-?(animate-[\w-]+|transition|transition-[\w-]+|duration-\d+|ease-(in|out|in-out|linear)|delay-\d+)$/.test(t)) bad.add(t);
    }
    if (bad.size)
      add(m.index, "ERROR", "tailwind-animation", `Tailwind 动画类 ${[...bad].join(" ")} 按浏览器时间跑，渲染时无效。Tailwind 只用来写静态样式，会动的值用 interpolate() / spring() 写进 style。`);
  }

  // interpolate(): strictly increasing inputRange, explicit extrapolation
  for (const m of bare.matchAll(/\binterpolate\s*\(/g)) {
    const before = bare.slice(Math.max(0, m.index - 12), m.index);
    if (/\.\s*$/.test(before) || /function\s+$/.test(before)) continue;
    const open = m.index + m[0].length - 1;
    const close = matchParen(bare, open);
    if (close < 0) continue;
    const args = splitArgs(bare.slice(open + 1, close));
    const range = args[1]?.trim().match(/^\[([^[\]]*)\]$/);
    let progressRemap = false; // e.g. interpolate(springValue, [0, 1], [a, b]): input already 0..1, overshoot is intended
    if (range) {
      const items = range[1].split(",").map((s) => s.trim()).filter(Boolean);
      if (items.length >= 2 && items.every((x) => /^-?\d*\.?\d+(e-?\d+)?$/i.test(x))) {
        const nums = items.map(Number);
        if (nums.some((v, k) => k > 0 && v <= nums[k - 1]))
          add(m.index, "ERROR", "interpolate-range", `inputRange [${items.join(", ")}] 不是严格递增，预览拖到这里会直接报错。要反向映射就反转 outputRange，不要反转 inputRange。`);
        progressRemap = Math.min(...nums) >= 0 && Math.max(...nums) <= 1;
      }
    }
    if (progressRemap) continue;
    const frameDriven = /\bframe\b|Frame\b|^\s*f\s*$|\btime\b|\bsec(onds)?\b/i.test(args[0] ?? "");
    const options = args[3]?.trim() ?? "";
    // A WARN, not an ERROR: guarded branches (if (f <= X) return interpolate(...)) and deliberate
    // full-clip drifts are common in good code. Tested on video-shotcraft demos and explainer shots.
    const clampMsg = "interpolate() 直接用帧号做输入却没写 extrapolate：区间外会继续外推，动作结束后元素还会一直飘（透明度算出 1.4、缩放变成负数）。两端写 extrapolateLeft / extrapolateRight: \"clamp\"；故意外推就写 \"extend\"。前面已经用 if 或三元把帧号限制在区间里，或者本来就要整段匀速漂移，就忽略，或在这一行加 remotion-lint-ignore。";
    const softMsg = "interpolate() 没写 extrapolate。输入如果会超出区间，结果会继续外推；确认不会超出，或者写上 clamp。";
    const noExtrapolate = () => add(m.index, "WARN", "interpolate-clamp", frameDriven ? clampMsg : softMsg);
    if (!options) {
      noExtrapolate();
    } else if (options.startsWith("{") && !options.includes("...")) {
      const left = /extrapolateLeft/.test(options);
      const right = /extrapolateRight/.test(options);
      const startsAtZeroOrBelow = range && /^\s*(-\d*\.?\d+|0(\.0+)?)\s*(,|$)/.test(range[1]);
      if (!left && !right) noExtrapolate();
      else if (!left && right && !startsAtZeroOrBelow)
        add(m.index, "WARN", "interpolate-clamp", "只写了 extrapolateRight，输入小于区间起点时会向左外推。确认输入不会小于起点，或者两端都写。");
      else if (left && !right)
        add(m.index, "WARN", "interpolate-clamp", "只写了 extrapolateLeft，输入超过区间终点时会向右外推。确认不会超过终点，或者两端都写。");
    }
  }

  for (const m of bare.matchAll(/<OffthreadVideo\b[^>]*>/g))
    if (/(?<![\w-])loop(?=[\s=/>])/.test(m[0]))
      add(m.index, "ERROR", "offthreadvideo-loop", "<OffthreadVideo> 没有 loop 属性，会被忽略：素材比镜头短时，到头会冻在最后一帧。用 <Loop> 包住，或换成 @remotion/media 的 <Video loop>。");

  for (const m of bare.matchAll(/<(img|video|audio)\b(?=[\s/>])/g)) {
    const fix = { img: "remotion 的 <Img>", video: "@remotion/media 的 <Video>（或 <OffthreadVideo>）", audio: "remotion 的 <Audio>" }[m[1]];
    add(m.index, "WARN", "native-media", `原生 <${m[1]}> 渲染时不会等它加载完，可能出现空白或错帧。改用 ${fix}。`);
  }

  return found;
}

// ---------- rules for CSS files ----------

function lintCss(css) {
  const found = [];
  const add = (index, level, rule, msg) => found.push({ index, level, rule, msg });
  for (const m of css.matchAll(/(?<![\w-])transition(?:-property|-duration|-timing-function|-delay)?\s*:\s*([^;}\n]*)/g))
    if (m[1].trim() !== "none")
      add(m.index, "ERROR", "css-transition", "CSS 过渡按浏览器的真实时间跑，渲染时会丢失或错位。改成用 interpolate() / spring() 按帧算。");
  if (/animation-play-state\s*:\s*paused/.test(css)) {
    add(css.search(/animation-play-state/), "WARN", "css-animation-pinned", "用了 animation-play-state: paused 的钉帧写法：官方不背书。确认 animation-delay 由帧号算出。");
  } else {
    for (const m of css.matchAll(/@keyframes\b|(?<![\w-])animation(?:-name|-duration|-timing-function|-delay|-iteration-count|-direction|-fill-mode)?\s*:/g))
      add(m.index, "ERROR", "css-animation", "CSS 动画按浏览器的真实时间跑，渲染时会丢失或错位。改成用 interpolate() / spring() 按帧算。");
  }
  return found;
}

// ---------- package.json ----------

function lintPackage(raw) {
  const found = [];
  let pkg;
  try { pkg = JSON.parse(raw); } catch { return found; }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const remotion = Object.entries(deps).filter(([name]) => name === "remotion" || name.startsWith("@remotion/"));
  if (!remotion.length) return found;
  const at = (name) => Math.max(0, raw.indexOf(`"${name}"`));
  const loose = remotion.filter(([, v]) => /^[\^~]/.test(v));
  if (loose.length)
    found.push({ index: at(loose[0][0]), level: "WARN", rule: "version-caret", msg: `Remotion 包版本带 ^ 或 ~（${loose.map(([n, v]) => `${n}@${v}`).join("、")}）。核心包写精确版本，升级用 npx remotion upgrade 整组一起升。` });
  const versions = new Map();
  for (const [name, v] of remotion) {
    const clean = v.replace(/^[\^~]/, "");
    if (!versions.has(clean)) versions.set(clean, []);
    versions.get(clean).push(name);
  }
  if (versions.size > 1) {
    const groups = [...versions].sort((a, b) => b[1].length - a[1].length);
    found.push({ index: at(groups[1][1][0]), level: "ERROR", rule: "version-mismatch", msg: `Remotion 各包版本不一致：${groups.map(([v, names]) => `${v}（${names.join("、")}）`).join("；")}。版本要整组一致，不然渲染会出奇怪的问题。` });
  }
  return found;
}

// ---------- main ----------

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if ((CODE_EXTS.has(extname(name)) || CSS_EXTS.has(extname(name))) && !SKIP_FILE.test(name)) out.push(p);
  }
}

const targets = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log("用法：node remotion-lint.mjs [工程目录或文件 ...]（默认当前目录；有 src/ 时只扫 src/，另外检查 package.json）");
  process.exit(0);
}

const files = [];
const packages = [];
let missing = false;
for (const t of targets.length ? targets : ["."]) {
  const p = resolve(t);
  if (!existsSync(p)) { console.error(`找不到：${t}`); missing = true; continue; }
  if (statSync(p).isDirectory()) {
    const src = join(p, "src");
    walk(existsSync(src) && statSync(src).isDirectory() ? src : p, files);
    if (existsSync(join(p, "package.json"))) packages.push(join(p, "package.json"));
  } else {
    files.push(p);
  }
}

if (missing && !files.length && !packages.length) process.exit(2);

const results = [];
const record = (file, raw, found) => {
  const starts = lineStarts(raw);
  const lines = raw.split("\n");
  const seen = new Set();
  for (const f of found) {
    const line = lineOf(starts, Math.max(0, f.index));
    if (lines[line - 1]?.includes(IGNORE_MARK) || lines[line - 2]?.includes(IGNORE_MARK)) continue;
    const key = `${line}|${f.rule}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push({ file, line, level: f.level, rule: f.rule, msg: f.msg });
  }
};

for (const file of files) {
  const raw = readFileSync(file, "utf8");
  if (CSS_EXTS.has(extname(file))) record(file, raw, lintCss(blankCssComments(raw)));
  else record(file, raw, lintCode(blankJsComments(raw)));
}
for (const file of packages) {
  const raw = readFileSync(file, "utf8");
  record(file, raw, lintPackage(raw));
}

results.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
let current = null;
for (const r of results) {
  if (r.file !== current) {
    current = r.file;
    console.log(`\n${relative(process.cwd(), r.file) || r.file}`);
  }
  console.log(`  ${String(r.line).padStart(4)}  ${r.level.padEnd(5)}  ${r.rule.padEnd(20)} ${r.msg}`);
}
const errors = results.filter((r) => r.level === "ERROR").length;
const warns = results.length - errors;
console.log(`\n扫描了 ${files.length} 个文件${packages.length ? "和 package.json" : ""}：${errors} 个错误，${warns} 个提醒。${results.length ? "" : "没有发现问题。"}`);
process.exitCode = missing ? 2 : errors ? 1 : 0;
