#!/bin/sh
# 把 dsh-niuma-timer 装进某个 DSH profile（默认 desktop）。
# 用法: sh scripts/install.sh [profile]   # profile 省略时为 desktop
# 幂等：重复执行不会重复加 bundles 行。
set -e

PKG_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
PROFILE=${1:-desktop}
case "$PROFILE" in
  .|..|-*|*[!abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-]*)
    echo "无效的 profile 名称。请使用英文字母、数字、点、下划线或连字符。" >&2
    exit 1
    ;;
esac
DSH_HOME=${DSH_HOME:-"$HOME/.dsh"}
PROFILE_DIR="$DSH_HOME/profiles/$PROFILE"
CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"

if [ ! -d "$PROFILE_DIR" ]; then
  echo "找不到 profile 目录: $PROFILE_DIR" >&2
  exit 1
fi
if [ ! -x "$CLI" ]; then
  CLI=$(command -v dsh || true)
fi
if [ -z "$CLI" ]; then
  echo "找不到 dsh CLI，请改用 DSH 内的插件管理面板安装本目录。" >&2
  exit 1
fi

# DSH serializes installation and reconciles the bundle list.
"$CLI" plugin --profile "$PROFILE" add "$PKG_DIR"
