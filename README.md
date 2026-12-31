# Nodo

All my games and apps in one place. Nodo installs them from their GitHub releases, keeps them up to date, opens them and counts how long you play.

![The library with Wickwarden selected](docs/home.png)

It also has the map of my portfolio, where every project is a node and the lines are real: one project uses, runs or reviews the other.

![The map of projects](docs/map.png)

## What it does

- **Eleven Unity games** on one screen, and the programs on another: tools (Telar, a desktop IDE, and Study Tutor) and AI demos (Grounded NPC, Dreamcart and Agent Arena).
- **Safe downloads.** Each file is checked against the SHA-256 that GitHub publishes. If the connection drops it carries on from the same byte, and a failed update leaves the old version in place, also when the PC goes off halfway.
- **Python without installing Python.** Study Tutor is set up with [uv](https://github.com/astral-sh/uv), inside the folder of Nodo.
- **Voice and assistants.** Nodo is an MCP server. [NEO](https://github.com/cxnieto/neo) or any MCP client can list, open and update the games. To install something they have to ask, and only a person can say yes, in the window.
- Mouse, keyboard or controller. Spanish and English. It works offline with what is already installed.

## Connect an assistant

Settings, "Copy MCP settings", and paste them in your client. There are four tools: `list_games`, `open_game`, `install_game` and `update_games`. Names can arrive as a microphone hears them: "wick warden" opens Wickwarden, and "chrome" opens nothing.

The channel is a named pipe with a random key that changes every time Nodo opens. No network port is used.

## Limits

- The games are for Windows. The app is not signed, so Windows shows a warning when you install it.
- It asks GitHub without an account, which allows 60 requests an hour. Opening Nodo uses 14, and fewer when nothing changed.
- Study Tutor comes from its main branch over HTTPS, pinned to one commit, but there is no published hash to compare with.
- Closing Nodo also closes Study Tutor. Games stay open, but the time after that is not counted.

## Develop

```bash
npm install
npm run dev
npm test          # rules, against a pretend GitHub that cuts, corrupts and tricks
npm run e2e       # the real app; REAL=1 also installs Moplight and Study Tutor from GitHub
npm run dist      # Windows installer in release/
```

`src/main/library.ts` has the rules, `src/main/agent.ts` the channel for assistants and `src/shared/games.ts` the list of games.
