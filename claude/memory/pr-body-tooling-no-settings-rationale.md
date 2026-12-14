---
name: pr-body-tooling-no-settings-rationale
description: "A PR that adds a dev tool says what the tool is and how to run it, then the spec changes; no bullets on config values or why they were chosen"
metadata:
  type: feedback
---

For a PR that adds a dev tool, such as a mutation tester, the description is: what the tool does
in plain words, the command and where its output goes, then the list of spec changes. No bullets
on version pins, plugins, timeouts or other config values, and no reason for them.

**Why:** the user cut a draft with those bullets as "too much over explaining on the settings.
We're giving info the reviewer does not need."

**How to apply:** keep config rationale in the ticket doc or memory. A reviewer who wants it
asks. This sharpens the "no justification" rule in the `pr-descriptions` skill.
