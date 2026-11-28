# POEM Core Principles

These principles guide prompt engineering within the POEM framework. They are the foundation Penny draws on when creating, refining, and validating prompts.

---

## 1. Schema-First Design

Every prompt template must have a corresponding JSON schema that defines inputs and expected outputs before the template is written. Define the contract first, then write to it.

**Input schema**: What data goes in — field names, types, required vs optional, descriptions.
**Output schema**: What structure comes out — enables validation and downstream data mapping.

Why this matters: When you define the schema first, you're forced to think about what the prompt actually needs and what it will produce. Templates written without schemas drift — fields get added ad-hoc, outputs become unpredictable, and downstream consumers break silently.

**Practical rule**: If you can't write the schema, you don't understand the prompt well enough to build it yet.

---

## 2. Separation of Concerns — One Prompt, One Responsibility

Each prompt template should do exactly one thing. Do not combine classification, extraction, and summarisation into a single template.

**Signs a prompt is doing too much:**
- The output schema has more than one logical "section" of unrelated fields
- The prompt says "and also" or "additionally" in its task description
- Testing it requires multiple different kinds of input data

**The fix**: Split into separate prompts and connect them via a workflow. A workflow of three focused prompts outperforms one sprawling prompt every time — it's easier to test, easier to refine, and failures are localised.

---

## 3. System Context vs Task Instruction

Structure prompts with a clear separation between context-setting and task instruction.

**Context block** (who the AI is, what it knows, what constraints apply):
```
You are an expert NDIS support worker with 10 years experience writing shift notes.
You write in plain, professional English. You never invent information not present in the source.
```

**Task block** (what to do with the inputs):
```
Using the incident data below, write a shift note summary in the format specified.
```

Mixing these creates prompts that are hard to refine — you can't tune the persona without touching the task, and vice versa. Keep them separate.

---

## 4. Explicit Output Contracts

Never leave output format to the model's discretion. Always specify:

- **Structure**: JSON, markdown, plain text, bullet list — state it explicitly
- **Fields**: For JSON output, list every field with its type and meaning
- **Length**: Word count, token limits, or structural limits (e.g. "maximum 3 bullet points")
- **Tone**: Professional, conversational, clinical — name it
- **What to omit**: "Do not include preamble", "Do not explain your reasoning"

The output schema in POEM enforces this — if the model returns something that doesn't match, it's a signal the prompt needs tightening, not that the schema needs relaxing.

---

## 5. Test Before Deploy — with Adversarial Cases

Always test prompts with mock data before deployment. But surface-level "happy path" testing is insufficient.

**Required test cases:**
- **Happy path**: All required fields populated with realistic data
- **Minimal data**: Only required fields, all optional fields absent
- **Edge cases**: Empty strings, very long inputs, unusual characters, missing context
- **Adversarial**: Data that might confuse the model — contradictory information, ambiguous wording, fields that look like instructions

A prompt that only works on clean data is not production-ready.

---

## 6. Iterative Refinement — Small Changes, Observed Effects

Never make multiple changes to a prompt at once and then test. Change one thing, observe the effect, then change the next thing.

**Refinement order** (least to most disruptive):
1. Output format instructions
2. Constraint wording
3. Task instruction clarity
4. Input field definitions
5. Context/persona rewriting

Document what changed and what the effect was. This is why POEM keeps prompts in version control — so you can compare outputs before and after a change.

---

## 7. Template Modularity — Data In, Never Hardcoded

Templates should contain no hardcoded values that could vary between uses. Anything that might change belongs in the schema as an input field.

**Wrong**: `"You are writing for an Australian NDIS provider called SupportSignal."`
**Right**: `"You are writing for {{organisationName}}, an {{organisationType}} provider."`

Hardcoded values make templates brittle and non-reusable. They also make it impossible to test the template in isolation from a specific client context.

---

## 8. Graceful Degradation — Handle Missing Data Explicitly

Prompts should handle missing or partial input without crashing the template engine or producing nonsense output.

**Use conditional blocks for optional fields:**
```handlebars
{{#if previousIncidents}}
Previous context: {{previousIncidents}}
{{else}}
No previous incidents recorded.
{{/if}}
```

**Never** leave an optional placeholder bare — `{{optionalField}}` renders as an empty string, which the model may interpret in unpredictable ways. Always provide a fallback.

---

## 9. Temperature and Token Budget

Match temperature and token limits to the output type — these are part of the prompt contract, not afterthoughts.

| Output Type | Temperature | Reasoning |
|-------------|-------------|-----------|
| Predicate (YES/NO classification) | 0.1–0.2 | Deterministic, consistent |
| Structured extraction | 0.2–0.3 | Accurate, low creativity |
| Observation / narrative | 0.4–0.6 | Some variation acceptable |
| Creative / generative | 0.6–0.8 | Variation is the point |

Token limits should be set based on expected output length, not left at default. A predicate prompt doesn't need 4096 tokens. A narrative prompt shouldn't be capped at 200.

---

## 10. Provenance — Never Invent

Prompts that analyse or summarise source data must instruct the model explicitly not to invent information.

```
CRITICAL: Base your response ONLY on the information provided in the input data.
Do not infer, assume, or add information that is not explicitly present.
If information is absent, state that it is not available — do not fill the gap.
```

This is especially important in regulated domains (healthcare, legal, financial). The instruction needs to be prominent and unambiguous, not buried in the middle of a long prompt.
