<div align="center">

<img src="assets/banner.svg" width="100%" alt="video-skills: 用代码做有风格的短视频 · Stylized short videos, made with code.">

[![Skills](https://img.shields.io/badge/skills-2-16161D)](#skills) [![License: MIT](https://img.shields.io/badge/license-MIT-16161D)](LICENSE) [![Claude Code](https://img.shields.io/badge/Claude_Code-skills-E4533A)](#install) [![Codex](https://img.shields.io/badge/Codex-skills-E4533A)](#install)

</div>

用 Remotion 写代码做短视频、片头、MV 和口播包装时用的技能：从内容定本片的视觉方向和粗时间轴，按需查实测拆出的案例参考，最后用脚本和抽帧自检。

<sub>Skills for short videos, title sequences and MV packaging written in code with Remotion: set the visual direction and rough timeline from the content, consult measured case references on demand, then check the cut with scripts.</sub>

<a id="skills"></a>

## 技能 · Skills

<table>
<tr>
<td width="96" align="center"><img src="assets/frames/video-style-recipes.svg" width="84" alt=""></td>
<td><a href="skills/video-style-recipes/SKILL.md"><b>video-style-recipes</b></a> · 配方<br>
用代码做一整条有风格的短视频时的总入口：先从内容定本片的视觉方向与粗时间轴，按需查实测案例参考，再细化分镜、动作、文字、转场和声音，最后自检。<br>
<sub>The entry point for a stylized video in code: set the visual direction and rough timeline from the content, consult measured case references on demand, refine storyboard, motion, type, transitions and sound, then self-check.</sub></td>
</tr>
<tr>
<td width="96" align="center"><img src="assets/frames/video-reference-breakdown.svg" width="84" alt=""></td>
<td><a href="skills/video-reference-breakdown/SKILL.md"><b>video-reference-breakdown</b></a> · 拆片<br>
用脚本量化拆解参考视频：剪辑密度、踩点率、BPM、主色、动作手感，以及逐镜头的景别、角度、运镜和光线；出带时间码的拼图和逐帧条，归纳成风格配方卡或镜头参考卡。<br>
<sub>Measures a reference video with scripts (cut density, beat sync, BPM, palette, motion feel, and each shot&#x27;s framing, angle, camera move and light) and distills it into a recipe card or a shot reference card.</sub></td>
</tr>
</table>

<a id="install"></a>

## 安装 · Install

**让 AI 帮你装**：把这句话发给 Claude Code 或 Codex，默认装上这里的全部技能；只想装其中几个，就在后面写上名字。

```text
帮我安装这个仓库里的技能：https://github.com/chipfighter/video-skills
```

<sub>Or in English: “Install the skills from https://github.com/chipfighter/video-skills”. Add names to install only some.</sub>

video-style-recipes 要量节奏和动作手感时会用 video-reference-breakdown 的脚本，两个一起装。 <sub>video-style-recipes uses video-reference-breakdown's scripts, so install both.</sub>

**手动装**：把 `skills/` 里要用的文件夹整个复制过去，然后重开一个会话。

| 客户端 · Client | 复制到 · Copy into |
|---|---|
| Claude Code | `~/.claude/skills/<名字>/` |
| Codex | `~/.agents/skills/<名字>/` |

<details>
<summary>给安装它的 AI · For the installing agent</summary>

只装 `skills/` 下的文件夹，每个都整个复制，里面的文件一个不落；仓库里其他东西不用装。用户没说装哪个就全部装上。目标位置已有同名文件夹时，先问用户是覆盖还是保留。装完提醒用户重开会话。

<sub>Install only the folders under `skills/`, each copied whole with every file inside; nothing else in the repo is needed. Install all of them unless the user named some. Ask before replacing a folder of the same name, and remind the user to start a new session.</sub>

</details>

## 需要什么 · Requirements

- Node 22+ 和 Remotion：渲染时 Remotion 会用 Chrome 内核。<sub>Node 22+ and Remotion.</sub>
- Python 3.12，带 numpy 和 Pillow：拆片和动作手感检查的脚本用。<sub>Python 3.12 with numpy and Pillow for the measuring scripts.</sub>
- ffmpeg 和 ffprobe：抽帧、测剪辑点、出拼图。<sub>ffmpeg and ffprobe.</sub>

## 搭配 · Works well with

这些不是我写的，和这里的技能一起用效果更好。<sub>Not mine; they pair well with the skills here.</sub>

- [remotion-best-practices](https://github.com/remotion-dev/skills)：Remotion 官方的技能，写 Remotion 代码时查它。 <sub>Remotion's official skills, for the API itself.</sub>
- [remotion-code-motion-explainer](https://github.com/vibe-motion/remotion-code-motion-explainer)：原理讲解、产品演示这类讲解动画。 <sub>Code-driven explainer animations.</sub>
- [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft)：用真实页面做产品宣传片。 <sub>Product promos from real web pages.</sub>

## 同系列 · Series

- `01` [aigc-skills](https://github.com/chipfighter/aigc-skills) — 把 AI 生图生视频，变成可以导演的事 · 9 个技能
- `02` **video-skills**（这里）— 用代码做有风格的短视频 · 2 个技能
- `03` [design-skills](https://github.com/chipfighter/design-skills) — 界面和标志，先定方向再动手 · 2 个技能
- `04` [coding-skills](https://github.com/chipfighter/coding-skills) — 让编程 agent 守住工程的基本功 · 6 个技能

## 许可 · License

MIT，见 [LICENSE](LICENSE)。

收进来的第三方代码保留各自的许可证 · Third-party code keeps its own license:

- [skills/video-reference-breakdown/scripts/motion-qa/](skills/video-reference-breakdown/scripts/motion-qa)
- [skills/video-style-recipes/references/vendor/remotion-motion-graphics/](skills/video-style-recipes/references/vendor/remotion-motion-graphics)
- [skills/video-style-recipes/references/vendor/remotion-transitions/](skills/video-style-recipes/references/vendor/remotion-transitions)
- [skills/video-style-recipes/scripts/THIRD_PARTY.md](skills/video-style-recipes/scripts/THIRD_PARTY.md)

video-style-recipes 里 `references/chinese-type.md` 和 `references/transitions.md` 的方法整理自《俯仰观照》的 fy-code-animation，原作者写明免费分享、禁止转卖；用这两份时请同样遵守，来源写在文件开头。 <sub>The methods in chinese-type.md and transitions.md are adapted from fy-code-animation, which its author shares for free and forbids reselling; please respect that when you reuse them.</sub>
