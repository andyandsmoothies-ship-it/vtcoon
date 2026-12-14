---
name: game-design-craft
description: High-level game design, product judgment, and polish craft across any game project. Use before coding a new game, when planning a gameplay/UX slice, when reviewing why a game feels flat or "cheap", or when establishing art/UI consistency before scaling. Complements specialized execution skills (`game-feel`, `create-game-assets`, `td-game-audit`, `audio-design`, `pixijs-rendering`, and `threejs-game-skills`).
---

# Game Design Craft (Product & Aesthetic Guardrails)

> Core principle: **AI solves the efficiency problem of going from idea to product. Game design and aesthetic judgment determine whether that idea is worth building in the first place.**

## 1. Pre-Code Breakdown (8 Angles)
Before writing code for a new game, mode, or major mechanic, answer these 8 angles concisely:
1. **Core Loop**: What single action does the player repeat every few seconds?
2. **10s Clarity**: Can a new player understand what to do within 10 seconds without reading a manual?
3. **Payoff (Satisfaction)**: Which exact moments deliver tactile/emotional satisfaction?
4. **Difficulty Curve**: How does it ramp from an inviting start to strategic tension?
5. **Visual Identity**: Why do this theme, palette, and art style stand out?
6. **Retention**: Why would a player replay a stage or come back tomorrow?
7. **Sharing**: What moment, score, or replay makes a player want to share it?
8. **Progression / Economy**: How do rewards/upgrades fit naturally without breaking balance?

**Anti-Reskin Rule**: Never treat originality as a reskin. Keep what works in the core loop, but ask how the theme, controls, or map mechanics create a genuinely distinct experience.

## 2. Fun & Clarity Check (For Gameplay / UX Plans)
When writing a `PLAN_[ID].md` for any gameplay, HUD, or level-design slice, include a 3-line **Fun & Clarity Check** in `§0`:
- **Core Action**: What the player does repeatedly.
- **10s Clarity**: How the UI/VFX/signposting communicates the rule immediately.
- **Payoff**: The concrete VFX/SFX/gameplay moment that makes the action feel rewarding.

**Simulation vs. Human Feel**: Automated tests and `monte-carlo` balance sweeps only prove *mathematical* solvability. They never prove *subjective fun* or *touch/click comfort* — always verify feel in a live playtest.

## 3. Anti-Cheap Development Order
To avoid games that look assembled or inconsistent:
1. **Lock Visual Anchor First**: Define 3–5 visual references, overall art style, color palette (including CVD safety), lighting, and UI materials (e.g., wood/stone/bamboo) *before* scaling features.
2. **Style Consistency**: When generating new sprites, portraits, or cut-ins across sessions/models, cross-check against existing core assets so line weight, texture grain, and palette never drift.
3. **Prove 1 Vertical Slice**: Build a polished Home Screen + **1 complete playable level/stage** before scaling to 10 levels or multiple chapters.

## 4. Micro-Polish, Satisfaction & Rhythm
**"Polish is a Result, Not an Instruction."**
**FORBIDDEN**: Vague instructions like *"make it look more polished"* or *"make it more addictive/relaxing"*.

Always specify **4 concrete visual/UX levers**:
1. **Depth**: Where to add layering, shadows, or framing.
2. **Breathing Room**: Where to leave negative space so key elements pop.
3. **Feedback**: Exact micro-reactions (button press, hit-stop, sound, VFX) on key interactions.
4. **Restraint**: Where to *hold back* or remove clutter so the screen stays readable.

**Satisfaction & Rhythm Design** *(if every action is a climax, there is no climax)*:
- **6-Stage Core Action Breakdown**: For any major player action, design: *Anticipation before → Feel during → Instant feedback after → Chain reaction / payoff → Visible progress → Motivation for the next action*.
- **Pacing & Contrast**: Alternate tension and release (don't raise difficulty in a straight line); keep failures feeling like *"wrong strategy, try another way"* rather than unfair punishment.
- **Blind Playtest Bar**: The true test of fun is whether a fresh player voluntarily clicks into the next stage without prompting.

## 5. SimTDD & Balance Verification (Numbers-Driven Games)
For TD, Roguelike, RPG, idle, or SLG systems, treat balance like unit tests against the **real state machine**:
1. **Human-Like Bot Tiers**: Never test with only one "perfect" script. Simulate at least 2 realistic profiles:
   - **Casual / Imperfect Bot** (delayed reactions, minimal micro): Must clear Normal mode so new players are not soft-locked.
   - **Optimal / Micro Bot** (exploits map mechanics and timing): Sets the ceiling for Hard mode so it stays tense without resource bloat.
2. **Automated PASS / FAIL Gates**: Turn fuzzy feel-based metrics (win-rate bands, surplus currency, clear time) into hard PASS/FAIL assertions.
3. **Red-vs-Blue Bot Review**: When numbers look abnormal, inspect *how* the bot won/lost (e.g., spamming one tower or ignoring map mechanics) rather than blindly tweaking HP/damage.
4. **Targeted Mutation Probe**: Before trusting a new contract test, intentionally break 1 critical conditional or validation check to confirm the test turns RED.

## 6. Handoff to Specialized Execution Skills
Use this skill for **what to build and why**; delegate **how to implement** to:
- **Juice & Feel**: `game-feel` (screen shake, hit-stop, squash & stretch, knockback)
- **Art & Assets**: `create-game-assets` (style guides, sprites, QA)
- **2D / 3D Rendering**: `pixijs-rendering` or `C:\Users\HP\Documents\GitHub\threejs-game-skills`
- **Audio**: `audio-design` (bus layout, ducking, SFX variation)
- **Live Audit**: `td-game-audit` / `browser-testing` / `impeccable`
