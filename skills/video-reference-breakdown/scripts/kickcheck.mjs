// 校验节拍网格：把音乐能量按"一拍"折叠，看底鼓、拍手、踩镲落在网格的哪个相位。
// 用法：node kickcheck.mjs <音频或视频> <BPM> [--offset 网格第0拍秒数] [--from 4] [--dur 24]
// 读法：sub/low 的最大值在 0–40 ms 说明底鼓正落在网格上；明显偏后就把网格起点往后挪这么多。
import { parseArgs, readMono } from "./common.mjs";

const { pos, opt } = parseArgs(process.argv.slice(2));
if (pos.length < 2) {
  console.log("用法：node kickcheck.mjs <音频或视频> <BPM> [--offset 0] [--from 4] [--dur 24]");
  process.exit(1);
}
const [file, bpmArg] = pos;
const period = 60 / Number(bpmArg);
const offset = Number(opt.offset || 0);
const from = Number(opt.from || 4);
const dur = Number(opt.dur || 24);
const SR = 24000;
const BINS = 47;

const profile = (filter) => {
  const x = readMono(file, SR, ["-ss", String(from), "-t", String(dur), "-af", filter]);
  const hop = Math.round(SR * 0.002);
  const h = new Array(BINS).fill(0);
  const c = new Array(BINS).fill(0);
  for (let i = 0, k = 0; i + hop <= x.length; i += hop, k++) {
    let s = 0;
    for (let j = 0; j < hop; j++) s += x[i + j] * x[i + j];
    const t = from + k * 0.002 - offset;
    const ph = (((t % period) + period) % period) / period;
    const b = Math.min(BINS - 1, Math.floor(ph * BINS));
    h[b] += Math.sqrt(s / hop);
    c[b]++;
  }
  const a = h.map((v, i) => v / Math.max(1, c[i]));
  const mx = Math.max(...a);
  const mn = Math.min(...a);
  return a.map((v) => Math.round(((v - mn) / (mx - mn || 1)) * 9));
};

const stepMs = (period * 1000) / BINS;
console.log(`每格 ${stepMs.toFixed(1)} ms，一行是一拍（左端 = 网格上的拍点）`);
for (const [name, filter] of [
  ["sub 30-70Hz", "highpass=f=30,lowpass=f=70,lowpass=f=70"],
  ["low 70-150Hz", "highpass=f=70,lowpass=f=150,lowpass=f=150"],
  ["mid 1-4kHz", "highpass=f=1000,lowpass=f=4000"],
  ["click 2-5kHz", "highpass=f=2000,lowpass=f=5000"],
  ["full", "anull"],
]) {
  const p = profile(filter);
  const pk = p.indexOf(9);
  const ms = pk * stepMs;
  const signed = ms > (period * 1000) / 2 ? ms - period * 1000 : ms;
  console.log(`${name.padEnd(13)} ${p.join("")}  峰值 ${signed >= 0 ? "+" : ""}${signed.toFixed(0)} ms`);
}
