#!/usr/bin/env bash
set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
BOLD='\033[1m'
DIM='\033[2m'
NC='\033[0m'

INSTALL_DIR="$HOME/.local/share/empoweros"

log() { echo -e "${GREEN}[empoweros]${NC} $1"; }
warn() { echo -e "${RED}[empoweros]${NC} $1"; }
info() { echo -e "${BLUE}[empoweros]${NC} $1"; }

echo -e "${RED}${BOLD}"
echo "  ======================================="
echo "       EmpowerOS — Uninstaller           "
echo "  ======================================="
echo -e "${NC}"

echo -e "${BOLD}This will:${NC}"
echo "  1. Stop all EmpowerOS services"
echo "  2. Remove config symlinks (restoring backups if they exist)"
echo "  3. Remove CLI tools from ~/.local/bin/"
echo "  4. Remove $INSTALL_DIR"
echo ""
read -p "Continue? [y/N] " -n 1 -r
echo ""

if [[ ! $REPLY =~ ^[Yy]$ ]]; then
    log "Cancelled."
    exit 0
fi

# Stop services
if command -v empoweros-services &>/dev/null; then
    log "Stopping services..."
    empoweros-services stop 2>/dev/null || true
fi

if command -v empoweros-studio &>/dev/null; then
    empoweros-studio stop 2>/dev/null || true
fi

# Remove config symlinks and restore backups
# tmux
if [ -L "$HOME/.config/tmux/tmux.conf" ]; then
    rm "$HOME/.config/tmux/tmux.conf"
    log "Removed tmux.conf symlink"
    if [ -f "$HOME/.config/tmux/tmux.conf.bak" ]; then
        mv "$HOME/.config/tmux/tmux.conf.bak" "$HOME/.config/tmux/tmux.conf"
        info "Restored tmux.conf backup"
    fi
fi

# nvim
if [ -L "$HOME/.config/nvim" ]; then
    rm "$HOME/.config/nvim"
    log "Removed nvim symlink"
    if [ -d "$HOME/.config/nvim.bak" ]; then
        mv "$HOME/.config/nvim.bak" "$HOME/.config/nvim"
        info "Restored nvim backup"
    fi
fi

# Starship
if [ -L "$HOME/.config/starship.toml" ]; then
    rm "$HOME/.config/starship.toml"
    log "Removed starship.toml symlink"
    if [ -f "$HOME/.config/starship.toml.bak" ]; then
        mv "$HOME/.config/starship.toml.bak" "$HOME/.config/starship.toml"
        info "Restored starship.toml backup"
    fi
fi

# Remove CLI tools
for tool in "$HOME"/.local/bin/empoweros-*; do
    [ -L "$tool" ] || [ -f "$tool" ] || continue
    rm "$tool"
    log "Removed $(basename "$tool")"
done

# Remove install dir
if [ -d "$INSTALL_DIR" ]; then
    rm -rf "$INSTALL_DIR"
    log "Removed $INSTALL_DIR"
fi

echo ""
echo -e "${GREEN}${BOLD}EmpowerOS uninstalled.${NC}"
echo ""
echo -e "  ${DIM}User data preserved at ~/.empoweros/ (wallet, devnet, tutorial progress)${NC}"
echo -e "  ${DIM}Remove manually if desired: rm -rf ~/.empoweros${NC}"
echo ""

read -p "Also remove installed packages? [y/N] " -n 1 -r
echo ""
if [[ $REPLY =~ ^[Yy]$ ]]; then
    warn "Package removal is platform-specific."
    info "Review packages/core.txt and remove manually with your package manager."
fi
