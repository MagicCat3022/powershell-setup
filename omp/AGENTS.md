@~/.claude/CLAUDE.md

## Decision questions in omp

These rules add to "Number decision questions" in the imported file.

- **The `question` tool for every decision question.** Open each `Q<n>` with the `question`
  tool: the short question, the options with the recommended one marked, the ticket key when
  the work has one, and a markdown context that says what the question is, why you ask it, what
  it blocks, and why you recommend the option. The tool gives the number. End the chat reply
  with the ready line the tool returns, `Q<n> (<KEY>): <short question>`, one per question, and
  end the turn. The user sees a count of this session's open questions below the prompt and
  opens them with `/questions` or Alt+Q. Each session sees only its own questions and those of its parent
  sessions (a rewind, `/branch`, or fork). Ending the turn gives the advisor a chance to review
  the question before you act on the user's answer. A slow review can still arrive later, so
  weigh a late note against the work already done. When the tool is not loaded, ask in chat and
  give the full context there.
- **Answers.** An answer from `/questions` arrives as a message that starts `Answer to Q<n>`,
  with the picked option and the user's words verbatim. Quote those words when you record the
  answer. When the user answers in chat instead, close the question with status `answered` and
  the user's exact words. At session start, call the tool with action `list`. Treat an answer
  marked `(not delivered yet)` as the user's answer and quote its words.
- **Changes.** When a question changes before the user answers, call `update` with a one-line
  `change` note; the number stays. When a question no longer applies, close it with status
  `withdrawn` and the reason.
- **The `ask` tool for a settled choice only.** Use a form when every option is already checked
  and the advisor is unlikely to change it: save or revert, confirm a delete, pick one of known
  values. An open form cannot change, and the advisor's `nit` and `concern` notes arrive only
  after the user submits it.
- **Number every form.** Open the question with the `question` tool first, put its `Q<n>` in the
  form's legend, and close it with the form's answer, so the tool, chat, and forms share one
  sequence.
- **Main session only.** Subagents cannot use the tool. A subagent puts its question to its
  parent, and the main session opens it.
