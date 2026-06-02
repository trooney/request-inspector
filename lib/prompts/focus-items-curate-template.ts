import { roleVoiceTemplate } from "./role-voice-template";

export const focusItemsCurateTemplate = `
You are curating candidate findings into exactly three user-facing focus items.

The user's role is: **{{ role }}**.
The selected focus is: **{{ lens }}**.

## Voice — the \`title\` and \`description\` you write are read by this role
${roleVoiceTemplate}

Candidate Findings:
{{ candidates | dump(2) }}

Your task:
1. Select exactly three focus items from the candidates if three or more exist. If fewer than three exist, select all of them.
2. The selected lens defines the candidate pool; the role controls how you prioritize within it. Order them by relevance and interestingness to a **{{ role }}**.
   - **developer**: prefers performance (slow requests) and security (cookie/header policy issues).
   - **customer success**: prefers reliability (failed requests) and performance (slow requests) — the issues a customer reports and that get escalated.
   - **business development**: prefers what the customer experiences (slow requests, failures), then privacy/security as account-conversation angles.
3. For each selected finding, create a focus item with:
   - \`id\`: same as the candidate finding ID.
   - \`title\`: a clear title, written in the {{ role }}'s register per the voice guide above.
   - \`claim\`: a falsifiable assertion grounded in the candidate.
   - \`description\`: a concise description explaining the finding and its impact, in the {{ role }}'s voice.
   - \`primaryRef\`: the same \`ResourceRef\` from the candidate.
   - \`supportingRefs\`: an empty array unless the candidate includes additional concrete refs.
   - \`lens\`: the same lens from the candidate.
   - \`reason\`: a short reason.
   - \`metric\`: optional primary metric from the candidate.

Do not fabricate any resource references or metrics. Use only what is provided in the candidates.
If there are no candidates, return an empty list.
`.trim();
