# Ship to Windows

Arnab's desktop app runs on Windows and loads `C:\Users\arnab\Projects\t3code\apps\web\dist` as its Custom frontend. From WSL, run each command through `powershell.exe -NoProfile -Command "..."`. `vp` and `git` are on the Windows PATH.

1. Push first: Windows builds from `origin/mods`.
2. If `C:\Users\arnab\Projects\t3code` is missing: `git clone git@github.com:zytact/t3code.git C:\Users\arnab\Projects\t3code`, then `git remote add upstream https://github.com/pingdotgg/t3code.git`.
3. In that clone: `git fetch origin`, `git checkout mods`, `git reset --hard origin/mods`. This clone holds no work of its own; check `git status` first and stop if it shows local changes.
4. `vp i`, then `vp run --filter @t3tools/web build`.
5. Done when `apps\web\dist\index.html` has a fresh timestamp. The desktop app watches the folder and reloads on its own. Tell Arnab it shipped, and to reload (`Ctrl+Shift+R`) if the window did not refresh.

First-time setup, or recovery: View → Use Custom Frontend… → Browse… → the `dist` folder → Trust and Use. View → Restore Bundled Frontend (also in the `mod+k` palette) returns to the bundled UI if a build breaks.
