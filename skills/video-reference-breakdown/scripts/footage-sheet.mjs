// 素材小样：每段素材均匀取 N 帧拼成一行，8 行一张图，用来快速看内容、挑可用区间。
// 用法：node footage-sheet.mjs <输出目录> <视频...> [--per 5]
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { ensureFont, ff, parseArgs, probe, splitPath } from "./common.mjs";

const { pos, opt } = parseArgs(process.argv.slice(2));
if (pos.length < 2) {
  console.log("用法：node footage-sheet.mjs <输出目录> <视频...> [--per 5]");
  process.exit(1);
}
const OUT = resolve(pos[0]);
mkdirSync(OUT, { recursive: true });
const per = Number(opt.per || 5);
const font = ensureFont(OUT);
const rows = [];
for (const v of pos.slice(1)) {
  const { abs, name } = splitPath(v);
  const info = probe(abs);
  const label = name.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 24);
  const row = `row_${rows.length}.png`;
  const chain = [
    `fps=${(per / info.dur).toFixed(5)}`,
    "scale=320:180:force_original_aspect_ratio=decrease",
    "pad=320:180:(ow-iw)/2:(oh-ih)/2:color=0x202020",
    font ? `drawtext=fontfile=${font}:text='${label}  %{pts\\:hms}':x=4:y=4:fontsize=14:fontcolor=white:box=1:boxcolor=black@0.7` : null,
    `tile=${per}x1:padding=3:color=white`,
  ]
    .filter(Boolean)
    .join(",");
  ff(OUT, ["-v", "error", "-y", "-i", abs, "-vf", chain, "-frames:v", "1", row]);
  rows.push(row);
  console.log(`${row}  ${name}  ${info.w}x${info.h}  ${info.dur.toFixed(1)}s  ${info.fps.toFixed(2)}fps`);
}
for (let i = 0; i < rows.length; i += 8) {
  const group = rows.slice(i, i + 8);
  const out = `sheet${i / 8 + 1}.png`;
  if (group.length === 1) {
    ff(OUT, ["-v", "error", "-y", "-i", group[0], out]);
  } else {
    const args = ["-v", "error", "-y"];
    for (const g of group) args.push("-i", g);
    args.push("-filter_complex", `vstack=inputs=${group.length}`, out);
    ff(OUT, args);
  }
  console.log(`wrote ${join(OUT, out)}`);
}
