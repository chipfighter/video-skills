# 实拍素材的抠像玩法

字压人后、字绕人、白边贴纸、换背景、头两侧弹图标，核心都是"把人或物从画面里抠出来，夹在别的图层中间"。这一页是跑通过的做法和踩过的坑。

## 抠像流程

1. **先剪出需要的那一段**，统一帧率和尺寸，抠像时间和帧数成正比：

   ```bash
   ffmpeg -ss 3.0 -t 8.4 -i src.mp4 -vf "fps=30,scale=720:1280" -c:v libx264 -crf 14 -an seg.mp4
   ```

2. **抠像**：用 Remotion 官方的 `@remotion/video-matting`，做法见 remotion-best-practices 的 `remotion-markup/video-matting.md`。要点：
   - 在 Studio 里选中视频点 **Remove background** 最省事；脚本里用 `separateVideoLayers()`，人像选 `modnet` 模型，输出一段不透明的底层和一段带透明通道的前景 WebM（下面记作 `cut.webm`）。
   - 需要显卡支持。先调 `canUseVideoMatting({model})`，不支持就把 `detailedReason` 告诉用户，别承诺结果。本机是 RTX 4050，还没实测过，第一次跑通后把速度记进 [local-env.md](local-env.md)。
   - 抠一次存成文件反复用，不要在渲染每一帧时跑模型。
   - 2026-11-29 以前用的是 HyperFrames 自带的 CPU 抠像，已经随 HyperFrames 一起删掉了。

3. **拆成带透明通道的 WebP 序列**。必须指定 VP9 解码器，否则透明通道会丢：

   ```bash
   ffmpeg -c:v libvpx-vp9 -i cut.webm -c:v libwebp -quality 88 -pix_fmt yuva420p seq/%04d.webp
   ```

4. **在 Remotion 里按帧显示**：`<Img src={staticFile(\`matte/seq/${String(idx).padStart(4, "0")}.webp\`)} />`，`idx` 由当前帧算出。逐帧图片比透明视频解码更稳定，也方便挑某一帧做贴纸。

## 几种玩法的图层顺序

从下到上：

- **字压人后**：原视频（或换掉的背景）→ 大字 → 抠像序列。
- **字绕人**：背景 → 后半圈文字 → 抠像序列 → 前半圈文字。按每个字所在角度的 cos 值分前后两层，rhythm-kit 的 `RingText` 已经做好。
- **白边贴纸**：选一帧抠像，`outline({ width: 16, color: "#fff" })` 加白边，再加投影；用回弹弹簧弹出，滑进或缩进下一个场景。
- **换背景**：新背景（例如一整面缓慢视差移动的作品卡片墙）→ 抠像序列。
- **头两侧弹图标**：原视频 → 图标层。不需要抠像，但要按字幕时间出现，位置放在头部两侧的三分区。
- **形状匹配**：用 video-reference-breakdown 的 `spot.mjs` 量出两个镜头里圆形的中心和半径，平移、缩放下一个镜头让两个圆重合，再切。

## 踩过的坑

- **画面边缘碎边**：抠像模型会在画面左右和上边缘留下细条。描白边前先把那一帧四周裁掉约 10 像素，否则 `outline` 会把碎边也描出来。
- **暗帧抠不好**：画面很暗的那几秒，抠像会出错或闪。先用 `signalstats` 测每帧平均亮度（YAVG），挑亮的区间用。
- **细长物体**：话筒杆、细绳、手持杆，AI 抠像时有时无，画面会闪。拍摄时用领夹麦。
- **玻璃和透明物**：边缘会糊或被抠掉。挑边缘清楚的镜头，或者用 GPU 跑物体分割模型（SAM 2 等），或者手动做几帧蒙版。
- **快速运动的头发**：边缘发虚，字压人后时尽量避开头发占比大的区域。

## 本机可用的效果

`@remotion/effects` 里常用的：`outline`（白边贴纸）、`glow`、`chromaticAberration`（色散故障）、`zoomBlur`（冲刺放射模糊）、`lightLeak`（漏光）、`pixelDissolve`（像素碎开）、`tear`（撕纸）、`filmBurn`（胶片烧蚀）、`shatter`（碎裂）、`invert`（反色）、`venetianBlinds`（百叶窗）、`wave`（波浪扭曲）。渲染时加 `--gl=angle`。`pageTurn`、`cylinder`、`sphere` 需要 WebGPU，先渲一帧确认能出图。
