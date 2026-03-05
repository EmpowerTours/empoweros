#!/usr/bin/env bash
set -euo pipefail

# ╔═══════════════════════════════════════╗
# ║      EmpowerOS Theme Engine           ║
# ║   tmux + starship theming             ║
# ╚═══════════════════════════════════════╝
#
# Usage: engine.sh <theme_name>
# Reads colors.toml from themes/<theme_name>/
# Processes .tpl templates and outputs final configs

EMPOWEROS_DIR="$(cd "$(dirname "$0")/.." && pwd)"
THEMES_DIR="$EMPOWEROS_DIR/themes"
TEMPLATES_DIR="$EMPOWEROS_DIR/templates"
CONFIG_DIR="$EMPOWEROS_DIR/config"

GREEN='\033[0;32m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

log() { echo -e "${GREEN}[theme]${NC} $1"; }
info() { echo -e "${BLUE}[theme]${NC} $1"; }
warn() { echo -e "${RED}[theme]${NC} $1"; }

if [ $# -lt 1 ]; then
    echo "Usage: $(basename "$0") <theme_name>"
    echo ""
    echo "Available themes:"
    for dir in "$THEMES_DIR"/*/; do
        [ -f "$dir/colors.toml" ] || continue
        echo "  - $(basename "$dir")"
    done
    exit 1
fi

THEME_NAME="$1"
THEME_DIR="$THEMES_DIR/$THEME_NAME"
COLORS_FILE="$THEME_DIR/colors.toml"

if [ ! -f "$COLORS_FILE" ]; then
    warn "Theme not found: $THEME_NAME"
    exit 1
fi

log "Applying theme: $THEME_NAME"

# ── Parse colors.toml ────────────────────
declare -A COLORS

while IFS= read -r line; do
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ -z "${line// }" ]] && continue
    if [[ "$line" =~ ^([a-zA-Z_][a-zA-Z_0-9]*)[[:space:]]*=[[:space:]]*\"([^\"]+)\" ]]; then
        key="${BASH_REMATCH[1]}"
        value="${BASH_REMATCH[2]}"
        COLORS["$key"]="$value"
    fi
done < "$COLORS_FILE"

info "Loaded ${#COLORS[@]} colors"

# ── Process templates ────────────────────
process_template() {
    local tpl_file="$1"
    local content
    content=$(cat "$tpl_file")

    for key in "${!COLORS[@]}"; do
        local value="${COLORS[$key]}"
        content="${content//\{\{ ${key} \}\}/$value}"
    done

    echo "$content"
}

# Process each template
for tpl in "$TEMPLATES_DIR"/*.tpl; do
    [ -f "$tpl" ] || continue

    local_name=$(basename "$tpl" .tpl)
    log "  Processing $local_name"

    case "$local_name" in
        tmux.conf)
            mkdir -p "$CONFIG_DIR/tmux"
            process_template "$tpl" > "$CONFIG_DIR/tmux/theme.conf"
            ;;
        *)
            info "  Skipping unknown template: $local_name"
            ;;
    esac
done

# Save current theme name
echo "$THEME_NAME" > "$EMPOWEROS_DIR/.current_theme"

log "Theme '$THEME_NAME' applied successfully!"

# Reload tmux if running
if command -v tmux &>/dev/null && tmux list-sessions &>/dev/null 2>&1; then
    info "Reloading tmux..."
    tmux source-file "$HOME/.config/tmux/tmux.conf" 2>/dev/null || true
fi
