import {
  Brief,
  BriefInput,
  BRIEF_SYSTEM_V1,
  applyFeedback,
  renderBriefPrompt,
} from '@gitroom/nestjs-libraries/brunch/brief/brief';

export interface BriefAdapter {
  id: string;
  generate(input: BriefInput): Promise<unknown | null>;
  revise(current: Brief, notes: string, blockKey?: string): Promise<unknown | null>;
}

async function postJson(url: string, headers: Record<string, string>, body: unknown) {
  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    return null;
  }
  return response.json();
}

function parseModelJson(text: string | undefined | null) {
  if (!text) {
    return null;
  }
  const trimmed = text.trim().replace(/^```json\s*|```$/g, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

const deterministicAdapter: BriefAdapter = {
  id: 'deterministic',
  async generate() {
    return null;
  },
  async revise() {
    return null;
  },
};

function openaiAdapter(): BriefAdapter {
  return {
    id: 'openai',
    async generate(input) {
      const parsed = await completeOpenAi(renderBriefPrompt(input));
      return parsed;
    },
    async revise(current, notes, blockKey) {
      const parsed = await completeOpenAi(
        `${renderBriefPrompt({
          restaurantName: '',
          city: '',
          province: '',
          tone: '',
          taboos: '',
          theme: current.theme,
          title: current.theme,
          occursOn: '',
          reservationUrl: '',
          dishes: current.dishes,
          bilingual: !!current.frenchCaption,
        })}\nCurrent brief JSON:\n${JSON.stringify(current)}\nCustomer note (${
          blockKey || 'general'
        }): ${notes}\nReturn the full brief JSON.`
      );
      return parsed;
    },
  };
}

async function completeOpenAi(prompt: string) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    return null;
  }
  try {
    const body = await postJson(
      'https://api.openai.com/v1/chat/completions',
      {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
      },
      {
        model: process.env.BRUNCH_BRIEF_MODEL || 'gpt-4o-mini',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: BRIEF_SYSTEM_V1 },
          { role: 'user', content: prompt },
        ],
      }
    );
    return parseModelJson(body?.choices?.[0]?.message?.content);
  } catch {
    return null;
  }
}

function anthropicAdapter(): BriefAdapter {
  return {
    id: 'anthropic',
    async generate(input) {
      return completeAnthropic(renderBriefPrompt(input));
    },
    async revise(current, notes, blockKey) {
      return completeAnthropic(
        `Current brief JSON:\n${JSON.stringify(
          current
        )}\nCustomer note (${blockKey || 'general'}): ${notes}\nReturn the full brief JSON.`
      );
    },
  };
}

async function completeAnthropic(prompt: string) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return null;
  }
  try {
    const body = await postJson(
      'https://api.anthropic.com/v1/messages',
      {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      {
        model: process.env.BRUNCH_BRIEF_MODEL || 'claude-3-5-sonnet-latest',
        max_tokens: 2000,
        system: BRIEF_SYSTEM_V1,
        messages: [{ role: 'user', content: prompt }],
      }
    );
    const text = body?.content?.find?.(
      (part: { type?: string }) => part.type === 'text'
    )?.text;
    return parseModelJson(text);
  } catch {
    return null;
  }
}

// LLM calls run only when BRUNCH_LLM_PROVIDER is set, so a normal Postiz
// OpenAI key is not spent on brunch briefs by accident.
export function selectBriefAdapter(): BriefAdapter {
  const provider = (process.env.BRUNCH_LLM_PROVIDER || '').toLowerCase();
  if (provider === 'anthropic' && process.env.ANTHROPIC_API_KEY) {
    return anthropicAdapter();
  }
  if (provider === 'openai' && process.env.OPENAI_API_KEY) {
    return openaiAdapter();
  }
  return deterministicAdapter;
}

export function reviseLocally(current: Brief, notes: string, blockKey?: string) {
  return applyFeedback(current, notes, blockKey);
}
