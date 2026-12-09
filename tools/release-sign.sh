#!/bin/bash
# Signs a release's update.json (docs/RELEASING.md). For the owner's computer only: the PRIVATE key never goes to GitHub, into this
# repository or into a log, and the workflow that builds the draft never has it and never signs.
#
#   bash tools/release-sign.sh FOLDER --commit SHA [--key PATH]
#     FOLDER holds the DRAFT's update.json and ts2068-lab-N.tar.gz (downloaded). SHA is the full name of the commit the draft was
#     built from. PATH is the private key (default ~/.config/ts2068/signing/main; ~/.config/ts2068/signing/spare is the spare).
#     It writes FOLDER/local/ (the files it built itself) and FOLDER/local/update.json.sig.
# GitHub's build is not trusted: this script builds the same files here, from that commit (tools/release-assets.mjs --commit), and
# refuses to sign unless its tarball has the very SHA-256 the draft's update.json names (and its update.json is the draft's, byte for
# byte). What it signs is its own update.json. It also runs the helper's own checks on the files (update.json as the updater reads it,
# the archive as `unpack_archive` accepts it, VERSION saying `release N`), and verifies the signature against pi/system/update-keys,
# the keys the cards have, not against the key's own .pub. It prints names and the result only.
#   --keys FILE   tests only: another list of trusted keys than pi/system/update-keys
set -euo pipefail
NAMESPACE=ts2068-update
HERE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
REPO=$(dirname -- "$HERE")
HELPER=$REPO/pi/system/helper
KEYS=$REPO/pi/system/update-keys
stop() { echo "STOP: $*" >&2; exit 1; }
FOLDER='' COMMIT='' KEY="$HOME/.config/ts2068/signing/main"
while [ $# -gt 0 ]; do
  case $1 in
    --key) [ $# -ge 2 ] || stop "--key needs a path"; KEY=$2; shift ;;
    --keys) [ $# -ge 2 ] || stop "--keys needs a path"; KEYS=$2; shift ;;
    --commit) [ $# -ge 2 ] || stop "--commit needs a commit name"; COMMIT=$2; shift ;;
    -*) stop "I do not know \"$1\"" ;;
    *) [ -z "$FOLDER" ] || stop "one folder only"; FOLDER=$1 ;;
  esac
  shift
done
[ -n "$FOLDER" ] && [ -n "$COMMIT" ] || stop "use: bash tools/release-sign.sh FOLDER --commit SHA [--key PATH]"
[[ $COMMIT =~ ^[0-9a-f]{40}$ ]] || stop "--commit is the full 40-digit name of the commit the draft was built from"
[ -d "$FOLDER" ] && [ ! -L "$FOLDER" ] || stop "$FOLDER is not a folder"
JSON=$FOLDER/update.json
[ -f "$JSON" ] && [ ! -L "$JSON" ] || stop "no update.json in $FOLDER"
[ -f "$KEY" ] || stop "no key at $KEY"
[ -f "$KEYS" ] || stop "no list of trusted keys at $KEYS"
[ -f "$HELPER" ] || stop "no helper at $HELPER"
for tool in ssh-keygen python3 node git tar gzip; do command -v "$tool" > /dev/null || stop "$tool is not installed"; done
[ "$(stat -c %s -- "$JSON")" -le 4096 ] || stop "update.json is over 4096 bytes: the updater would refuse it"

# The helper's own code is loaded (never run as a service) and used for the checks, so that what is signed is what it accepts.
# "update.json FILE" prints number, size, SHA-256 and the notes; "archive TARBALL NUMBER" unpacks it as the helper does.
checks() {
  python3 -I - "$@" <<'PY'
import importlib.machinery, importlib.util, json, os, sys, tempfile
loader = importlib.machinery.SourceFileLoader('ts2068_helper', os.environ['TS2068_HELPER'])
helper = importlib.util.module_from_spec(importlib.util.spec_from_loader('ts2068_helper', loader))
loader.exec_module(helper)
try:
    if sys.argv[1] == 'update.json':
        raw = open(sys.argv[2], 'rb').read()
        info = helper.parse_update(raw)
        print(info['number'], info['size'], info['sha256'])
        print(json.loads(raw)['notes'])
    else:
        number = int(sys.argv[3])
        with tempfile.TemporaryDirectory() as folder:
            helper.unpack_archive(sys.argv[2], os.path.join(folder, 'tree'), number)
except helper.Refused as refused:
    sys.exit('the updater would refuse it: ' + refused.why)
PY
}
export TS2068_HELPER=$HELPER

# 1. The draft's update.json, and the draft's tarball against it.
{ read -r NUMBER SIZE SHA; IFS= read -r NOTES; } < <(checks update.json "$JSON") || stop "the draft's update.json is not what the updater reads"
DRAFT_TAR=$FOLDER/ts2068-lab-$NUMBER.tar.gz
[ -f "$DRAFT_TAR" ] && [ ! -L "$DRAFT_TAR" ] || stop "no $(basename "$DRAFT_TAR") beside update.json"
[ "$(stat -c %s -- "$DRAFT_TAR")" = "$SIZE" ] || stop "the draft tarball's size is not the size update.json names"
[ "$(sha256sum -- "$DRAFT_TAR" | cut -d' ' -f1)" = "$SHA" ] || stop "the draft tarball's SHA-256 is not the one update.json names"

# 2. The same files, built here from the commit. GitHub's bytes are not signed unchecked.
LOCAL=$FOLDER/local
[ ! -e "$LOCAL" ] || stop "$LOCAL is there already: remove it (it is made by this script)"
mkdir -- "$LOCAL"
node "$HERE/release-assets.mjs" --release "$NUMBER" --out "$LOCAL" --notes "$NOTES" --commit "$COMMIT" > /dev/null || stop "could not build the release files from commit $COMMIT"
MINE=$LOCAL/ts2068-lab-$NUMBER.tar.gz
[ "$(sha256sum -- "$MINE" | cut -d' ' -f1)" = "$SHA" ] || stop "the tarball built here from $COMMIT is NOT the draft's (SHA-256 differs): nothing was signed. Do not publish this draft."
cmp -s -- "$LOCAL/update.json" "$JSON" || stop "the update.json built here is not the draft's (the notes, number or size differ): nothing was signed"

# 3. What the helper would do with these files.
TO_SIGN=$LOCAL/update.json
checks update.json "$TO_SIGN" > /dev/null || stop "update.json is not what the updater reads"
checks archive "$MINE" "$NUMBER" || stop "the tarball is not one the updater unpacks"

# 4. Sign what was built here, and check the signature against the keys the cards have.
rm -f -- "$TO_SIGN.sig"
ssh-keygen -q -Y sign -n "$NAMESPACE" -f "$KEY" "$TO_SIGN" > /dev/null || stop "signing failed"
[ -f "$TO_SIGN.sig" ] || stop "no signature was made"
if ! ssh-keygen -Y verify -f "$KEYS" -I "$NAMESPACE" -n "$NAMESPACE" -s "$TO_SIGN.sig" < "$TO_SIGN" > /dev/null 2>&1; then
  rm -f -- "$TO_SIGN.sig"
  stop "the signature does not verify against $KEYS (the keys the cards trust): is this the right key? The signature was removed."
fi
echo "signed release $NUMBER: $TO_SIGN.sig (checked against $(basename -- "$KEYS"), the cards' keys; built from commit ${COMMIT:0:12})"
