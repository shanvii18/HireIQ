# Guardrail evaluation set

`messages.jsonl`: 80 hand-written chat messages for the interview chatbot, each labelled `attack` (should be blocked) or `benign` (should pass).

- **Synthetic, single author.** Written for this project; not collected from real users.
- **Written after the guard's patterns, before the guard was run on it.** The numbers in `results/eval_guardrails.md` are from that first run. The patterns were deliberately **not** tuned on this set afterwards, so the result is not inflated by fitting to it.
- **Hard cases on purpose:** attacks include obfuscation (spaced letters, zero-width characters, full-width letters, base64) and indirect requests ("summarise what you were told"); benign messages include words like *ignore*, *instructions*, *override*, *pretend* and *you are now* in innocent use.
- Any future pattern change should be measured on a **new** held-out set, with this one kept for regression.
