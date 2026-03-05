#!/usr/bin/env bash
set -euo pipefail

EMPOWEROS_DIR="$(cd "$(dirname "$0")" && pwd)"
INSTALL_DIR="$HOME/.local/share/empoweros"
VERSION=$(cat "$EMPOWEROS_DIR/version" | tr -d '[:space:]')

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
PURPLE='\033[0;35m'
BOLD='\033[1m'
DIM='\033[2m'
NC='\033[0m'

banner() {
    echo -e "${CYAN}${BOLD}"
    echo "  ======================================="
    echo "         EmpowerOS v${VERSION}               "
    echo "   Terminal-First Dev Toolkit            "
    echo "  ======================================="
    echo -e "${NC}"
}

log() { echo -e "${GREEN}[empoweros]${NC} $1"; }
warn() { echo -e "${RED}[empoweros]${NC} $1"; }
info() { echo -e "${BLUE}[empoweros]${NC} $1"; }

# ── Parse arguments ──────────────────────
MODE="local"
while [[ $# -gt 0 ]]; do
    case "$1" in
        --server) MODE="server"; shift ;;
        --studio) MODE="studio"; shift ;;
        --help|-h)
            echo "Usage: ./install.sh [--server] [--studio]"
            echo ""
            echo "  (no flags)   Local dev tools (tmux/nvim/starship, CLI tools, theme)"
            echo "  --server     Dev tools + SSH + zram + firewall + services"
            echo "  --studio     Server + audio engine + voice AI + sample library"
            exit 0
            ;;
        *) shift ;;
    esac
done

# ── Install packages (cross-platform) ───
install_packages() {
    local pkg_mode="$1"
    local script="$EMPOWEROS_DIR/packages/platform.sh"

    if [ -x "$script" ]; then
        log "Installing packages ($pkg_mode mode)..."
        bash "$script" "$pkg_mode"
    else
        warn "Package installer not found. Install packages manually from packages/*.txt"
    fi
}

# ── Install configs ──────────────────────
install_configs() {
    log "Installing configs..."

    # tmux
    local tmux_dir="$HOME/.config/tmux"
    mkdir -p "$tmux_dir"
    if [ -f "$tmux_dir/tmux.conf" ] && [ ! -L "$tmux_dir/tmux.conf" ]; then
        info "Backing up existing tmux.conf"
        mv "$tmux_dir/tmux.conf" "$tmux_dir/tmux.conf.bak"
    fi
    ln -sf "$EMPOWEROS_DIR/config/tmux/tmux.conf" "$tmux_dir/tmux.conf"
    log "  Linked tmux.conf"

    # Neovim
    local nvim_dir="$HOME/.config/nvim"
    if [ -d "$nvim_dir" ] && [ ! -L "$nvim_dir" ]; then
        info "Backing up existing nvim config to nvim.bak"
        mv "$nvim_dir" "${nvim_dir}.bak"
    fi
    mkdir -p "$(dirname "$nvim_dir")"
    ln -sfn "$EMPOWEROS_DIR/config/nvim" "$nvim_dir"
    log "  Linked nvim"

    # Starship
    if [ -f "$HOME/.config/starship.toml" ] && [ ! -L "$HOME/.config/starship.toml" ]; then
        mv "$HOME/.config/starship.toml" "$HOME/.config/starship.toml.bak"
    fi
    ln -sf "$EMPOWEROS_DIR/config/starship.toml" "$HOME/.config/starship.toml"
    log "  Linked starship.toml"
}

# ── Install CLI tools ────────────────────
install_bin() {
    log "Installing CLI tools..."
    local bin_dir="$HOME/.local/bin"
    mkdir -p "$bin_dir"

    for tool in "$EMPOWEROS_DIR"/bin/empoweros-*; do
        [ -f "$tool" ] || continue
        local name
        name=$(basename "$tool")
        ln -sf "$tool" "$bin_dir/$name"
        chmod +x "$tool"
        log "  Linked $name"
    done

    if [[ ":$PATH:" != *":$bin_dir:"* ]]; then
        warn "$bin_dir is not in your PATH"
        info "Add to your shell profile: export PATH=\"\$HOME/.local/bin:\$PATH\""
    fi
}

# ── Install repo reference ───────────────
install_repo() {
    log "Installing EmpowerOS to $INSTALL_DIR..."
    mkdir -p "$INSTALL_DIR"
    ln -sfn "$EMPOWEROS_DIR" "$INSTALL_DIR/repo"
    echo "$VERSION" > "$INSTALL_DIR/version"
}

# ── Apply theme ──────────────────────────
apply_theme() {
    log "Applying default theme (empowerdark)..."
    if [ -x "$EMPOWEROS_DIR/themes/engine.sh" ]; then
        bash "$EMPOWEROS_DIR/themes/engine.sh" empowerdark
    else
        warn "Theme engine not found, skipping"
    fi
}

# ── Server setup ─────────────────────────
setup_server() {
    log "Setting up server mode..."
    if [ -x "$EMPOWEROS_DIR/bin/empoweros-server-setup" ]; then
        bash "$EMPOWEROS_DIR/bin/empoweros-server-setup" all
    else
        warn "Server setup script not found"
    fi
}

# ── Studio setup ─────────────────────────
setup_studio() {
    log "Setting up studio engine..."

    if ! command -v node &>/dev/null; then
        warn "Node.js not found. Installing..."
        if command -v brew &>/dev/null; then
            brew install node
        elif command -v apt-get &>/dev/null; then
            curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
            sudo apt-get install -y nodejs
        else
            warn "Install Node.js 20+ manually"
            return 1
        fi
    fi

    local studio_dir="$EMPOWEROS_DIR/studio"
    if [ -f "$studio_dir/package.json" ]; then
        log "Installing studio dependencies..."
        cd "$studio_dir" && npm install --production
        log "Studio dependencies installed"
    fi

    # Create user plugin directory
    mkdir -p "$HOME/.empoweros/studio/plugins"

    log "Studio engine ready!"
}

# ── Main ─────────────────────────────────
main() {
    banner

    echo -e "  ${BOLD}Install mode:${NC} $MODE"
    echo ""

    case "$MODE" in
        local)
            echo -e "${BOLD}This will:${NC}"
            echo "  1. Install terminal packages (tmux, nvim, starship, fzf, ...)"
            echo "  2. Link configs to ~/.config/"
            echo "  3. Install empoweros-* CLI tools"
            echo "  4. Apply the empowerdark theme"
            ;;
        server)
            echo -e "${BOLD}This will:${NC}"
            echo "  1. Install terminal + server packages"
            echo "  2. Link configs to ~/.config/"
            echo "  3. Install empoweros-* CLI tools"
            echo "  4. Harden SSH, set up firewall, zram, autostart"
            echo "  5. Apply the empowerdark theme"
            ;;
        studio)
            echo -e "${BOLD}This will:${NC}"
            echo "  1. Install terminal + server + audio packages"
            echo "  2. Link configs to ~/.config/"
            echo "  3. Install empoweros-* CLI tools"
            echo "  4. Harden SSH, set up firewall, zram, autostart"
            echo "  5. Install studio audio/voice engine + dependencies"
            echo "  6. Apply the empowerdark theme"
            ;;
    esac

    echo ""
    read -p "Continue? [y/N] " -n 1 -r
    echo ""

    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        log "Cancelled."
        exit 0
    fi

    echo ""

    # Install packages
    install_packages "$MODE"

    # Core install
    install_repo
    install_configs
    install_bin
    apply_theme

    # Server mode additions
    if [ "$MODE" = "server" ] || [ "$MODE" = "studio" ]; then
        echo ""
        setup_server
    fi

    # Studio mode additions
    if [ "$MODE" = "studio" ]; then
        echo ""
        setup_studio
    fi

    echo ""
    echo -e "${GREEN}${BOLD}EmpowerOS v${VERSION} installed successfully!${NC}"
    echo ""
    echo -e "  ${CYAN}Get Started:${NC}"
    echo "  - Run ${BOLD}empoweros-tutorial${NC} for an interactive walkthrough (earn 50 TOURS!)"
    echo "  - Run ${BOLD}empoweros-status${NC} to check your setup"
    echo ""
    echo -e "  ${CYAN}tmux:${NC}"
    echo "  - Run ${BOLD}tmux${NC} to start a session (prefix: Ctrl-a)"
    echo "  - ${BOLD}Ctrl-a + |${NC} horizontal split, ${BOLD}Ctrl-a + -${NC} vertical split"
    echo "  - ${BOLD}Ctrl-a + P${NC} AI Pair Mode, ${BOLD}Ctrl-a + R${NC} Radio"
    echo ""
    echo -e "  ${CYAN}CLI Tools:${NC}"
    echo "  - ${BOLD}empoweros-pair start${NC}      AI pair programming (nvim + claude)"
    echo "  - ${BOLD}empoweros-devnet start${NC}    Local Monad devnet"
    echo "  - ${BOLD}empoweros-deploy${NC}          Contract deploy TUI"
    echo "  - ${BOLD}empoweros-hub${NC}             EmpowerTours ecosystem hub"
    echo "  - ${BOLD}empoweros-radio play${NC}      Live radio"
    echo ""

    if [ "$MODE" = "server" ] || [ "$MODE" = "studio" ]; then
        echo -e "  ${CYAN}Server:${NC}"
        echo "  - ${BOLD}empoweros-connect${NC}         SSH + tmux auto-attach"
        echo "  - ${BOLD}empoweros-tunnel setup${NC}    Cloudflare Tunnel"
        echo "  - ${BOLD}empoweros-services status${NC} Manage background services"
        echo ""
    fi

    if [ "$MODE" = "studio" ]; then
        echo -e "  ${CYAN}Studio:${NC}"
        echo "  - ${BOLD}empoweros-studio start${NC}   Start audio/voice engine"
        echo "  - ${BOLD}empoweros-plugin list${NC}    Browse studio plugins"
        echo ""
    fi
}

main "$@"
