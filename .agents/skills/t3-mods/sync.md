# Upstream sync

Rebase `mods` onto the release the installed desktop app runs, so the frontend matches its bundled server and bridge.

1. Read the installed version: `cat /mnt/c/Users/arnab/.t3/userdata/desktop-last-started-version` from WSL, `C:\Users\arnab\.t3\userdata\desktop-last-started-version` from Windows. The file has no trailing newline.
2. `git fetch upstream --tags`. The tag is `v<version>`, for example `v0.1.17-nightly.20261212.6120`. No such tag means a local or preview build: stop and tell Arnab.
3. Note the current head for review and rollback: `git rev-parse mods`. Commit or stash any uncommitted work.
4. `git rebase v<version>`. On each conflict, keep the mod's intent from its MODS.md entry and adopt upstream's new APIs. Record every conflict you resolve.
5. `vp i`, then `vp run check` on every file listed in MODS.md and `vp test run` on every mod's tests.
6. Verify every mod in MODS.md with `test-t3-app`, as in SKILL.md.
7. If any conflict needed resolving, review with the `code-review` skill against `v<version>`.
8. `git push --force-with-lease origin mods`.
9. Ship to Windows ([ship-windows.md](ship-windows.md)), then report the new tag and each conflict you resolved.
