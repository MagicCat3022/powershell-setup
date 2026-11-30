@~/.claude/CLAUDE.md

## Decision questions in omp

These rules add to "Number decision questions" in the imported file.

- **Chat question by default.** Ask a `Q<n>` question in the chat reply and end the turn. Ending
  the turn gives the advisor a chance to review the question before you act on the user's
  answer. A slow review can still arrive later, so weigh a late note against the work already
  done.
- **The `ask` tool for a settled choice only.** Use a form when every option is already checked
  and the advisor is unlikely to change it: save or revert, confirm a delete, pick one of known
  values. An open form cannot change, and the advisor's `nit` and `concern` notes arrive only
  after the user submits it.
- **Number every form.** Put the next `Q<n>` in the form's legend, so chat questions and forms
  share one sequence.
