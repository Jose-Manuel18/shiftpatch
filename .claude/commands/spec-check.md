---
description: Check with a read-only subagent whether routes or behaviors are defined in the given spec
argument-hint: <items to check, one per line or comma-separated>
---

Anything we build outside the spec needs the owner's approval. Before asking for it, confirm with
an independent check that each item really is outside the spec.

Start ONE read-only subagent on the cheapest model (Haiku, Explore type). Do not check it yourself
and do not tell the subagent what answer you expect. Give it this brief:

> Read `docs/ShiftPatch-Technical-Spec.md` completely. For each item below, say whether the spec
> REQUIRES or DEFINES it. Be strict and literal: "IN SPEC" only if the text defines that route or
> behavior. If the spec only mentions the topic, or says it is up to us, answer "NOT IN SPEC".
> For every item give: Verdict (IN SPEC / NOT IN SPEC / PARTLY) and Evidence (the exact quote with
> its line number, or "no mention" plus the words you searched for). Do not edit any file.
>
> Items: $ARGUMENTS

Then report to the owner, one line per item: what it is for, the verdict, and the quote. Anything
"IN SPEC" or "PARTLY" must follow the spec exactly (AGENTS.md section A) and is not ours to design.
