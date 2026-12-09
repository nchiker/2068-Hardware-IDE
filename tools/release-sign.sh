#!/bin/bash
# Signs a release's update.json (docs/RELEASING.md). For the owner's computer only: the PRIVATE key never goes to GitHub, into this
# repository or into a log, and the workflow that builds the draft never has it and never signs.
#
#   bash tools/release-sign.sh FOLDER [--key PATH]
#     FOLDER holds update.json and ts2068-lab-N.tar.gz (a draft release's files, downloaded). PATH is the private key (default
#     ~/.config/ts2068/signing/main; ~/.config/ts2068/signing/spare is the spare). It writes FOLDER/update.json.sig.
# Before signing it checks that update.json is what the updater accepts and that the tarball beside it has the size and SHA-256 it
# names; after, that the signature passes `ssh-keygen -Y verify` for the key's own public half. It prints names and the result only.
set -euo pipefail
NAMESPACE=ts2068-update
stop() { echo "STOP: $*" >&2; exit 1; }
FOLDER='' KEY="$HOME/.config/ts2068/signing/main"
while [ $# -gt 0 ]; do
  case $1 in
    --key) [ $# -ge 2 ] || stop "--key needs a path"; KEY=$2; shift ;;
    -*) stop "I do not know \"$1\"" ;;
    *) [ -z "$FOLDER" ] || stop "one folder only"; FOLDER=$1 ;;
  esac
  shift
done
[ -n "$FOLDER" ] || stop "use: bash tools/release-sign.sh FOLDER [--key PATH]"
[ -d "$FOLDER" ] && [ ! -L "$FOLDER" ] || stop "$FOLDER is not a folder"
JSON=$FOLDER/update.json
[ -f "$JSON" ] && [ ! -L "$JSON" ] || stop "no update.json in $FOLDER"
[ -f "$KEY" ] || stop "no key at $KEY"
[ -f "$KEY.pub" ] || stop "no public half at $KEY.pub (it is needed to check the signature)"
command -v ssh-keygen > /dev/null || stop "ssh-keygen is not installed"
[ "$(stat -c %s -- "$JSON")" -le 4096 ] || stop "update.json is over 4096 bytes: the updater would refuse it"
# What the updater would read: the fields and their kinds (the helper checks them again).
read -r NUMBER SIZE SHA SYSTEM < <(python3 -I - "$JSON" <<'PY'
import json, re, sys
d = json.load(open(sys.argv[1]))
n, s, h, y, t = (d.get(k) for k in ('number', 'size', 'sha256', 'system', 'notes'))
ok = all(type(v) is int for v in (n, s, y)) and 1 <= n <= 999999 and 1 <= s <= 32 * 1024 * 1024 and 0 <= y <= 1000 and isinstance(h, str) and re.fullmatch('[0-9a-f]{64}', h) and isinstance(t, str)
if not ok:
    sys.exit('update.json is not what the updater reads')
print(n, s, h, y)
PY
) || stop "update.json is not what the updater reads"
TARBALL=$FOLDER/ts2068-lab-$NUMBER.tar.gz
[ -f "$TARBALL" ] && [ ! -L "$TARBALL" ] || stop "no $(basename "$TARBALL") beside update.json"
[ "$(stat -c %s -- "$TARBALL")" = "$SIZE" ] || stop "the tarball's size is not the size update.json names"
[ "$(sha256sum -- "$TARBALL" | cut -d' ' -f1)" = "$SHA" ] || stop "the tarball's SHA-256 is not the one update.json names"
rm -f -- "$JSON.sig"
ssh-keygen -q -Y sign -n "$NAMESPACE" -f "$KEY" "$JSON" > /dev/null || stop "signing failed"
[ -f "$JSON.sig" ] || stop "no signature was made"
# Checked against the key's public half alone.
TEMP=$(mktemp -d)
trap 'rm -rf -- "$TEMP"' EXIT
printf '%s namespaces="%s" %s\n' "$NAMESPACE" "$NAMESPACE" "$(cut -d' ' -f1,2 -- "$KEY.pub")" > "$TEMP/signers"
ssh-keygen -Y verify -f "$TEMP/signers" -I "$NAMESPACE" -n "$NAMESPACE" -s "$JSON.sig" < "$JSON" > /dev/null || stop "the signature does not verify"
echo "signed release $NUMBER: $JSON.sig (checked against $(basename -- "$KEY").pub)"
