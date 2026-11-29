# 转场：先定两镜什么关系，再挑实现

转场的输入是两个已经成立的镜头，不是一个效果名。它要回答"为什么从这里到那里"：上一镜的结果交给下一镜。这一页先按两镜的关系选连接方式，再列出每一类在本机现成的实现，不用每次从头写。

> 选择表和五段时序整理自 fy-code-animation 的 `recipes/transitions.md`（《俯仰观照》，免费分享，禁止转卖），按本仓库的转场分类改写。

## 两镜什么关系，先试哪类

| 两镜的关系 | 先试 | 决定前写清 |
|---|---|---|
| 同一个对象进入下一步、前因后果 | 1 物件匹配、2 窗口和容器 | 对象是不是同一个；结果真的来自上一镜的动作吗 |
| 同一空间里看另一部分 | 推移、跟随、拉远揭示（镜头运动，不一定要转场效果） | 世界坐标和镜头方向前后一致 |
| 从整体进入细节、从概念进入证据 | 6 空间穿越 | 入口在哪；下一镜的尺度对应入口多大 |
| 回忆、时间流逝、状态消融 | 叠化、柔边遮罩、5 材质 | 叠在一起会不会被误读成同一时刻 |
| 明确对比、笑点、跳跃 | 7 节奏（有理由的硬切、定格后切） | 哪个变量不变，哪个变量突然变 |
| 换章节、换画风 | 贯穿物承接、3 遮罩、5 材质 | 字体、角色怎么保持；底色怎么交接 |
| 找不到共同点 | 干净的硬切或短叠化 | 别编造物理因果，别拿炫技掩盖结构问题 |

## 五段时序

1. **准备**：上一镜的结论已经读清，要交接的对象开始吸引注意，次要层先退。
2. **接近**：对象或镜头向切换位置运动。先定方向、速度、锚点，遮罩跟着走。
3. **交接**：单独标出哪一帧开始由下一镜承担主要信息（例如 `E_HANDOFF`），它不一定在转场正中间。
4. **到达**：新镜头延续上一个动作，或者明确打断它；旧场景完全看不见之前，两层都还在。
5. **读字**：新镜头必要的信息落稳后才开始算读字时间，转场时长不能抵扣（见 [中文动态文字](chinese-type.md)）。

还在读的那句字幕，不要跟着整个画面剧烈缩放或模糊，可以留在屏幕层，读完再换。
`TransitionSeries` 里转场会和前后两段重叠，算总时长时要减掉重叠，写法见 remotion-best-practices 的 `remotion-markup/transitions.md`（"Calculating total composition duration"）。

## 七类转场和现成实现

下面的镜头卡在 video-shotcraft 的 `references/shots/` 下；用卡之前按它的规矩读卡全文和对应的 demo 源码。explainer 指 remotion-code-motion-explainer 的 `assets/shot-library`。

### 1. 形状或物件匹配

两镜共用一个形状、物件或位置：眼睛接齿轮、瞳孔接烟花、同一个酒瓶出现在每个场景、同一块颜色接到下一镜。先量出两边形状的中心和大小再对齐（video-reference-breakdown 的 `spot.mjs`）。

- 镜头卡：`transition/circle-match-iris`（圆心匹配光圈切）、`transition/line-carry-transition`（进度条延伸出画，拐角围出下一镜的卡框）、`transition/white-flash-logo-simplify-cut`（白闪后同位置换成扁平字标）。

### 2. 窗口和容器

方框展开成整屏、画中画放大、版式之间换位置、新场景整屏推走旧场景。

- 镜头卡：`transition/mosaic-reframe`（瓦片在几种排版间连续变形）、`rhythm/panel-grid-moves`（漫画斜格）、`transition/bottom-push-stack-wipe`（底边上推换章）。
- 本 skill 的 `rhythm-kit.tsx`：`BoxWindow`（方框在两个版式间弹簧插值）。

### 3. 遮罩和擦除

巨字里透出画面、前景物体挡住镜头完成切换、条纹或百叶擦过去。

- 镜头卡：`opening/text-as-mask`（文字视频遮罩）、`transition/transition-hidden-cut`（前景遮挡、对撞开屏、漏光藏切点）、`transition/wipe-transitions`（百叶窗切条）、`transition/shot-transitions` 里的 mask-wipe 穿窗。
- 代码：[remotion-transitions](vendor/remotion-transitions/references/transition-catalog.md) 的 Striped Slam、Diagonal Reveal、Vertical Shutter；自己写 `TransitionPresentation` 的方法见同目录的 [custom-transition-pattern.md](vendor/remotion-transitions/references/custom-transition-pattern.md)。
- 官方：`@remotion/transitions` 的 `wipe`、`clockWipe`。

### 4. 生长变形

一个元素长成或变形成下一个元素，全程不切：线断开再分叉、形状变形、背景渐变连续过渡。两个形状要对齐锚点和轮廓顺序；对不上时用遮挡交接，别把交叉淡入称作变形。

- 镜头卡：`transition/line-carry-transition`、`transition/gradient-transition`（三类渐变之间逐参数插值）。

### 5. 材质

翻页、撕纸、墨渗、像素碎开、波浪扭曲、粒子消散、卡片翻面。

- 镜头卡：`transition/page-turn-transitions`、`transition/tear-streak-transitions`、`transition/print-texture-transitions`、`transition/card-flip-reveal`、`transition/card-flock-tumble`。
- `@remotion/effects`：`pageTurn`、`tear`、`pixelDissolve`、`wave`、`shatter`、`filmBurn`，渲染加 `--gl=angle`（完整列表见 [footage-fx.md](footage-fx.md)「本机可用的效果」）。
- 官方：`@remotion/transitions` 的 `flip`。

### 6. 空间穿越、缩放穿透

镜头钻进下一镜：进入对象内部、从局部到整体、穿过标题字的孔进入下一个世界。尺度按对数插值，缩放 2–4 倍、0.4–0.8 s 起步；多层穿越时记下每层的相对变换。方向要一贯，字幕留在屏幕层，读完再进强缩放。入口很小时，提前算好下一镜素材够不够清晰。

- 镜头卡：`transition/transition-travel`（字腔穿越）、`transition/shot-transitions` 里的推进流白。
- 本 skill 的 `rhythm-kit.tsx`：`zoomViewBox`（钻进字母或形状）。
- 代码：remotion-transitions 的 Zoom Punch。

### 7. 节奏

跟着音乐和情绪：停顿处黑场、闪白、频闪快切、定格后切、甩镜、有理由的硬切。

- 镜头卡：`transition/shot-transitions` 里的 whip-pan 甩镜、`transition/transition-hidden-cut` 的对撞和漏光。
- 代码：remotion-transitions 的 Glitch Slam、Emerald Burst；explainer 的 `WhipPanTransition`。
- 本 skill 的 `rhythm-kit.tsx`：`Flash`、`Shake`。
- 官方：`@remotion/transitions` 的 `fade`、`slide`。

## 做完记一笔

每个转场在分镜表里写清：交接的对象、前后状态、覆盖的帧区间、交接帧、声音怎么配（起风声的峰值落在切点上，见 SKILL.md「声音」）。
