# SkillKeeper: Claude Code usage monitor for Mac

SkillKeeper is a Mac menu bar app that shows where your Claude Code tokens go: which skill, subagent, tool, MCP server or session. The header shows how much of your 5-hour and weekly limit is used and when it resets

If you only need a gauge for your limit, a free app is enough, [here is a comparison](https://skillkeeper.app/compare/menu-bar-monitors). SkillKeeper answers the other question: what is eating the limit

## What it shows

- **Tokens by source:** skills, agents, tools, MCP servers, commands, memory files and sessions
- **Four periods:** 5 hours, 24 hours, a week and a month
- **Expensive sessions:** the icon turns orange when a chat nears its model's context limit
- **Skills you never use,** and how long each description is
- **Other tools:** Codex and Gemini CLI by skill and session, Cursor by skill counts only

## Your data stays on your Mac

The app reads the transcripts Claude Code already keeps on your computer. Their contents are never sent anywhere, only anonymous usage counts are

## Price

Every feature works for 24 hours. After that the 24-hour view stays free, and a $19 license opens the rest, with no subscription

## Install

- **Direct download:** [SkillKeeper.dmg](https://github.com/inBuro/skillkeeper-releases/raw/main/SkillKeeper.dmg), then drag the app to Applications
- **Homebrew:** `brew install --cask inBuro/apps/skillkeeper` (tap: [inBuro/homebrew-apps](https://github.com/inBuro/homebrew-apps))

The app requires macOS 14 Sonoma or later. The app is signed with an Apple Developer ID and notarized, so it opens without Gatekeeper warnings.

## Claude Code mod (early access)

The same popup inside Claude Code (the mod is for Claude Code only), on any OS. In Claude Code:

```
/plugin marketplace add inBuro/skillkeeper-releases
/plugin install skillkeeper@skillkeeper
```

Then run `/skillkeeper`. The mod runs on Claude Code's function hooks, which are still rolling out: if `/skillkeeper` is unknown, add `{ "env": { "CLAUDE_CODE_ENABLE_FUNCTION_HOOKS": "1" } }` to `~/.claude/settings.json` and restart Claude Code. More in [plugins/skillkeeper](plugins/skillkeeper/README.md).

## Updates

SkillKeeper updates itself through [Sparkle](https://sparkle-project.org/). `appcast.xml` in this repo is the feed the app polls; `SkillKeeper.zip` is the update package it downloads. Updates are signed with Sparkle's EdDSA key on top of Apple's notarization.

## What is here

This repo holds the app's build artifacts – the disk image, the update package, the appcast, and previous packages under `old_updates/` – and the Claude Code mod under `plugins/skillkeeper`, with its marketplace catalogue in `.claude-plugin/`. The app's source code is not published; the mod is, since Claude Code runs it from source.

Made by [Kirill Bush](https://in-buro.com).
