---

title: Changelog
description: What changed in each Wrangl release.
---

# Changelog

Releases are listed on [GitHub](https://github.com/wrangl-dev/wrangl/releases) with their files.

## 0.2.2 (2026-11-29)

- **Agents:** agents that run through `npx` or `uvx` (Codex and others) now start when Wrangl is opened from the Dock or Finder. Wrangl reads your shell's PATH, so Node from nvm, Homebrew or `~/.local/bin` is found.
- **Sign-in:** signing in to Claude Agent through its login screen no longer fails with "Unsupported authentication method", and the message you sent before signing in goes out again on its own.
- **Install page:** explains the one-time "Open Anyway" step for macOS.

## 0.2.1 (2026-11-29)

- **macOS:** the app is signed as a whole, so a downloaded copy no longer opens as "damaged". macOS still asks once in Privacy & Security until the app is notarized.
- **Agents:** picking an agent starts it right away, so it installs and asks you to sign in before your first message. You can still switch agents until you send one.
- **Downloads:** the website links straight to the installer for your system.

## 0.2.0 (2026-11-27)

The first release of the new, rewritten Wrangl.

- **Agents:** every agent in the ACP Registry, installed on demand, with sign-in in the chat.
- **Chat:** streaming Markdown answers, thinking, tool calls, plans and approval cards; stop a turn at any time.
- **Projects:** chats and terminals per project folder; chats keep running in the background.
- **Terminals:** tabs under the chat, toggled with Ctrl+`.
- **Chain tools:** status, token checks, balances, transactions, new pools and raw calls on Robinhood Chain, with public RPC fallbacks.
- **Settings:** your own RPC, tested before saving, and an optional CoinGecko key.
- **Wallet:** watch-only. Agents propose transactions; you sign them in your own wallet after a simulation.
- **Swaps:** KyberSwap quotes and swaps with exact-amount approvals and 0.5% default slippage.
- **Updates:** signed releases installed from the status bar.
