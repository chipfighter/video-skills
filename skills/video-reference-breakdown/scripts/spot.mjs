// 定位画面里的形状，用来做形状匹配剪辑：最暗块（瞳孔、黑洞）或亮区（烟花、灯）随时间的中心和大小。
// 用法：node spot.mjs <视频> [--mode dark|bright] [--thr 28] [--region x0,y0,x1,y1] [--every 0.5] [--from 0] [--to 时长]
// 坐标、半径都按原视频像素输出；region 也用原视频像素。
import { ffRaw, parseArgs, probe, splitPath } from "./common.mjs";

const { pos, opt } = parseArgs(process.argv.slice(2));
if (!pos.length) {
  console.log("用法：node spot.mjs <视频> [--mode dark|bright] [--thr 28] [--region x0,y0,x1,y1] [--every 0.5] [--from 0] [--to 时长]");
  process.exit(1);
}
const { abs, dir, file } = splitPath(pos[0]);
const info = probe(abs);
const mode = opt.mode === "bright" ? "bright" : "dark";
const thr = Number(opt.thr || (mode === "dark" ? 28 : 200));
const every = Number(opt.every || 0.5);
const from = Number(opt.from || 0);
const to = Number(opt.to || info.dur);
const W = 640;
const k = W / info.w;
const H = Math.round(info.h * k);
const [x0, y0, x1, y1] = (opt.region ? String(opt.region).split(",").map(Number) : [0, 0, info.w, info.h]).map((v) => Math.round(v * k));

const buf = ffRaw(dir, ["-ss", String(from), "-t", String(to - from), "-i", file, "-vf", `fps=1/${every},scale=${W}:${H}`, "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
const fsz = W * H;
console.log(`模式 ${mode}  阈值 ${thr}  区域 ${opt.region || "全画面"}  （坐标为原视频像素）`);
console.log("时间秒   中心x  中心y  像素数  等效半径");
for (let f = 0; f * fsz < buf.length; f++) {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
      const v = buf[f * fsz + y * W + x];
      if (mode === "dark" ? v < thr : v > thr) {
        sx += x;
        sy += y;
        n++;
      }
    }
  }
  const t = from + f * every;
  if (!n) {
    console.log(`${t.toFixed(2).padStart(6)}   （没有符合阈值的像素）`);
    continue;
  }
  const r = Math.sqrt(n / Math.PI) / k;
  console.log(`${t.toFixed(2).padStart(6)}  ${(sx / n / k).toFixed(0).padStart(6)} ${(sy / n / k).toFixed(0).padStart(6)} ${String(Math.round(n / (k * k))).padStart(8)} ${r.toFixed(0).padStart(8)}`);
}
