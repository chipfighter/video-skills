// 参考片量化：剪辑点、剪辑密度、运动比例、BPM、踩点率（对比随机基线）、响度、主色，外加两张带时间码的总览拼图。
// 用法：node analyze.mjs <视频...> [--interval 秒] [--no-sheet] [--no-crop]
// 输出写在视频旁边：<名字>_analysis.json、<名字>_sheet1.png、<名字>_sheet2.png
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { detectCrop, ensureFont, estimateBpm, ff, ffRaw, onsetEnvelope, parseArgs, pickOnsets, probe, readMono, scenes, splitPath, timecode } from "./common.mjs";

const { pos: FILES, opt } = parseArgs(process.argv.slice(2));
if (!FILES.length) {
  console.log("用法：node analyze.mjs <视频...> [--interval 秒] [--no-sheet] [--no-crop]");
  process.exit(1);
}

function audio(file) {
  const x = readMono(file, 22050);
  const env = onsetEnvelope(x);
  const onsets = pickOnsets(env);
  const bpm = estimateBpm(env);
  const period = 60 / bpm;
  let best = { ph: 0, sc: -1 };
  for (let ph = 0; ph < period; ph += 0.004) {
    let sc = 0;
    for (const o of onsets) {
      const dd = Math.abs(((o.t - ph + period / 2) % period) - period / 2);
      if (dd < 0.04) sc += o.s;
    }
    if (sc > best.sc) best = { ph, sc };
  }
  const loud = [];
  const per = Math.round(2 / env.hopT);
  for (let i = 0; i < env.rms.length; i += per) {
    let s = 0;
    let c = 0;
    for (let k = i; k < Math.min(env.rms.length, i + per); k++) {
      s += env.rms[k] ** 2;
      c++;
    }
    loud.push(Math.round(10 * Math.log10(s / c + 1e-12)));
  }
  return { onsets, bpm, phase: best.ph, period, loud };
}

function palette(dir, file, info, crop) {
  const w = 64;
  const cw = crop ? Number(crop.split(":")[0]) : info.w;
  const ch = crop ? Number(crop.split(":")[1]) : info.h;
  const h = Math.max(2, Math.round((w * ch) / cw));
  const chain = [crop ? `crop=${crop}` : null, "fps=1", `scale=${w}:${h}`].filter(Boolean).join(",");
  const buf = ffRaw(dir, ["-i", file, "-vf", chain, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  const bins = new Map();
  let n = 0;
  let sat = 0;
  let lum = 0;
  for (let i = 0; i + 2 < buf.length; i += 3) {
    const [r, g, b] = [buf[i], buf[i + 1], buf[i + 2]];
    const mx = Math.max(r, g, b);
    sat += mx ? (mx - Math.min(r, g, b)) / mx : 0;
    lum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    n++;
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const e = bins.get(key) || { c: 0, r: 0, g: 0, b: 0 };
    e.c++;
    e.r += r;
    e.g += g;
    e.b += b;
    bins.set(key, e);
  }
  const top = [...bins.values()]
    .sort((a, b) => b.c - a.c)
    .slice(0, 10)
    .map((e) => `#${[e.r, e.g, e.b].map((q) => Math.round(q / e.c).toString(16).padStart(2, "0")).join("")} ${((100 * e.c) / n).toFixed(1)}%`);
  return { top, meanSat: +(sat / n).toFixed(2), meanLum: Math.round(lum / n) };
}

function sheets(dir, file, name, info, interval) {
  const font = ensureFont(dir);
  const portrait = info.h > info.w;
  const cols = portrait ? 10 : 6;
  const tw = portrait ? 180 : 320;
  const half = info.dur / 2;
  const out = [];
  [
    [0, half],
    [half, info.dur],
  ].forEach(([t0, t1], i) => {
    const n = Math.max(1, Math.ceil((t1 - t0) / interval));
    const rows = Math.ceil(n / cols);
    const chain = [`fps=1/${interval}`, `scale=${tw}:-2`, timecode(font, portrait ? 14 : 17, t0), `tile=${cols}x${rows}:padding=4:color=white`]
      .filter(Boolean)
      .join(",");
    const o = `${name}_sheet${i + 1}.png`;
    ff(dir, ["-v", "error", "-y", "-ss", String(t0), "-t", String(t1 - t0), "-i", file, "-vf", chain, "-frames:v", "1", o]);
    out.push(join(dir, o));
  });
  return out;
}

for (const input of FILES) {
  const { abs, dir, name, file } = splitPath(input);
  const info = probe(abs);
  const crop = opt["no-crop"] ? null : detectCrop(dir, file, info);
  const sc = scenes(dir, file, name, info, crop);
  const au = info.hasAudio ? audio(abs) : null;
  const pal = palette(dir, file, info, crop);
  const per10 = [];
  for (let t = 0; t < info.dur; t += 10) per10.push(sc.cuts.filter((c) => c >= t && c < t + 10).length);
  const result = {
    file: abs,
    size: `${info.w}x${info.h}`,
    fps: +info.fps.toFixed(3),
    duration: +info.dur.toFixed(2),
    contentCrop: crop || "none",
    cuts: sc.cuts.length,
    avgShotSec: +(info.dur / (sc.cuts.length + 1)).toFixed(2),
    cutsPer10s: per10.join(" "),
    movingFrac: sc.movingFrac,
    palette: pal,
    cutTimes: sc.cuts.map((c) => +c.toFixed(2)),
  };
  if (au) {
    const near = (t) => Math.min(...au.onsets.map((o) => Math.abs(o.t - t)));
    const grid = (t, div) => {
      const p = au.period / div;
      return Math.abs(((((t - au.phase + p / 2) % p) + p) % p) - p / 2);
    };
    const onsetRate = au.onsets.length / info.dur;
    Object.assign(result, {
      bpm: au.bpm,
      beatPhaseSec: +au.phase.toFixed(3),
      cutsNearOnset: `${sc.cuts.filter((t) => near(t) <= 0.05).length}/${sc.cuts.length}`,
      cutsNearOnsetChance: +Math.min(1, onsetRate * 0.1).toFixed(2),
      cutsOnHalfBeat: `${sc.cuts.filter((t) => grid(t, 2) <= 0.05).length}/${sc.cuts.length}`,
      cutsOnHalfBeatChance: +Math.min(1, 0.1 / (au.period / 2)).toFixed(2),
      loudnessDbPer2s: au.loud.join(" "),
    });
  }
  if (!opt["no-sheet"]) {
    const interval = opt.interval ? Number(opt.interval) : Math.max(0.5, Math.round((info.dur / 60) * 2) / 2);
    result.sheetIntervalSec = interval;
    result.sheets = sheets(dir, file, name, info, interval);
  }
  writeFileSync(join(dir, `${name}_analysis.json`), JSON.stringify(result, null, 2));
  console.log(`\n=== ${name}`);
  for (const [k, v] of Object.entries(result)) {
    if (k === "cutTimes") console.log(`${k}: ${v.join(" ")}`);
    else console.log(`${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`);
  }
}
