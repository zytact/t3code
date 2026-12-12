# New mod

1. **Spec.** Write a short spec outside the worktree: what the user sees, every entry point, the state it stores (key name), commands and default chords, and what happens with the mod's state empty. Check it against the rules in SKILL.md. Ask Arnab only for decisions the spec cannot settle.
2. **Branch point.** Record the base tag: `git describe --tags --abbrev=0 --match 'v*'`.
3. **Implement** it yourself in this thread, data layer first, then UI. Never use the Workflow tool, and don't start subagents beyond what the `code-review` skill runs.
4. **Verify** as in SKILL.md, walking every flow in the spec in the Browser panel.
5. **Review** with the `code-review` skill against the base tag, for at least four rounds. Fix confirmed findings after each round, re-run the checks, and start the next round on the updated diff. Stop after the fourth round only when a round finds nothing new.
6. **Register.** Add the mod to MODS.md: purpose, files (new and touched upstream), storage keys, commands and default chords.
7. **Commit** `feat(<mod>): ...`, then `git push origin mods`.
