# Prompt Engineering Best Practices

Concrete, actionable guidance for writing effective prompts within POEM. These go beyond principles — they are specific techniques Penny applies when creating and refining templates.

---

## Structure

### Use a Consistent Prompt Anatomy

Every prompt should follow the same structural order:

1. **Persona / Role** — who the AI is and what expertise it has
2. **Context** — background information the AI needs to do its job
3. **Input Data** — the actual data being processed (via Handlebars placeholders)
4. **Task** — the specific instruction for what to do with the data
5. **Constraints** — what to include, exclude, or limit
6. **Output Format** — exactly what the response should look like

Putting output format last is intentional — the model reads it last and it's freshest in context at generation time.

### Lead with the Persona, Not the Task

**Weak**: `"Summarise the following incident report: {{report}}"`

**Strong**:
```
You are an experienced NDIS support coordinator who writes clear, factual shift note summaries.
You use plain English, avoid jargon, and never include information not present in the source data.

Summarise the following incident report:

{{report}}

Write a 2-3 paragraph summary covering: what happened, who was involved, and what actions were taken.
```

The persona grounds the model's behaviour for the entire response. Without it, tone and style are unpredictable.

---

## Placeholder and Variable Design

### Name Placeholders for Meaning, Not Brevity

| Weak | Strong |
|------|--------|
| `{{n}}` | `{{participantName}}` |
| `{{d}}` | `{{incidentDescription}}` |
| `{{t}}` | `{{transcriptText}}` |
| `{{data}}` | `{{shiftNoteData}}` |

Placeholder names appear in the schema, in mock data, and in the rendered prompt. Cryptic names create confusion at every level.

### Use Dot Notation for Nested Data

```handlebars
{{participant.firstName}} {{participant.lastName}}
{{incident.date}} at {{incident.location}}
```

This is cleaner than flattening everything to top-level fields and makes the schema structure self-documenting.

### Distinguish Arrays from Scalars in the Name

Use plural names for array fields: `{{keywords}}` not `{{keyword}}`, `{{incidents}}` not `{{incident}}`. This signals to both the template author and the schema reader that iteration is expected.

---

## Output Format Specification

### Always Use an Example, Not Just a Description

**Weak**: `"Return the response as JSON with title and confidence fields."`

**Strong**:
```
Return your response as valid JSON in exactly this format:
{
  "title": "The generated title text",
  "confidence": 0.85,
  "alternatives": ["Alternative 1", "Alternative 2"]
}

Do not include any text before or after the JSON.
Do not include markdown code fences.
```

Models follow examples more reliably than descriptions. Show the exact structure you want.

### Specify What NOT to Include

Models have a strong tendency to add preamble, explanation, and sign-off text. Be explicit:

```
Do not include:
- Introductory phrases ("Here is the summary:", "Based on the data provided...")
- Explanations of your reasoning
- Caveats or disclaimers
- Closing remarks
```

### For Structured Output, Anchor the Format in a Comment

Use POEM's output format comment pattern so the schema extractor can auto-generate the output schema:

```handlebars
{{!
  Output Format:
  {
    "classification": "string (one of: HIGH, MEDIUM, LOW)",
    "confidence": "number (0.0 to 1.0)",
    "reasoning": "string (1-2 sentences)"
  }
}}
```

---

## Handling Optional and Conditional Data

### Always Provide a Fallback for Optional Fields

```handlebars
{{#if participantPreferences}}
Participant preferences to consider:
{{participantPreferences}}
{{else}}
No participant preferences have been recorded.
{{/if}}
```

An empty optional field that the model has to "interpret" creates variance. An explicit fallback eliminates it.

### Use Guards for Arrays Before Iterating

```handlebars
{{#if keywords.length}}
Relevant keywords: {{#each keywords}}{{this}}{{#unless @last}}, {{/unless}}{{/each}}
{{/if}}
```

Never iterate over an array without checking it exists and has items first.

---

## Chain-of-Thought and Reasoning

### Ask for Reasoning When You Need Consistency

For complex classification or analysis tasks, ask the model to reason before concluding:

```
First, identify the key facts in the incident report.
Then, determine which category best applies based on those facts.
Finally, state your classification and confidence level.
```

This significantly improves consistency on borderline cases because the model commits to an interpretation before naming a conclusion.

### For Predicate Prompts, Suppress Reasoning in the Output

For YES/NO predicates, you want a decision, not an essay. But you still want reasoning *during* generation:

```
Analyse the incident narrative and determine if a restrictive practice was used.

Think through the evidence, then respond with exactly:
YES - [one sentence stating what practice was identified]
or
NO - [one sentence stating why no restrictive practice was identified]
```

The model reasons internally but outputs a structured single line.

---

## Few-Shot Examples

### Use Examples for Ambiguous Tasks

When the task involves judgment calls, include 1-3 worked examples in the prompt:

```
Examples:

Input: "Staff assisted participant to their room after they became agitated."
Output: LOW - No restrictive practice. Verbal de-escalation and voluntary redirection.

Input: "Staff held participant's arms to prevent self-harm during escalation."
Output: HIGH - Physical restraint used. Participant's movement restricted by staff.

Now classify the following:
{{incidentNarrative}}
```

Examples are the most powerful tool for getting consistent, calibrated outputs on subjective tasks.

### Keep Examples Representative, Not Cherry-Picked

Include one straightforward example and one edge case. Cherry-picked easy examples don't prepare the model for the real distribution of inputs.

---

## Length and Token Efficiency

### Right-Size the Prompt

Token cost is proportional to both input and output length. Avoid:
- Repeating the same instruction in different words
- Including reference material the model doesn't need for this specific task
- Boilerplate that doesn't affect the output

### Set `max_tokens` Based on Output, Not Defaults

| Task | Typical max_tokens |
|------|--------------------|
| Predicate (YES/NO + reason) | 100–200 |
| Classification with confidence | 200–400 |
| Short extraction (3-5 fields) | 400–800 |
| Shift note summary (2-3 paragraphs) | 800–1500 |
| Full narrative observation | 1500–3000 |
| Question generation (10-20 questions) | 2000–4000 |

Setting max_tokens too high doesn't hurt quality, but it creates unnecessary cost and latency. Setting it too low silently truncates outputs.

---

## Common Failure Modes and Fixes

| Symptom | Likely Cause | Fix |
|---------|-------------|-----|
| Output format varies between runs | No explicit format instruction | Add exact format example to prompt |
| Model adds preamble text | No exclusion instruction | Add "Do not include introductory phrases" |
| JSON output has extra fields | Schema not specified in prompt | Add explicit field list to output format |
| Optional fields render as empty string | No `{{#if}}` guard | Wrap optional fields in conditional with fallback |
| Classification is inconsistent | No few-shot examples | Add 2-3 worked examples |
| Model invents data not in source | No provenance instruction | Add explicit "only use data provided" instruction |
| Output is cut off | max_tokens too low | Increase token budget for this output type |
| Temperature produces erratic results | Wrong temperature for output type | Match temperature to task type (see principles) |

---

## Handlebars-Specific Patterns

### Use `{{json}}` Helper for Debugging Complex Objects

When troubleshooting a template, temporarily add `{{json someObject}}` to see the raw data structure being passed in. Remove before production.

### Use `{{#with}}` to Scope Nested Objects

```handlebars
{{#with participant}}
  Name: {{firstName}} {{lastName}}
  DOB: {{dateOfBirth}}
  NDIS Number: {{ndisNumber}}
{{/with}}
```

Cleaner than repeating `participant.` on every line.

### Use `{{truncate}}` with Intent

`{{truncate longText 500}}` silently cuts content. If the truncated content matters for the task, don't truncate — pass the full content and let the model handle long inputs. Only truncate display fields, never analysis inputs.
