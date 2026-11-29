// rhythm-kit：从实际成片里抽出来的 Remotion 组件（Remotion 4.0.545 下类型检查通过）。
// 复制到项目 src/ 后按需修改。依赖：remotion、@remotion/media、@remotion/effects。
// 渲染用到 @remotion/effects 的合成时加 --gl=angle。
import React from "react";
import { Audio, Video } from "@remotion/media";
import { outline } from "@remotion/effects/outline";
import { AbsoluteFill, Easing, Img, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

/* ================= 基础工具 ================= */

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const c01 = (x: number) => Math.max(0, Math.min(1, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const EASE = {
  out: Easing.bezier(0.16, 1, 0.3, 1),
  inOut: Easing.bezier(0.83, 0, 0.17, 1),
  in: Easing.bezier(0.7, 0, 0.84, 0),
};

/**
 * 节拍网格。offsetSec 是音乐里第 0 拍所在的秒数（用 video-reference-breakdown 的 kickcheck.mjs 校验）。
 * 例：const { bf } = makeBeat(128, 30); bf(8) 就是第 8 拍所在的帧。
 */
export const makeBeat = (bpm: number, fps: number, offsetSec = 0) => {
  const beatFrames = (60 / bpm) * fps;
  return {
    beatFrames,
    /** 第 b 拍对应的帧，b 可以是小数（4.5 = 第 4 拍后半拍） */
    bf: (b: number) => Math.round(offsetSec * fps + b * beatFrames),
  };
};

/** 最近一次落点之后的指数衰减脉冲（0–1），用于随拍推镜、闪白、色散强度 */
export const pulse = (frame: number, hitFrames: number[], decayFrames = 4) => {
  let v = 0;
  for (const h of hitFrames) if (frame >= h) v = Math.max(v, Math.exp(-(frame - h) / decayFrames));
  return v;
};

/* ================= 视频铺满任意框 ================= */

export type Footage = { src: string; w: number; h: number };
type VideoEffects = React.ComponentProps<typeof Video>["effects"];

/** 视频按 cover 方式铺满 bw×bh 的框；at 是素材起点（秒），fx/fy 是裁切时的取景位置（0–1） */
export const Cover: React.FC<{
  f: Footage;
  at?: number;
  rate?: number;
  bw?: number;
  bh?: number;
  fx?: number;
  fy?: number;
  effects?: VideoEffects;
  style?: React.CSSProperties;
  videoStyle?: React.CSSProperties;
}> = ({ f, at = 0, rate = 1, bw, bh, fx = 0.5, fy = 0.5, effects, style, videoStyle }) => {
  const { fps, width, height } = useVideoConfig();
  const BW = bw ?? width;
  const BH = bh ?? height;
  const s = Math.max(BW / f.w, BH / f.h);
  const vw = f.w * s;
  const vh = f.h * s;
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: BW, height: BH, overflow: "hidden", ...style }}>
      <Video
        src={staticFile(f.src)}
        muted
        trimBefore={Math.round(at * fps)}
        playbackRate={rate}
        effects={effects}
        style={{ position: "absolute", width: vw, height: vh, left: (BW - vw) * fx, top: (BH - vh) * fy, ...videoStyle }}
      />
    </div>
  );
};

/* ================= 全局效果 ================= */

/** 落点轻震：hits/big 都是帧号；big 里的落点震得更重 */
export const Shake: React.FC<{ hits: number[]; big?: number[]; children: React.ReactNode }> = ({ hits, big = [], children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  let dx = 0;
  let dy = 0;
  for (const h of hits) {
    const u = (frame - h) / fps;
    if (u >= 0 && u < 0.4) {
      const a = (big.includes(h) ? 14 : 7) * Math.exp(-u / 0.08);
      dx += a * Math.sin(u * 2 * Math.PI * 16);
      dy += a * 0.6 * Math.cos(u * 2 * Math.PI * 12);
    }
  }
  // 放大 2% 盖住震动时露出的边
  return <AbsoluteFill style={{ translate: `${dx}px ${dy}px`, scale: "1.02" }}>{children}</AbsoluteFill>;
};

/** 落点闪白 */
export const Flash: React.FC<{ hits: number[]; big?: number[]; color?: string }> = ({ hits, big = [], color = "#fff6fb" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  let o = 0;
  for (const h of hits) {
    const u = (frame - h) / fps;
    if (u >= 0 && u < 0.3) o = Math.max(o, (big.includes(h) ? 0.55 : 0.18) * Math.exp(-u / 0.05));
  }
  return <AbsoluteFill style={{ background: color, opacity: o, pointerEvents: "none" }} />;
};

const NOISE = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='240' height='240' filter='url(%23n)' opacity='0.6'/%3E%3C/svg%3E")`;

/** 胶片颗粒，不需要素材文件 */
export const Grain: React.FC<{ opacity?: number }> = ({ opacity = 0.08 }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        backgroundImage: NOISE,
        backgroundSize: "240px",
        backgroundPosition: `${(frame * 73) % 240}px ${(frame * 131) % 240}px`,
        opacity,
        mixBlendMode: "overlay",
      }}
    />
  );
};

export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.5 }) => (
  <AbsoluteFill
    style={{ pointerEvents: "none", background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(0,0,0,${strength}) 100%)` }}
  />
);

/* ================= 方框窗口 ================= */

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * 一个窗口从 from 版式弹簧插值到 to 版式，里面播放素材。
 * 用法：每个槽位写一串关键帧 {拍号, 矩形, 素材}，每段放进 <Sequence from={bf(拍号)}>，
 * from 取上一段的矩形（第一段 from = to）。窗口越接近整屏，边框和圆角越淡。
 */
export const BoxWindow: React.FC<{ from: Rect; to: Rect; f: Footage; at?: number; fy?: number; radius?: number; border?: number }> = ({
  from,
  to,
  f,
  at = 0,
  fy = 0.5,
  radius = 22,
  border = 6,
}) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const p = spring({ frame, fps, config: { damping: 17, stiffness: 260, mass: 0.55 } });
  const r = { x: lerp(from.x, to.x, p), y: lerp(from.y, to.y, p), w: Math.max(1, lerp(from.w, to.w, p)), h: Math.max(1, lerp(from.h, to.h, p)) };
  const full = c01((r.w - 0.78 * width) / (0.22 * width));
  return (
    <div
      style={{
        position: "absolute",
        left: r.x,
        top: r.y,
        width: r.w,
        height: r.h,
        borderRadius: radius * (1 - full),
        overflow: "hidden",
        boxShadow: `0 30px 80px rgba(0,0,0,${0.55 * (1 - full)}), 0 0 0 ${border * (1 - full)}px #ffffff`,
      }}
    >
      <Cover f={f} at={at} bw={r.w} bh={r.h} fy={fy} />
    </div>
  );
};

/* ================= 钻进字母 / 形状 ================= */

/**
 * 围绕 (cx, cy) 放大 s 倍时 SVG 的 viewBox。把它赋给覆盖整屏的 <svg viewBox>，
 * 点 (cx, cy) 在屏幕上的位置保持不动。钻字时 cx, cy 要落在笔画内部，s 从 1 到 20–30，
 * 用 Math.pow(30, Easing.in(Easing.cubic)(p)) 这样的指数缓动，速度感最自然。
 */
export const zoomViewBox = (cx: number, cy: number, s: number, W: number, H: number) => `${cx - cx / s} ${cy - cy / s} ${W / s} ${H / s}`;

/* ================= 绕身文字 ================= */

/**
 * 一圈文字围着主体转。渲染两次：front=false 放在抠像下面，front=true 放在抠像上面。
 * beatFrames 给了的话，每拍额外"踢"一下转角，转动会卡在节拍上。
 */
export const RingText: React.FC<{
  text: string;
  front: boolean;
  cx: number;
  cy: number;
  R: number;
  r: number;
  fontFamily: string;
  fontSize?: number;
  color?: string;
  backColor?: string;
  glow?: string;
  speed?: number;
  beatFrames?: number;
}> = ({ text, front, cx, cy, R, r, fontFamily, fontSize = 88, color = "#ffffff", backColor = "#ff9de6", glow = "#ff3fd8", speed = 0.55, beatFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const chars = [...text];
  let th0 = (speed * frame) / fps;
  if (beatFrames) {
    const bp = frame / beatFrames;
    th0 += 0.32 * (Math.floor(bp) + EASE.out(bp - Math.floor(bp)));
  }
  return (
    <AbsoluteFill>
      <svg width="100%" height="100%" style={{ position: "absolute", left: 0, top: 0 }}>
        <path
          d={`M ${cx - R} ${cy} A ${R} ${r} 0 0 ${front ? 0 : 1} ${cx + R} ${cy}`}
          fill="none"
          stroke={glow}
          strokeWidth={front ? 6 : 4}
          opacity={front ? 0.95 : 0.5}
          style={{ filter: `drop-shadow(0 0 10px ${glow})` }}
        />
      </svg>
      {chars.map((ch, i) => {
        const th = th0 + (i / chars.length) * Math.PI * 2;
        const d = Math.cos(th);
        if (front !== d > 0) return null;
        const sx = Math.sign(d) * Math.max(0.12, Math.abs(d));
        const k = 0.82 + 0.18 * d;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: cx + R * Math.sin(th),
              top: cy + r * d,
              translate: "-50% -50%",
              scale: `${sx * k} ${k}`,
              fontFamily,
              fontWeight: 800,
              fontSize,
              color: front ? color : backColor,
              opacity: front ? 1 : 0.6,
              textShadow: front ? `0 0 22px ${glow}, 0 4px 12px rgba(0,0,0,0.6)` : "none",
              whiteSpace: "pre",
            }}
          >
            {ch}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/* ================= 白边贴纸 ================= */

/**
 * 抠像的某一帧做成白边贴纸。src 是 public/ 下的带透明通道图片（先把四周裁掉约 10 px 的碎边）。
 * x/y 是相对 (left, top) 的位移，s 缩放，rot 旋转角度。
 */
export const Sticker: React.FC<{
  src: string;
  left: number;
  top: number;
  width: number;
  height: number;
  x?: number;
  y?: number;
  s?: number;
  rot?: number;
  opacity?: number;
  blur?: number;
  outlineWidth?: number;
}> = ({ src, left, top, width, height, x = 0, y = 0, s = 1, rot = 0, opacity = 1, blur = 0, outlineWidth = 16 }) => (
  <div
    style={{
      position: "absolute",
      left,
      top,
      width,
      height,
      translate: `${x}px ${y}px`,
      scale: String(s),
      rotate: `${rot}deg`,
      transformOrigin: "50% 40%",
      opacity,
      filter: `drop-shadow(0 22px 30px rgba(0,0,0,0.55))${blur ? ` blur(${blur}px)` : ""}`,
    }}
  >
    <Img src={staticFile(src)} style={{ width, height }} effects={[outline({ width: outlineWidth, color: "#ffffff" })]} />
  </div>
);

/* ================= 音效对位 ================= */

export type SfxItem = {
  /** public/ 下的音效文件 */
  src: string;
  /** 音效文件里峰值所在的秒数（风声、上升音的峰值在后面，要提前开始播） */
  peak: number;
  /** 峰值要落在全片的第几秒 */
  at: number;
  volume?: number;
};

/** 按峰值位置对齐音效：峰值落在 at 秒上，而不是文件开头 */
export const SfxTrack: React.FC<{ items: SfxItem[] }> = ({ items }) => {
  const { fps } = useVideoConfig();
  return (
    <>
      {items.map((it, i) => {
        const from = Math.round((it.at - it.peak) * fps);
        return (
          <Sequence key={i} name={`音效 ${it.src}`} from={Math.max(0, from)} layout="none">
            <Audio src={staticFile(it.src)} volume={it.volume ?? 0.6} trimBefore={from < 0 ? -from : 0} />
          </Sequence>
        );
      })}
    </>
  );
};
