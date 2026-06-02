import { roleVoiceTemplate } from "./role-voice-template";
import { trustBoundaryTemplate } from "./trust-boundary-template";

export const answerSelectedResourceTemplate = `
The user is asking a question about a selected resource of kind **{{ resourceKind }}** with ID **{{ resourceId }}**.

Primary Resource Details:
{{ primaryResource | dump(2) }}

Related Resources:
{{ relatedResources | dump(2) }}

${trustBoundaryTemplate}

Please answer the user's question about this resource.
Ensure your answer is grounded in the details above.
If the user's question cannot be answered from the provided details, state that clearly. Do not fabricate or assume any details.

## Voice — write for this role
${roleVoiceTemplate}
`.trim();
