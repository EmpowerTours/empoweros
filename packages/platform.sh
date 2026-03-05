#!/usr/bin/env bash
set -euo pipefail

# ╔═══════════════════════════════════════╗
# ║  EmpowerOS Cross-Platform Installer   ║
# ║  apt / brew / pacman / dnf            ║
# ╚═══════════════════════════════════════╝

GREEN='\033[0;32m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

log() { echo -e "${GREEN}[packages]${NC} $1"; }
warn() { echo -e "${RED}[packages]${NC} $1"; }
info() { echo -e "${BLUE}[packages]${NC} $1"; }

PACKAGES_DIR="$(cd "$(dirname "$0")" && pwd)"

# ── Detect platform ──────────────────────
detect_platform() {
    if [[ "$OSTYPE" == "darwin"* ]]; then
        echo "brew"
        return
    fi
    if [ -f /etc/os-release ]; then
        . /etc/os-release
        case "$ID" in
            arch|endeavouros|manjaro) echo "pacman" ;;
            fedora) echo "dnf" ;;
            ubuntu|pop|linuxmint|zorin|debian) echo "apt" ;;
            *) echo "unknown" ;;
        esac
    else
        echo "unknown"
    fi
}

# ── Package name mappings ────────────────
# Maps canonical (apt) names to platform-specific names
map_package() {
    local pkg="$1"
    local platform="$2"

    case "$platform" in
        brew)
            case "$pkg" in
                fd-find) echo "fd" ;;
                fonts-jetbrains-mono) echo "font-jetbrains-mono-nerd-font" ;;
                bash-completion) echo "bash-completion@2" ;;
                python3) echo "python@3" ;;
                python3-pip) echo "" ;; # pip included with brew python
                python3-venv) echo "" ;;
                openssh-server) echo "" ;; # macOS has built-in SSH
                ufw) echo "" ;; # macOS uses pf
                fail2ban) echo "" ;;
                zram-tools) echo "" ;; # not applicable on macOS
                supervisor) echo "" ;;
                iotop) echo "" ;;
                nethogs) echo "" ;;
                nodejs) echo "node" ;;
                libsox-fmt-all) echo "" ;;
                portaudio19-dev) echo "portaudio" ;;
                libasound2-dev) echo "" ;; # not applicable on macOS
                *) echo "$pkg" ;;
            esac
            ;;
        pacman)
            case "$pkg" in
                fd-find) echo "fd" ;;
                fonts-jetbrains-mono) echo "ttf-jetbrains-mono-nerd" ;;
                python3) echo "python" ;;
                python3-pip) echo "python-pip" ;;
                python3-venv) echo "" ;; # included with python on Arch
                openssh-server) echo "openssh" ;;
                zram-tools) echo "zram-generator" ;;
                supervisor) echo "supervisor" ;;
                nodejs) echo "nodejs" ;;
                libsox-fmt-all) echo "" ;;
                portaudio19-dev) echo "portaudio" ;;
                libasound2-dev) echo "alsa-lib" ;;
                *) echo "$pkg" ;;
            esac
            ;;
        dnf)
            case "$pkg" in
                fd-find) echo "fd-find" ;;
                fonts-jetbrains-mono) echo "jetbrains-mono-fonts" ;;
                python3-pip) echo "python3-pip" ;;
                python3-venv) echo "python3-virtualenv" ;;
                openssh-server) echo "openssh-server" ;;
                zram-tools) echo "zram-generator" ;;
                nodejs) echo "nodejs" ;;
                libsox-fmt-all) echo "" ;;
                portaudio19-dev) echo "portaudio-devel" ;;
                libasound2-dev) echo "alsa-lib-devel" ;;
                *) echo "$pkg" ;;
            esac
            ;;
        apt)
            echo "$pkg"  # canonical names are apt names
            ;;
    esac
}

# ── Install packages from a list file ────
install_packages() {
    local list_file="$1"
    local platform="$2"

    if [ ! -f "$list_file" ]; then
        warn "Package list not found: $list_file"
        return 1
    fi

    local packages=()
    while IFS= read -r line; do
        # Skip comments and empty lines
        [[ "$line" =~ ^[[:space:]]*# ]] && continue
        [[ -z "${line// }" ]] && continue
        local pkg
        pkg=$(echo "$line" | xargs)  # trim whitespace
        local mapped
        mapped=$(map_package "$pkg" "$platform")
        [ -n "$mapped" ] && packages+=("$mapped")
    done < "$list_file"

    if [ ${#packages[@]} -eq 0 ]; then
        info "No packages to install from $(basename "$list_file")"
        return 0
    fi

    log "Installing ${#packages[@]} packages from $(basename "$list_file")..."

    case "$platform" in
        apt)
            sudo apt-get update -qq
            sudo apt-get install -y "${packages[@]}"
            ;;
        brew)
            # Install casks for fonts
            local casks=()
            local formulae=()
            for pkg in "${packages[@]}"; do
                if [[ "$pkg" == font-* ]]; then
                    casks+=("$pkg")
                else
                    formulae+=("$pkg")
                fi
            done
            [ ${#formulae[@]} -gt 0 ] && brew install "${formulae[@]}" 2>/dev/null || true
            if [ ${#casks[@]} -gt 0 ]; then
                brew tap homebrew/cask-fonts 2>/dev/null || true
                brew install --cask "${casks[@]}" 2>/dev/null || true
            fi
            ;;
        pacman)
            sudo pacman -Sy --noconfirm --needed "${packages[@]}"
            ;;
        dnf)
            sudo dnf install -y "${packages[@]}"
            ;;
    esac
}

# ── Main ─────────────────────────────────
main() {
    local mode="${1:-core}"
    local platform
    platform=$(detect_platform)

    if [ "$platform" = "unknown" ]; then
        warn "Unknown platform. Install packages manually from packages/*.txt"
        exit 1
    fi

    log "Detected platform: $platform"

    case "$mode" in
        core)
            install_packages "$PACKAGES_DIR/core.txt" "$platform"
            ;;
        server)
            install_packages "$PACKAGES_DIR/core.txt" "$platform"
            install_packages "$PACKAGES_DIR/server.txt" "$platform"
            ;;
        studio)
            install_packages "$PACKAGES_DIR/core.txt" "$platform"
            install_packages "$PACKAGES_DIR/server.txt" "$platform"
            install_packages "$PACKAGES_DIR/studio.txt" "$platform"
            ;;
        *)
            echo "Usage: platform.sh <core|server|studio>"
            exit 1
            ;;
    esac

    log "Package installation complete!"
}

main "$@"
