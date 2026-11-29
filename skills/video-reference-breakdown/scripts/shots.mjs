// 逐镜头拆解底稿：按硬切把视频分成镜头，每镜取开头、中间、结尾三帧，量影调、冷暖、主色和镜内变化，
// 出镜头底表（时间码全部来自检测结果）和每镜一行的拼图。景别、角度、运镜、光线这些由人或 Claude 看帧再填。
// 用法：node shots.mjs <视频> [--from 秒] [--to 秒] [--min 0.3] [--no-crop] [--rows 12]
// 输出写在视频旁边：<名字>_shots/（每镜的帧）、<名字>_shots.json、<名字>_shots.md、<名字>_shots_sheet<N>.png
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { detectCrop, ensureFont, ff, ffRaw, parseArgs, probe, scenes, splitPath } from "./common.mjs";

const { pos, opt } = parseArgs(process.argv.slice(2));
if (!pos.length) {
  console.log("用法：node shots.mjs <视频> [--from 秒] [--to 秒] [--min 0.3] [--no-crop] [--rows 12]");
  process.exit(1);
}
const { abs, dir, name, file } = splitPath(pos[0]);
const info = probe(abs);
const crop = opt["no-crop"] ? null : detectCrop(dir, file, info);
const from = Number(opt.from || 0);
const to = Math.min(info.dur, Number(opt.to || info.dur));
const minShot = Number(opt.min || 0.3);
const rowsPerSheet = Number(opt.rows || 12);
const r2 = (x) => Math.round(x * 100) / 100;

// 1. 镜头边界：检测到的硬切；短于 --min 的闪帧并进前一镜
const sc = scenes(dir, file, name, info, crop);
const bounds = [from, ...sc.cuts.filter((c) => c > from + 1e-3 && c < to - 1e-3), to];
const shots = [];
for (let i = 0; i < bounds.length - 1; i++) {
  const [a, b] = [bounds[i], bounds[i + 1]];
  if (shots.length && b - a < minShot) shots[shots.length - 1].out = b;
  else shots.push({ in: a, out: b });
}

// 2. 每镜取帧：开头、中间、结尾；超过 4 秒的镜头另取 1/4、3/4 两帧，看慢推、慢摇
const fdir = join(dir, `${name}_shots`);
rmSync(fdir, { recursive: true, force: true });
mkdirSync(join(fdir, "sheet"), { recursive: true });
const font = ensureFont(dir);
const portrait = (crop ? Number(crop.split(":")[1]) > Number(crop.split(":")[0]) : info.h > info.w);
const tw = portrait ? 220 : 400;
const vf = (label) =>
  [
    crop ? `crop=${crop}` : null,
    `scale=${tw}:-2`,
    font ? `drawtext=fontfile=${font}:text='${label}':x=4:y=4:fontsize=${portrait ? 13 : 16}:fontcolor=white:box=1:boxcolor=black@0.7` : null,
  ]
    .filter(Boolean)
    .join(",");
const grab = (t, out, label) =>
  ff(dir, ["-v", "error", "-y", "-ss", t.toFixed(3), "-i", file, "-frames:v", "1", "-vf", vf(label), "-q:v", "3", out]);

let sheetIdx = 0;
shots.forEach((s, i) => {
  s.id = `S${String(i + 1).padStart(2, "0")}`;
  s.dur = s.out - s.in;
  const pad = Math.min(0.2, s.dur * 0.15);
  const pts = { a: s.in + pad, m: s.in + s.dur / 2, z: s.out - pad };
  if (s.dur > 4) Object.assign(pts, { q1: s.in + s.dur / 4, q3: s.in + (3 * s.dur) / 4 });
  s.frames = {};
  for (const [k, t] of Object.entries(pts)) {
    const f = `${s.id}_${k}.jpg`;
    grab(t, join(fdir, f), `${s.id} ${k} ${t.toFixed(2)}s`);
    s.frames[k] = { t: r2(t), file: `${name}_shots/${f}` };
  }
  for (const k of ["a", "m", "z"]) {
    sheetIdx++;
    ff(dir, ["-v", "error", "-y", "-i", join(fdir, `${s.id}_${k}.jpg`), join(fdir, "sheet", `${String(sheetIdx).padStart(4, "0")}.jpg`)]);
  }
});

// 3. 每镜量化：在镜头范围内每秒 4 帧、缩到 96 宽读像素
function measure(s) {
  const t0 = s.in + Math.min(0.05, s.dur / 4);
  const len = Math.max(0.05, s.dur - 2 * Math.min(0.05, s.dur / 4));
  // 固定缩成 96×64：只做统计，比例变形不影响亮度、颜色和首尾对比
  const chain = [crop ? `crop=${crop}` : null, "fps=4", "scale=96:64"].filter(Boolean).join(",");
  const buf = ffRaw(dir, ["-ss", t0.toFixed(3), "-t", len.toFixed(3), "-i", file, "-vf", chain, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  const FB = 96 * 64 * 3;
  const nf = Math.floor(buf.length / FB);
  // 开头、中间、结尾三帧两两比（按像素的 RGB 差，除以这一镜的平均亮度，暗片也灵敏），取最大
  const frameDiff = (p, q) => {
    let d = 0;
    let l = 0;
    for (let i = 0; i < FB; i++) {
      d += Math.abs(buf[p * FB + i] - buf[q * FB + i]);
      l += buf[p * FB + i] + buf[q * FB + i];
    }
    return (100 * d) / Math.max(1, l / 2);
  };
  let endDiff = 0;
  if (nf >= 2) {
    const mid = Math.floor((nf - 1) / 2);
    endDiff = Math.max(frameDiff(0, nf - 1), frameDiff(0, mid), frameDiff(mid, nf - 1));
  }
  const lums = [];
  const bins = new Map();
  let sat = 0;
  let warm = 0;
  for (let i = 0; i + 2 < buf.length; i += 3) {
    const [r, g, b] = [buf[i], buf[i + 1], buf[i + 2]];
    const mx = Math.max(r, g, b);
    sat += mx ? (mx - Math.min(r, g, b)) / mx : 0;
    warm += r - b;
    lums.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const e = bins.get(key) || { c: 0, r: 0, g: 0, b: 0 };
    e.c++;
    e.r += r;
    e.g += g;
    e.b += b;
    bins.set(key, e);
  }
  const n = Math.max(1, lums.length);
  const sorted = Float64Array.from(lums).sort();
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
  const mean = lums.reduce((a, b) => a + b, 0) / n;
  const hex = (e) => `#${[e.r, e.g, e.b].map((q) => Math.round(q / e.c).toString(16).padStart(2, "0")).join("")}`;
  const inShot = sc.scores.filter((x) => x.t > s.in + 0.05 && x.t < s.out - 0.05);
  return {
    lumMean: Math.round(mean),
    lumP5: Math.round(pct(0.05)),
    lumP95: Math.round(pct(0.95)),
    contrast: Math.round(pct(0.95) - pct(0.05)),
    darkPct: Math.round((100 * lums.filter((l) => l < 40).length) / n),
    brightPct: Math.round((100 * lums.filter((l) => l > 215).length) / n),
    sat: r2(sat / n),
    warmth: Math.round(warm / n),
    palette: [...bins.values()]
      .sort((a, b) => b.c - a.c)
      .slice(0, 3)
      .map((e) => `${hex(e)} ${Math.round((100 * e.c) / n)}%`),
    change: r2((100 * inShot.reduce((a, x) => a + x.s, 0)) / Math.max(1, inShot.length)),
    endDiff: Math.round(endDiff),
    // 开头、中间、结尾差得多：可能藏着渐变、遮挡转场，也可能只是大幅运镜，脚本分不开，要看逐帧条确认。
    // 阈值 70 来自《青玉案·元夕》实测：静止镜头约 3，手部小动作 20–55，渐变转场和大幅运镜都在 74–90，渐黑可到 200。
    flag: endDiff > 70 ? "画面变化大" : "",
  };
}
for (const s of shots) Object.assign(s, measure(s));

// 4. 拼图：每镜一行（开头、中间、结尾），每张最多 --rows 镜
const sheetFrames = readdirSync(join(fdir, "sheet")).length;
const sheets = [];
for (let k = 0; k * rowsPerSheet * 3 < sheetFrames; k++) {
  const rows = Math.min(rowsPerSheet, Math.ceil((sheetFrames - k * rowsPerSheet * 3) / 3));
  const out = `${name}_shots_sheet${k + 1}.png`;
  ff(dir, [
    "-v", "error", "-y", "-start_number", String(k * rowsPerSheet * 3 + 1), "-i", join(fdir, "sheet", "%04d.jpg"),
    "-vf", `tile=3x${rows}:padding=4:color=white`, "-frames:v", "1", out,
  ]);
  sheets.push(join(dir, out));
}
rmSync(join(fdir, "sheet"), { recursive: true, force: true });

// 5. 底表和 JSON
const key = (l) => (l < 85 ? "低调" : l > 170 ? "高调" : "中调");
const temp = (w) => (w > 12 ? "暖" : w < -12 ? "冷" : "中性");
const sum = shots.reduce((a, s) => a + s.dur, 0);
const md = [
  `# ${file} 镜头底表`,
  "",
  `范围 ${r2(from)}–${r2(to)} 秒，${shots.length} 个镜头，平均 ${r2(sum / shots.length)} 秒。时间码来自硬切检测；渐变和遮挡转场没有算成切点，要看帧确认。`,
  "",
  "前七列是脚本量的；后面几列看帧再填，用 shot-breakdown.md 里的词表，拿不准的写进「推断」列并标出依据。",
  "",
  "| 镜号 | 入点 | 出点 | 时长 | 影调（亮度/反差） | 冷暖 | 主色 | 镜内变化 | 提示 | 景别 | 角度 | 运镜 | 人物与构图 | 光线 | 画面内容 | 推断 |",
  "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  ...shots.map(
    (s) =>
      `| ${s.id} | ${s.in.toFixed(2)} | ${s.out.toFixed(2)} | ${s.dur.toFixed(2)} | ${key(s.lumMean)} ${s.lumMean}/${s.contrast} | ${temp(s.warmth)} ${s.warmth} | ${s.palette.map((p) => p.split(" ")[0]).join(" ")} | ${s.change} | ${s.flag} |  |  |  |  |  |  |  |`,
  ),
  "",
];
writeFileSync(join(dir, `${name}_shots.md`), md.join("\n"));
const result = {
  file,
  size: `${info.w}x${info.h}`,
  fps: r2(info.fps),
  contentCrop: crop || "none",
  range: [r2(from), r2(to)],
  shots: shots.length,
  avgShotSec: r2(sum / shots.length),
  durationCheck: `${r2(sum)} / ${r2(to - from)}`,
  list: shots.map(({ id, in: a, out: b, dur, frames, ...m }) => ({ id, in: r2(a), out: r2(b), dur: r2(dur), ...m, frames })),
};
writeFileSync(join(dir, `${name}_shots.json`), JSON.stringify(result, null, 2));
console.log(`${file}: ${shots.length} shots, avg ${result.avgShotSec}s, durations ${result.durationCheck}`);
for (const s of result.list)
  console.log(`${s.id} ${s.in}-${s.out} (${s.dur}s) lum ${s.lumMean}/${s.contrast} warm ${s.warmth} change ${s.change} endDiff ${s.endDiff} ${s.flag} ${s.palette.join(", ")}`);
console.log(`wrote ${join(dir, `${name}_shots.md`)}, ${name}_shots.json, ${name}_shots/`);
for (const s of sheets) console.log(`wrote ${s}`);
