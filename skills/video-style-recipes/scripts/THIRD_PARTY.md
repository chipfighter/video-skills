# Third-party notices

`remotion-lint.mjs` adapts the rule set of `.claude/hooks/hard-rules-guard.mjs` from
[remotion-starter](https://github.com/vibe-motion/remotion-starter) (commit 6a52139, taken 2026-11-29).
Changes: turned from a Claude Code PreToolUse hook into a standalone project scanner; comments and string
contents are blanked before matching; `interpolate()` without clamp is a warning, skipped for 0..1 progress
remaps; added rules for decreasing inputRange, `useFrame`, timers, native media tags, CSS files and
Remotion package versions.

```
MIT License

Copyright (c) 2026 陈与小金 (Chen & Xiaojin)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
