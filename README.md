# EmpowerOS v0.2.0

**Terminal-first dev toolkit for the EmpowerTours ecosystem.**

tmux-based, cross-platform (WSL/macOS/Linux), runs headless on a server or locally on your laptop. Includes an audio/voice AI engine that powers the EmpowerTours STUDIO hardware.

## Quick Start

### Local Dev Tools
```bash
git clone https://github.com/EmpowerTours/empoweros.git
cd empoweros
./install.sh
```
Installs tmux, Neovim, Starship, fzf, ripgrep, CLI tools, and the EmpowerOS theme.

### Server Mode
```bash
./install.sh --server
```
Everything above + SSH hardening, firewall (ufw), zram swap, systemd autostart. Designed for a Mac Mini / cloud VM running 24/7.

### Studio Mode
```bash
./install.sh --studio
```
Everything above + audio engine, voice AI server, karaoke engine, plugin system. Powers the STUDIO hardware device.

## Platform Support

| Platform | Status |
|----------|--------|
| Ubuntu / Debian | Full support |
| macOS (Homebrew) | Full support |
| Arch / Manjaro | Full support |
| Fedora | Full support |
| WSL2 | Full support |

## tmux Keybindings

EmpowerOS uses `Ctrl-a` as the tmux prefix (instead of the default `Ctrl-b`).

| Key | Action |
|-----|--------|
| `Ctrl-a + \|` | Horizontal split |
| `Ctrl-a + -` | Vertical split |
| `Ctrl-a + h/j/k/l` | Navigate panes (vim-style) |
| `Ctrl-a + H/J/K/L` | Resize panes |
| `Ctrl-a + c` | New window |
| `Ctrl-a + n/p` | Next/previous window |
| `Ctrl-a + P` | AI Pair Mode (nvim + claude) |
| `Ctrl-a + R` | Toggle radio |
| `Ctrl-a + D` | Devnet status |
| `Ctrl-a + S` | EmpowerOS status |
| `Ctrl-a + r` | Reload config |

## Server Mode

SSH into your server from any laptop and auto-attach to your EmpowerOS tmux session:

```bash
empoweros-connect user@server
```

Set up a Cloudflare Tunnel for public access:
```bash
empoweros-tunnel setup
empoweros-tunnel start
```

Manage all background services:
```bash
empoweros-services status
empoweros-services start devnet
empoweros-services stop radio
```

## Studio Mode

The studio engine is a set of WebSocket servers that power audio/voice AI:

```bash
empoweros-studio start    # Start all services
empoweros-studio status   # Check what's running
empoweros-studio logs voice-server  # Tail logs
```

Services:
- **Device API** (port 3000) — WebSocket for hardware devices
- **Voice Server** (port 3001) — Whisper STT + Claude AI + Edge-TTS
- **Audio Engine** (port 3002) — Synthesis, effects, sampling, DJ, sequencer
- **Karaoke Engine** (port 3003) — Demucs vocal isolation, lyrics sync, pitch scoring

### Plugins

Built-in effects: `reverb-hall`, `delay-ping-pong`, `lo-fi-dust`, `vinyl-crackle`, `sidechain-pump`

```bash
empoweros-plugin list           # List all plugins
empoweros-plugin create my-fx   # Create from template
empoweros-plugin install file.js
empoweros-plugin remove my-fx
```

## CLI Tools

| Command | Description |
|---------|-------------|
| `empoweros-status` | System health check |
| `empoweros-pair start` | AI pair programming (nvim + claude) |
| `empoweros-devnet start` | Local Monad mainnet fork |
| `empoweros-deploy` | Interactive contract deploy TUI |
| `empoweros-wallet set <addr>` | Wallet dashboard |
| `empoweros-hub` | EmpowerTours ecosystem hub |
| `empoweros-radio play` | Live radio stream |
| `empoweros-tutorial` | Interactive walkthrough (earn 50 TOURS) |
| `empoweros-theme <name>` | Switch themes (empowerdark / empowerlight) |
| `empoweros-keystore` | Encrypted wallet management |
| `empoweros-connect <host>` | SSH + tmux auto-attach |
| `empoweros-tunnel` | Cloudflare Tunnel management |
| `empoweros-services` | Service manager |
| `empoweros-server-setup` | Server hardening |
| `empoweros-studio` | Audio/voice engine control |
| `empoweros-plugin` | Plugin manager |
| `empoweros-ai-setup` | Install Claude Code, Ollama, aider |
| `empoweros-web3-setup` | Install Foundry, Node, Solidity LSP |
| `empoweros-update` | Update to latest version |

## Hardware

EmpowerOS STUDIO is a portable music production device that connects to this server. See [empowertours.xyz/studio](https://empowertours.xyz/studio) for more info.

## License

MIT
