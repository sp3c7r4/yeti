#!/bin/sh
# Installs the latest Yeti release to ~/.local/bin/yeti, without root.
set -eu

fail() {
  echo "yeti: $1" >&2
  exit 1
}

# Continues after a broken connection, and gives up after three tries in a row that bring nothing.
download() {
  size=0
  tries=0
  until curl -fsL --proto '=https' --connect-timeout 20 --speed-limit 1 --speed-time 30 -C - -o "$2" "$1"; do
    now=$(cat "$2" 2>/dev/null | wc -c)
    if [ "$now" -gt "$size" ]; then
      size=$now
      tries=0
      echo "The connection broke. Continuing after $((size / 1000000)).$((size / 100000 % 10)) MB"
    else
      tries=$((tries + 1))
      [ "$tries" -lt 3 ] || return 1
    fi
    sleep 1
  done
}

# Everything runs inside main, called on the last line, so a cut-off download of this script does nothing.
main() {
  [ "$(uname -s)" = Linux ] || fail "Yeti runs on Linux only. On Windows, run this inside WSL."
  case "$(uname -m)" in
    x86_64 | amd64) cpu=x64 ;;
    aarch64 | arm64) cpu=arm64 ;;
    *) fail "There is no ready-made Yeti for this processor ($(uname -m)). x64 and ARM64 are supported." ;;
  esac
  getconf GNU_LIBC_VERSION >/dev/null 2>&1 || fail "Yeti needs a Linux with glibc, such as Debian, Ubuntu or Fedora. Alpine is not supported."
  # Raspberry Pi OS can be a 32-bit system on a 64-bit kernel.
  [ "$(getconf LONG_BIT)" = 64 ] || fail "Yeti needs a 64-bit system. This one is 32-bit."

  file="yeti-linux-$cpu.tar.gz"
  url="https://github.com/sp3c7r4/yeti/releases/latest/download"
  bin="$HOME/.local/bin"
  [ ! -d "$bin/yeti" ] || fail "$bin/yeti is a folder. Move it, then try again."
  mkdir -p "$bin"
  # Next to the target, so the last step is a single rename that also works while Yeti is running.
  tmp=$(mktemp -d "$bin/.yeti-install.XXXXXX")
  trap 'rm -rf "$tmp"' EXIT
  trap 'exit 1' HUP INT TERM

  echo "Downloading Yeti for Linux $cpu"
  for name in "$file" SHA256SUMS; do
    download "$url/$name" "$tmp/$name" || fail "Could not download $url/$name. Check your connection, then try again."
  done
  (cd "$tmp" && grep " $file\$" SHA256SUMS | sha256sum -c - >/dev/null 2>&1) || fail "The checksum of the download is wrong. Nothing was installed. Try again."
  # As root, tar would keep the owner from the build machine.
  tar --no-same-owner -xzf "$tmp/$file" -C "$tmp" yeti || fail "Could not unpack the download. Nothing was installed."
  version=$("$tmp/yeti" --version) || fail "The program does not run on this machine. Nothing was installed."
  mv -f "$tmp/yeti" "$bin/yeti"

  echo "Installed Yeti $version to $bin/yeti"
  case ":$PATH:" in
    *":$bin:"*) ;;
    *) echo "Open a new terminal. If yeti is still not found, add $bin to your PATH." ;;
  esac
}

main
