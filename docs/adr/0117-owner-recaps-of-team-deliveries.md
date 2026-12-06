# 0117. Personal recaps of completed team work

Status: Accepted

A standing style preference is appropriate for an update addressed to the owner. A team may also deliver machine-readable JSON or text intended for someone else. Applying the owner's preferred format to every terminal step confused those purposes. In a local CPU trial, Qwen2.5-3B-Instruct Q4_K_M added “Decision” and “Next” to the requested JSON and used the same headings in a letter.

A personal recap is a separate owner request over a completed team's terminal outputs. The ordinary chat tool and `/team recap ID` use the same implementation. The formatter sees source step identifiers, bounded output excerpts and one current reply-style value. It may choose the order, bullet list, numbered list or paragraphs and a short passage from each source. Validation requires one distinct item for every terminal step and a literal match to its own source. The host renders the step references. The default view uses the opening of each output. This also works with no suitable memory, no model or invalid output.

The recap has no tools and does not write to the team. It rereads the delivered revision and preference after model latency to catch a forgotten or revised run or a change to the profile. The saved worker outputs and receipts remain available through `/team show ID STEP`. This makes a formatting error reversible and preserves the exact content intended for other people or programs.

A second local Qwen run used a fixed JSON record and a letter, asked for numbered excerpts with the letter first, changed the preference to bullets with the record first, then removed the preference. All three views contained the correct source texts and both originals and attempt counts were identical after each read. The numbered request displayed bullets in record-first order. The synthetic regression covers accepted selections as well as the fallback. [Reproduction](../../scripts/noi-style-live.ts) · [Runtime tests](../../packages/core/test/work-recap.test.ts)
