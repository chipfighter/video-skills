# 暗调科技质感：深底、五层叠加、颗粒暗角、弹簧入场

> 来源：remotion-motion-graphics（haidrrrry/claude-remotion-skill @1dcbe5e）的默认风格。那个 skill 原来把这套写成"每个合成都必须遵守"的规则，2026-11-24 收成这张卡，只在选了这种风格时用。只学手法，不搬它的示例内容。
> 原 skill 2026-11-29 起不再单独挂载，全文、动效写法和 `theme.ts` 收在 [vendor/remotion-motion-graphics](../vendor/remotion-motion-graphics/REFERENCE.md)，做这种风格时再读。

## 实测

没有实测。这张卡不是从成片拆出来的，数字全部来自原 skill 的 `assets/theme.ts` 和 `references/design-rules.md`。真做了这种风格的片子，就用 video-reference-breakdown 量一遍补上。

## 适合 / 不适合

- 适合：科技产品、AI 主题、要"高级感""质感"的宣传片和片头；用户点名要颗粒、暗角、电影调色时。
- 不适合：文静婉约、浅色清新、纯色平面风（比如 ten 那种纯色底数字动效），以及要信息一眼看清的口播。

## 设计系统

- 底色：`#0A0A0F`，备用 `#12121A`
- 强调色：主色 `#7C3AED`（每帧最多一个元素用它，或发光），点缀 `#22D3EE`，光晕 `rgba(124, 58, 237, 0.4)`
- 中性色：正文 `#F4F4F5`，弱文字 `#A1A1AA`
- 文字范式：标题用展示字体 Clash Display，字重不低于 600；正文 Inter；等宽 JetBrains Mono。主标题别用系统默认字体。
- 质感：每场五层，从下到上是网格或渐变背景 → 素材 → 图形和字 → 调色层 → 颗粒加暗角。不用纯色平底。
- 原 skill 另外给了三套配色：温暖编辑（`#FAF7F2` 底配 `#D97757`）、温暖高级（`#1A120B` 底配 `#E8A33D`）、干净浅色（`#F7F5F2` 底、`#1A1A1A` 字加一个饱和色）。注意 frontend-design 把 `#D97757` 这类陶土色列为"生成感"的标志，用前想清楚。

## 构图版式

原 skill 没有给具体版式，只要求：竖屏 9:16 时关键内容放在中间 75% 的高度里，上下会被平台界面挡住；文字不碰画框。

## 动效语法

- 缓动：入场 easeOutExpo `bezier(0.16, 1, 0.3, 1)`；位移和慢推 easeInOutQuint `bezier(0.83, 0, 0.17, 1)`；`bezier(0.7, 0, 0.84, 0)` 只给退场。
- 弹簧：snappy `{damping: 14, stiffness: 160, mass: 0.6}` 给界面弹出和字；smooth `{damping: 20, stiffness: 90, mass: 1}` 给大块；bouncy `{damping: 11, stiffness: 170, mass: 0.7}` 给俏皮的点缀和 logo。
- 入场同时动 2–3 个属性（透明度、上移、缩放），不用单独淡入；错峰 3–6 帧；退场约 10 帧，入场约 20 帧。
- 每张静态图都慢推（缩放 1→1.08 加平移）。
- 停在画面上超过 2 秒的元素加正弦微动。这是这种风格的做法：它会和"每场至少三次完全静止"打架，选了这张卡就以这张卡为准。

## 转场清单

原 skill 的 `references/motion-patterns.md` 里有现成写法，用到时去读，这里不展开。

## 剪辑节奏

场景节奏是"冲击 → 停 15–20 帧 → 铺垫 → 冲击"。前 15 帧里一定要有东西在动；超过 90 帧（30 fps 下 3 秒）没有新元素出现就算拖。

## 声音

原 skill 认为声音占观感的一半，默认不交无声片：主要冲击配音效，有音乐就卡拍切。没有音效素材时，用 Node 脚本合成一套 16 位 WAV（噪声呼啸、降调的 pop、正弦低音、失谐铺底），放进 `public/sfx/`。要不要声音最终按用户和项目定。

## 素材需求

纯代码就能做。要生图素材时，它建议固定一套提示词骨架、只换主体，比如"[主体], cinematic product photography, dark moody studio, [主色] rim light"，让光线和配色在整片里统一。

## Remotion 实现要点

- 把原 skill 的 `assets/theme.ts` 复制成项目的 `src/theme.ts`，配色换成这次定的。
- 组件写法在原 skill 的 `references/motion-patterns.md`：BgMesh、Grade、Grain、Vignette、KenBurns、WordReveal、Stagger、Counter、视差。
- 渲染：`npx remotion render src/index.ts <CompId> out/video.mp4 --codec h264 --crf 17`。

## 常见的坑

- 大字周围的 `gap`、`margin` 用 px，别用 em：em 按父级字号算，常常只有 16px。
- emoji 当图标会带进系统自带的颜色，破坏一个主色的规则，还可能和底色撞色。
- 图层顺序：调色层在内容上面，颗粒和暗角在最上面。
