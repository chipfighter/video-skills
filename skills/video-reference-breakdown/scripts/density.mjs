// 画面密度：强调色面积、图形占比、逐帧变化、第一次整屏冲击。
// 剪辑点和踩点量不出"这条片子看起来满不满、炸不炸"，这几个数可以。
// 用法：node density.mjs <视频...> [--from 秒] [--to 秒] [--fps 30]
// 输出写在视频旁边：<名字>_density.json
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, probe, splitPath } from "./common.mjs";

const { pos: FILES, opt } = parseArgs(process.argv.slice(2));
if (!FILES.length) {
  console.log("用法：node density.mjs <视频...> [--from 秒] [--to 秒] [--fps 30]");
  process.exit(1);
}

const W = 480;
const H = 270;
const FRAME = W * H * 3;

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const pct = (x) => `${(100 * x).toFixed(1)}%`;

function measure(file, from, to, fps) {
  return new Promise((done, fail) => {
    const args = ["-hide_banner", "-v", "error", "-ss", String(from), "-i", file];
    if (to !== null) args.push("-t", String(to - from));
    args.push("-vf", `fps=${fps},scale=${W}:${H}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-");
    const p = spawn("ffmpeg", args);
    const rows = [];
    let prevLuma = null;
    let buf = Buffer.alloc(0);
    const hist = new Uint32Array(512);
    const luma = new Float32Array(W * H);
    const frame = (f) => {
      // 底色：出现最多的颜色（每通道量化成 8 级）
      hist.fill(0);
      for (let i = 0; i < FRAME; i += 3) hist[((f[i] >> 5) << 6) | ((f[i + 1] >> 5) << 3) | (f[i + 2] >> 5)]++;
      let k = 0;
      for (let i = 1; i < 512; i++) if (hist[i] > hist[k]) k = i;
      const bg = [((k >> 6) << 5) + 16, (((k >> 3) & 7) << 5) + 16, ((k & 7) << 5) + 16];
      let cover = 0;
      let accent = 0;
      let changed = 0;
      let ls = 0;
      let ls2 = 0;
      for (let i = 0, j = 0; i < FRAME; i += 3, j++) {
        const r = f[i];
        const g = f[i + 1];
        const b = f[i + 2];
        if (Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) > 90) cover++;
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        if (mx > 80 && (mx - mn) / mx > 0.5) accent++;
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        ls += y;
        ls2 += y * y;
        if (prevLuma && Math.abs(y - prevLuma[j]) > 25) changed++;
        luma[j] = y;
      }
      const n = W * H;
      const mu = ls / n;
      rows.push({
        t: from + rows.length / fps,
        cover: cover / n,
        accent: accent / n,
        contrast: Math.sqrt(Math.max(0, ls2 / n - mu * mu)),
        change: prevLuma ? changed / n : null,
      });
      prevLuma = prevLuma || new Float32Array(n);
      prevLuma.set(luma);
    };
    p.stdout.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= FRAME) {
        frame(buf.subarray(0, FRAME));
        buf = buf.subarray(FRAME);
      }
    });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? done(rows) : fail(new Error(`ffmpeg failed:\n${err.slice(-1500)}`))));
  });
}

for (const f of FILES) {
  const { abs, dir, name } = splitPath(f);
  const info = probe(abs);
  const from = opt.from ? parseFloat(opt.from) : 0;
  const to = opt.to ? parseFloat(opt.to) : null;
  const fps = opt.fps ? parseFloat(opt.fps) : 30;
  const rows = await measure(abs, from, to, fps);
  const ch = rows.slice(1).map((r) => r.change);
  const firstHit = rows.find((r) => r.change !== null && r.change >= 0.4);
  const firstFlood = rows.find((r) => r.accent >= 0.5);
  const perSec = [];
  for (let s = 0; s * fps < rows.length; s++) {
    const seg = rows.slice(s * fps, (s + 1) * fps);
    perSec.push({
      t: +(from + s).toFixed(2),
      accent: +mean(seg.map((r) => r.accent)).toFixed(3),
      cover: +mean(seg.map((r) => r.cover)).toFixed(3),
      change: +mean(seg.filter((r) => r.change !== null).map((r) => r.change)).toFixed(3),
    });
  }
  const res = {
    file: abs,
    size: `${info.w}x${info.h}`,
    fps: info.fps,
    range: [from, to ?? +info.dur.toFixed(2)],
    accentMean: +mean(rows.map((r) => r.accent)).toFixed(4),
    accentMax: +Math.max(...rows.map((r) => r.accent)).toFixed(4),
    coverMedian: +median(rows.map((r) => r.cover)).toFixed(4),
    coverMean: +mean(rows.map((r) => r.cover)).toFixed(4),
    contrastMean: +mean(rows.map((r) => r.contrast)).toFixed(1),
    changeMean: +mean(ch).toFixed(4),
    framesOver10: +(ch.filter((c) => c > 0.1).length / Math.max(1, ch.length)).toFixed(3),
    framesOver40: +(ch.filter((c) => c > 0.4).length / Math.max(1, ch.length)).toFixed(3),
    firstHitSec: firstHit ? +firstHit.t.toFixed(2) : null,
    firstFloodSec: firstFlood ? +firstFlood.t.toFixed(2) : null,
    perSec,
  };
  writeFileSync(join(dir, `${name}_density.json`), JSON.stringify(res, null, 2));
  console.log(`\n=== ${name}  (${res.range[0]}–${res.range[1]} s)`);
  console.log(`强调色面积   平均 ${pct(res.accentMean)}，最高 ${pct(res.accentMax)}`);
  console.log(`图形占比     中位 ${pct(res.coverMedian)}，平均 ${pct(res.coverMean)}`);
  console.log(`亮度对比     标准差 ${res.contrastMean}`);
  console.log(`逐帧变化     平均 ${pct(res.changeMean)}；超过 10% 的帧 ${pct(res.framesOver10)}，超过 40% 的帧 ${pct(res.framesOver40)}`);
  const sec = (v) => (v === null ? "无" : `${v} s`);
  console.log(`第一次冲击   ${sec(res.firstHitSec)}（四成像素同时变）；第一次整屏铺色 ${sec(res.firstFloodSec)}（强调色过半）`);
  console.log("每秒 强调色/变化：" + perSec.map((p) => `${(100 * p.accent).toFixed(0)}/${(100 * p.change).toFixed(0)}`).join(" "));
}
