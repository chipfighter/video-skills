// 拆片脚本共用的工具：调用 ffmpeg、读视频信息、准备字体、FFT、起音包络
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";

/** 运行 ffmpeg；失败时抛出 stderr 末尾 */
export const ff = (cwd, args) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", ...args], { cwd, encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg failed:\n${(r.stderr || "").slice(-1500)}`);
  return r.stderr;
};

/** 运行 ffmpeg 并取二进制 stdout（原始音频、原始像素） */
export const ffRaw = (cwd, args) => {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-v", "error", ...args], { cwd, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg failed:\n${r.stderr.toString().slice(-1500)}`);
  return r.stdout;
};

/** 宽高、时长、帧率 */
export const probe = (file) => {
  const r = spawnSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", file],
    { encoding: "utf8" },
  );
  if (r.status !== 0) throw new Error(`ffprobe failed for ${file}: ${r.stderr}`);
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s) => s.codec_type === "video");
  const a = j.streams.find((s) => s.codec_type === "audio");
  const [n, d] = (v?.r_frame_rate || "30/1").split("/").map(Number);
  return { w: v?.width ?? 0, h: v?.height ?? 0, fps: n / (d || 1), dur: parseFloat(j.format.duration), hasAudio: !!a };
};

/** 文件所在目录、去掉扩展名的名字 */
export const splitPath = (file) => {
  const abs = resolve(file);
  return { abs, dir: dirname(abs), name: basename(abs, extname(abs)), file: basename(abs) };
};

/**
 * drawtext 需要字体文件；Windows 路径里的盘符冒号在滤镜里难转义，
 * 所以把系统字体复制进工作目录，用相对文件名引用。找不到时返回 null（不写时间码）。
 */
export const ensureFont = (dir) => {
  const target = join(dir, "_font.ttf");
  if (existsSync(target)) return "_font.ttf";
  const candidates = [
    "C:/Windows/Fonts/arial.ttf",
    "C:/Windows/Fonts/segoeui.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans.ttf",
  ];
  for (const c of candidates) {
    if (existsSync(c)) {
      copyFileSync(c, target);
      return "_font.ttf";
    }
  }
  return null;
};

/** drawtext 时间码滤镜；offset 是该段在原片里的起始秒数 */
export const timecode = (font, size, offset = 0, extra = "") =>
  font
    ? `drawtext=fontfile=${font}:text='%{pts\\:hms\\:${offset}}${extra}':x=4:y=4:fontsize=${size}:fontcolor=white:box=1:boxcolor=black@0.7`
    : null;

/** 黑边检测：内容区明显小于画面时返回 crop 字符串 */
export function detectCrop(dir, file, info) {
  const log = ff(dir, ["-v", "info", "-i", file, "-vf", "cropdetect=24:2:0", "-frames:v", "300", "-an", "-f", "null", "-"]);
  const all = [...log.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  if (!all.length) return null;
  const m = all[all.length - 1];
  const [w, h] = [Number(m[1]), Number(m[2])];
  return w * h < 0.95 * info.w * info.h ? `${m[1]}:${m[2]}:${m[3]}:${m[4]}` : null;
}

/**
 * 逐帧场景分数和硬切点。硬切 = 单帧尖峰（比前后两帧都高很多）；渐变、蒙版类转场不会被算进来。
 * 返回 { cuts: [秒], scores: [{t, s}], movingFrac }。分数文件写在视频旁边：<名字>_scene.txt
 */
export function scenes(dir, file, name, info, crop) {
  const w = info.w >= info.h ? 480 : 270;
  const chain = [crop ? `crop=${crop}` : null, `scale=${w}:-2`, `select='gte(scene,0)'`, `metadata=print:key=lavfi.scene_score:file=${name}_scene.txt`]
    .filter(Boolean)
    .join(",");
  ff(dir, ["-v", "error", "-y", "-i", file, "-an", "-vf", chain, "-f", "null", "-"]);
  const sc = [];
  let t = null;
  for (const ln of readFileSync(join(dir, `${name}_scene.txt`), "utf8").split(/\r?\n/)) {
    const m = ln.match(/pts_time:([\d.]+)/);
    if (m) t = parseFloat(m[1]);
    const s = ln.match(/lavfi\.scene_score=([\d.]+)/);
    if (s && t !== null) sc.push({ t, s: parseFloat(s[1]) });
  }
  const cuts = [];
  for (let i = 1; i < sc.length - 1; i++) {
    const s = sc[i].s;
    if (s > 0.25 && s > Math.max(sc[i - 1].s, sc[i + 1].s) * 1.6) cuts.push(+sc[i].t.toFixed(3));
  }
  const moving = sc.filter((x) => x.s > 0.02).length / Math.max(1, sc.length);
  return { cuts, scores: sc, movingFrac: +moving.toFixed(2) };
}

/** 简单命令行参数：位置参数 + --key value */
export const parseArgs = (argv) => {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) opt[k] = true;
      else {
        opt[k] = next;
        i++;
      }
    } else pos.push(a);
  }
  return { pos, opt };
};

/* ---------------- 音频分析 ---------------- */

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const vr = re[b] * wr - im[b] * wi;
        const vi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - vr;
        im[b] = im[a] - vi;
        re[a] += vr;
        im[a] += vi;
      }
    }
  }
}

/** 单声道 PCM（Float32Array） */
export const readMono = (file, sr, extraArgs = []) => {
  const { dir, file: f } = splitPath(file);
  const buf = ffRaw(dir, ["-i", f, "-vn", "-ac", "1", "-ar", String(sr), ...extraArgs, "-f", "f32le", "-"]);
  return new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
};

/** 频谱通量起音包络 + RMS；hop 秒数 = HOP / SR */
export const onsetEnvelope = (x, SR = 22050, NFFT = 1024, HOP = 256) => {
  const win = Float32Array.from({ length: NFFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NFFT));
  const frames = Math.max(0, Math.floor((x.length - NFFT) / HOP));
  const flux = new Float32Array(frames);
  const rms = new Float32Array(frames);
  let prev = new Float32Array(NFFT / 2);
  for (let f = 0; f < frames; f++) {
    const re = new Float64Array(NFFT);
    const im = new Float64Array(NFFT);
    let e = 0;
    for (let i = 0; i < NFFT; i++) {
      const s = x[f * HOP + i];
      re[i] = s * win[i];
      e += s * s;
    }
    rms[f] = Math.sqrt(e / NFFT);
    fft(re, im);
    const cur = new Float32Array(NFFT / 2);
    let fl = 0;
    for (let k = 1; k < NFFT / 2; k++) {
      cur[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      const d = cur[k] - prev[k];
      if (d > 0) fl += d;
    }
    flux[f] = fl;
    prev = cur;
  }
  return { flux, rms, hopT: HOP / SR, offT: NFFT / SR / 2 };
};

/** 起音点（局部最大 + 自适应阈值） */
export const pickOnsets = ({ flux, hopT, offT }, minGap = 0.07) => {
  const out = [];
  const W = 12;
  for (let f = 1; f < flux.length - 1; f++) {
    let m = 0;
    let c = 0;
    for (let k = Math.max(0, f - W); k < Math.min(flux.length, f + W); k++) {
      m += flux[k];
      c++;
    }
    m /= c;
    let sd = 0;
    for (let k = Math.max(0, f - W); k < Math.min(flux.length, f + W); k++) sd += (flux[k] - m) ** 2;
    sd = Math.sqrt(sd / c);
    if (flux[f] > m + 1.2 * sd && flux[f] >= flux[f - 1] && flux[f] >= flux[f + 1]) {
      const t = f * hopT + offT;
      if (!out.length || t - out[out.length - 1].t > minGap) out.push({ t, s: flux[f] });
    }
  }
  return out;
};

/** 起音包络自相关估 BPM（可能差一倍，结合听感判断） */
export const estimateBpm = ({ flux, hopT }, lo = 60, hi = 200, prefer = 115) => {
  const mean = flux.reduce((a, b) => a + b, 0) / Math.max(1, flux.length);
  const e = Array.from(flux, (v) => Math.max(0, v - mean));
  let best = { bpm: 0, r: -1 };
  for (let bpm = lo; bpm <= hi; bpm += 0.25) {
    const lag = 60 / bpm / hopT;
    const l0 = Math.floor(lag);
    const fr = lag - l0;
    let r = 0;
    for (let i = 0; i + l0 + 1 < e.length; i++) r += e[i] * (e[i + l0] * (1 - fr) + e[i + l0 + 1] * fr);
    r *= 1 + 0.15 * Math.exp(-(((bpm - prefer) / 40) ** 2));
    if (r > best.r) best = { bpm, r };
  }
  return best.bpm;
};
