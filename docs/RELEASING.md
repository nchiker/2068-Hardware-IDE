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
3. **Rebuild, check and sign** (on the owner's computer), after the owner's word "publish". GitHub's files are **not signed
   unchecked**: the script builds the same files here from the draft's commit and signs only if the SHA-256 is the draft's.
   ```
   TAG=card-...; DIR=/tmp/release-N; mkdir "$DIR"
   gh release download "$TAG" --dir "$DIR" --pattern update.json --pattern 'ts2068-lab-*.tar.gz'
   COMMIT=...        # the 40-digit commit in the draft's notes ("Commit: ...")
   git fetch origin  # the commit must be in this repository
   bash tools/release-sign.sh "$DIR" --commit "$COMMIT"    # default key ~/.config/ts2068/signing/main; --key PATH for the spare
   gh release upload "$TAG" "$DIR/local/update.json.sig"
   ```
   The script (1) reads the draft's `update.json` with the helper's own parser and checks the draft tarball against its size and
   SHA-256; (2) builds `ts2068-lab-N.tar.gz` and `update.json` into `$DIR/local/` with `tools/release-assets.mjs --commit`, the same
   bytes for the same commit (tar with `--mode=u=rwX,go=rX`, names sorted, time and owner fixed, `LC_ALL=C`, `gzip -n`; the tests
   build twice, also under umask 077 and from a named commit, and compare the bytes); (3) **refuses to sign unless that SHA-256 is
   the draft's** ("NOT the draft's": do not publish that draft) and its `update.json` is the draft's, byte for byte; (4) runs the
   helper's `unpack_archive` on the tarball (names, types, limits, `index.html`, and `VERSION` saying `release N`); (5) signs
   **its own** `update.json` with `ssh-keygen -Y sign -n ts2068-update`; (6) verifies the signature against
   `pi/system/update-keys`, the list the cards have, not against the key's own `.pub` (a wrong key leaves no signature). It prints
   names only. Because the bytes are the draft's, uploading only `local/update.json.sig` is enough.
   *How a draft is found by tag is **unverified** (`gh` was not run when this was written):* `gh release download TAG` and
   `gh release upload TAG` are expected to find a draft by its tag name (gh lists releases, drafts included, when the tag has no
   published release), and the commit may be read with `gh release view TAG --json targetCommitish`; the workflow makes the draft
   with `--target "$GITHUB_SHA"` and prints the commit in the draft's notes. If a command says "release not found", look at the
   draft in the browser (Releases page, "Draft") and download or upload the files there; the `.sig` file name must be exactly
   `update.json.sig`. Try it once on a throw-away draft before the first real release, and correct this note.
4. **Publish** the draft ("latest", not a pre-release: the updater reads `releases/latest`). Then, on the spare card, press Check and
   Install once.
5. A number is never used twice. A release that must be taken back is replaced by a higher number. Each card keeps a **floor**
   (`app/state.json`): the highest release number it has ever installed. No number at or below it is installed again, not even after
   "Factory version", and a number marked failed on that card is refused too. So a signed old release cannot be put back on a card
   that has seen a newer one.
6. **Keys cannot be revoked.** The two public keys are in the system image (`pi/system/update-keys`); a card trusts them until it is
   written again. If a private key leaks, every release signed with it stays valid for the cards that trust it, and the only cure is a
   new image with new keys (the spare key exists so that one loss can be survived, not to replace a leaked key on cards in the field).

If `update.json.sig` is missing or wrong, cards say "not signed by us" or "no update published"; nothing is installed.
