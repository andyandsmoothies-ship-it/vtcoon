---
name: browser-testing
description: Use when completing frontend or UI work that needs visual verification, before claiming the UI is correct
---

# Browser Testing

## Overview

Never claim UI work is correct without visual evidence. Browser automation makes verification fast and produces artifacts the user can review.

**Core principle:** Evidence before assertions. Screenshots and DOM inspection prove correctness; text descriptions don't.

**When to use:** After implementing any UI or frontend changes, before claiming the work is correct.

## The Process

1. **Navigate** to the page under test using browser automation
2. **Screenshot** the current state — embed in walkthrough artifact
3. **Inspect DOM** to verify structure matches expectations (correct elements, classes, attributes)
4. **Spot-inspect image** via `view_file` at the exact requested coordinates/element (clipping, occlusion, alignment)
5. **Record a walkthrough** of the key user flow (if multi-step interaction)
6. **Embed evidence** in a walkthrough artifact with screenshots and recordings

## Quick Reference

### Chọn nhanh công cụ test trình duyệt (Quy tắc 2+1 — dành cho Web App / Webgame)
- **Test nhanh, chuẩn hóa sau khi sửa code (CI / Regression):** dùng **Playwright chạy ngầm** (Headless Chromium, vd. `pnpm run verify:e2e`) + unit/contract test (`vitest`).
- **Chơi thử như người thật, soi cảm giác, layout và lỗi mắt thường:** dùng **Browser Subagent** (trình duyệt tích hợp, mở qua `/browser` hoặc `browser` subagent) để tự thao tác và chụp ảnh trực tiếp.
- **Debug kỹ thuật sâu (khi có bệnh):** dùng **Chrome DevTools MCP** (`chrome-devtools-mcp`) để soi Console/Network, đo FPS/LCP trace, chụp Heap Snapshot (memory leak) hoặc inspect CSS/A11y.
- *(Tùy chọn)* Chỉ dùng **`e2e` (`@e2e-dev/web`)** khi cần bộ bug-bash tự động / test E2E lai AI tái sử dụng lâu dài (hoặc mở rộng sang Mobile/Desktop).

| What to verify | Tool | Output |
|---------------|------|--------|
| Visual appearance | Screenshot + `view_file` spot-check | `![description](/path/to/screenshot.jpg)` |
| DOM structure | Inspect elements | Element presence, attributes, classes |
| User flow | Recording | Embedded video in artifact |
| Responsive layout | Screenshot at viewport | Multiple screenshots at different widths |

## Common Mistakes

| Mistake | Fix |
|---------|-----|
| Not waiting for page load before screenshot | Wait for key elements to be visible |
| Checking only one viewport size | Test at desktop (1280px) and mobile (375px) minimum |
| Visual-only verification (no DOM check) | Always inspect DOM structure — visual can hide broken markup |
| Submitting screenshot without looking | Agent must `view_file` the screenshot and check target element before user delivery |
| Saying "looks correct" without proof | Take screenshot, inspect target spot via `view_file`. Verify pixels before claiming done |
| Capturing static idle overview for dynamic action features | Trigger target scenario (`--scenario`) to capture UI/3D in action, and extract telemetry JSON |

**Evidence classification in artifacts:** Use GitHub-style alerts:
- `> [!TIP]` for passing checks
- `> [!CAUTION]` for failing checks
- `> [!NOTE]` for observations that need human judgment

## Integration

- **superpowers:verification-before-completion** — browser-testing is specialized verification for UI work
- **superpowers:test-driven-development** — browser tests complement unit tests, they don't replace them

## Slash Command

Recommend `/browser` when the user wants to trigger visual verification interactively, or delegate directly to the built-in `browser` subagent for live playtesting and screenshot evidence.
