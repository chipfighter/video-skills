// 关键段逐帧条：从 起始秒 到 结束秒，每隔 步长 帧取一帧，带时间码拼成一张图。
// 用法：node strips.mjs <视频> <起始秒> <结束秒> <步长帧> <输出.png> [--crop w:h:x:y] [--cols 7] [--width 274]
// 转场一般 4–12 帧：步长 2–3 才看得清；慢动画用 10–15。
import { isAbsolute, join } from "node:path";
import { ensureFont, ff, parseArgs, probe, splitPath, timecode } from "./common.mjs";

const { pos, opt } = parseArgs(process.argv.slice(2));
if (pos.length < 5) {
  console.log("用法：node strips.mjs <视频> <起始秒> <结束秒> <步长帧> <输出.png> [--crop w:h:x:y] [--cols 7] [--width 274]");
  process.exit(1);
}
const [input, s0, s1, st, outArg] = pos;
const { abs, dir, file } = splitPath(input);
const info = probe(abs);
const t0 = Number(s0);
const t1 = Number(s1);
const step = Math.max(1, Number(st));
const cols = Number(opt.cols || 7);
const width = Number(opt.width || (info.h > info.w ? 150 : 274));
const n = Math.max(1, Math.ceil(((t1 - t0) * info.fps) / step));
const rows = Math.ceil(n / cols);
const font = ensureFont(dir);
const chain = [
  `select='not(mod(n\\,${step}))'`,
  opt.crop ? `crop=${opt.crop}` : null,
  `scale=${width}:-2`,
  timecode(font, 13, t0),
  `tile=${cols}x${rows}:padding=3:color=white`,
]
  .filter(Boolean)
  .join(",");
const out = isAbsolute(outArg) ? outArg : join(dir, outArg);
ff(dir, ["-v", "error", "-y", "-ss", String(t0), "-t", String(t1 - t0), "-i", file, "-vf", chain, "-vsync", "vfr", "-frames:v", "1", out]);
console.log(`wrote ${out}  (${n} frames, every ${step} frames from ${t0}s to ${t1}s)`);
