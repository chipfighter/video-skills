// 测音乐：BPM、节拍相位、每小节能量（全频 / 低频），标出能量跳升的小节（drop、副歌候选）。
// 用法：node music.mjs <音频或视频...>
// 选剪辑区间：从某个 drop 小节的起点截取，剪辑网格就从 0 秒开始。
import { estimateBpm, onsetEnvelope, readMono } from "./common.mjs";

const files = process.argv.slice(2);
if (!files.length) {
  console.log("用法：node music.mjs <音频或视频...>");
  process.exit(1);
}

for (const f of files) {
  const SR = 22050;
  const x = readMono(f, SR);
  const env = onsetEnvelope(x, SR);
  const bpm = estimateBpm(env, 70, 180, 120);
  const period = 60 / bpm;
  const mean = env.flux.reduce((a, b) => a + b, 0) / env.flux.length;
  const e2 = Array.from(env.flux, (v) => Math.max(0, v - mean));
  let best = { ph: 0, sc: -1 };
  for (let ph = 0; ph < period; ph += 0.002) {
    let sc = 0;
    for (let t = ph; t < env.flux.length * env.hopT; t += period) {
      const k = Math.round(t / env.hopT);
      if (k < e2.length) sc += e2[k] + (k + 1 < e2.length ? e2[k + 1] : 0);
    }
    if (sc > best.sc) best = { ph, sc };
  }
  const low = readMono(f, SR, ["-af", "lowpass=f=150,lowpass=f=150"]);
  const bar = period * 4;
  const rows = [];
  for (let b = 0; best.ph + (b + 1) * bar <= x.length / SR; b++) {
    const t = best.ph + b * bar;
    const i0 = Math.round(t * SR);
    const i1 = Math.round((t + bar) * SR);
    let s = 0;
    let l = 0;
    for (let i = i0; i < i1; i++) {
      s += x[i] * x[i];
      l += low[i] * low[i];
    }
    rows.push({ b, t, db: 10 * Math.log10(s / (i1 - i0) + 1e-12), lo: 10 * Math.log10(l / (i1 - i0) + 1e-12) });
  }
  console.log(`\n=== ${f}`);
  console.log(`BPM ${bpm}（可能差一倍）  1 拍 ${period.toFixed(4)} s  节拍相位 ${best.ph.toFixed(3)} s  时长 ${(x.length / SR).toFixed(1)} s`);
  console.log("小节 起点秒  全频dB  低频dB");
  rows.forEach((r, i) => {
    const jump = i > 0 && r.lo - rows[i - 1].lo >= 6 ? "  ← 低频跳升（drop/副歌候选）" : "";
    console.log(`${String(r.b).padStart(3)}  ${r.t.toFixed(2).padStart(7)}  ${r.db.toFixed(1).padStart(6)}  ${r.lo.toFixed(1).padStart(6)}${jump}`);
  });
}
