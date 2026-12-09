# Releasing (for the owner and Claude, not for users)

An update is only accepted when `update.json` is signed with one of the two keys in the system image (`pi/system/update-keys`: main
and spare). The **private keys** are in `~/.config/ts2068/signing/` (`main`, `spare`). They never go to GitHub, into the repository,
into a chat or into a log; GitHub's workflow has no key and never signs. **A lost key means every card needs a new image**: keep a
copy off GitHub.

1. **Build the draft.** Actions tab, "card", Run workflow: `tag` (such as `card-2026-12-10`), `release` (a whole number, higher than
   the last published; first one 1), `notes` (one line, shown as text on the Update screen). It tests nothing more than
   `tests/pi-image.mjs`, and leaves a **draft** release with the image, `update.json` (number, size, SHA-256, system version needed,
   notes) and `ts2068-lab-N.tar.gz`. `update.json` is **not signed**.
2. **Try the draft on the spare card** (write the image, run `docs/PI_TRIAL_CHECKLIST.md`). Nothing is published before the owner says so.
3. **Sign** (on the owner's computer), after the owner's word "publish":
   ```
   mkdir /tmp/release-N && gh release download TAG --dir /tmp/release-N --pattern update.json --pattern 'ts2068-lab-*.tar.gz'
   bash tools/release-sign.sh /tmp/release-N            # default key ~/.config/ts2068/signing/main; --key PATH for the spare
   gh release upload TAG /tmp/release-N/update.json.sig
   ```
   The script checks that the tarball has the size and SHA-256 `update.json` names, signs with `ssh-keygen -Y sign -n ts2068-update`,
   and checks the signature against the key's public half. It prints names only.
4. **Publish** the draft ("latest", not a pre-release: the updater reads `releases/latest`). Then, on the spare card, press Check and
   Install once.
5. A number is never used twice. A release that must be taken back is replaced by a higher number.

If `update.json.sig` is missing or wrong, cards say "not signed by us" or "no update published"; nothing is installed.
