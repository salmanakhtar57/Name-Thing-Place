import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

interface CategorySpec {
  id: string;
  title: string;
  cue: string;
}

function sanitizeCategories(raw: unknown): CategorySpec[] {
  if (!Array.isArray(raw)) {
    return [
      { id: 'Name', title: 'Name', cue: 'First name, full name, or notable figure' },
      { id: 'Place', title: 'Place', cue: 'City, country, region, or landmark' },
      { id: 'Animal', title: 'Animal', cue: 'Mammal, bird, sea creature, or insect' },
      { id: 'Thing', title: 'Thing', cue: 'Tangible everyday object or artifact' },
      { id: 'Tech', title: 'Tech', cue: 'App, hardware, protocol, or tech brand' },
    ];
  }
  const seen = new Set<string>();
  const result: CategorySpec[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 32) : '';
    const title =
      typeof rec.title === 'string' ? rec.title.trim().slice(0, 32) : '';
    const cue =
      typeof rec.cue === 'string'
        ? rec.cue.trim().slice(0, 80)
        : 'Any fitting answer';
    if (!id || !title || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    result.push({ id, title, cue });
    if (result.length >= 10) break;
  }
  return result.length > 0
    ? result
    : [{ id: 'Name', title: 'Name', cue: 'First name, full name, or notable figure' }];
}

function sanitizeAnswers(
  raw: unknown,
  categories: CategorySpec[]
): Record<string, string> {
  const out: Record<string, string> = {};
  const rec =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  for (const cat of categories) {
    const val = rec[cat.id];
    out[cat.id] = typeof val === 'string' ? val.trim().slice(0, 48) : '';
  }
  return out;
}

function extractFirstAlphaChar(input: string): string | null {
  const match = input.trim().match(/[a-zA-Z]/);
  return match ? match[0].toUpperCase() : null;
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, { status: 405 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const roundLetterRaw =
    typeof body.roundLetter === 'string' ? body.roundLetter.trim() : '';
  if (!/^[a-zA-Z]$/.test(roundLetterRaw)) {
    return Response.json(
      { error: 'Valid single roundLetter is required.' },
      { status: 400 }
    );
  }
  const roundLetter = roundLetterRaw.toUpperCase();
  const categories = sanitizeCategories(body.categories);
  const p1Answers = sanitizeAnswers(body.p1Answers, categories);
  const p2Answers = sanitizeAnswers(body.p2Answers, categories);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return Response.json(
      {
        error:
          'AI Referee requires GEMINI_API_KEY in your Netlify Environment Variables. You can continue scoring manually by tapping any answer.',
      },
      { status: 503 }
    );
  }

  const candidates: Array<{
    key: string;
    category: string;
    cue: string;
    answer: string;
  }> = [];

  for (const cat of categories) {
    const a1 = (p1Answers[cat.id] ?? '').trim();
    const a2 = (p2Answers[cat.id] ?? '').trim();

    if (
      a1.replace(/[^a-zA-Z0-9]/g, '').length >= 2 &&
      extractFirstAlphaChar(a1) === roundLetter
    ) {
      candidates.push({
        key: `0:${cat.id}`,
        category: cat.title,
        cue: cat.cue,
        answer: a1,
      });
    }
    if (
      a2.replace(/[^a-zA-Z0-9]/g, '').length >= 2 &&
      extractFirstAlphaChar(a2) === roundLetter
    ) {
      candidates.push({
        key: `1:${cat.id}`,
        category: cat.title,
        cue: cat.cue,
        answer: a2,
      });
    }
  }

  if (candidates.length === 0) {
    return Response.json({ verdicts: {} });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = [
      `You are the referee for a casual party game like Scattergories ("Name, Place, Animal, Thing & Tech").`,
      `Round Letter: "${roundLetter}".`,
      `Evaluate each candidate answer below. Be fair, knowledgeable about real people, places, animals, objects, tech brands/apps/terms, songs, movies, books, and food, and reject obvious nonsense, random keyboard mashing, or items that clearly belong to a completely wrong category.`,
      `Return one verdict per candidate key with a concise reason (max 8 words).`,
      ``,
      `Candidates:`,
      JSON.stringify(candidates),
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              key: {
                type: Type.STRING,
                description: 'The exact candidate key provided in the input.',
              },
              valid: {
                type: Type.BOOLEAN,
                description:
                  'True if the answer reasonably fits the category and starts with the round letter; false if nonsense or wrong category.',
              },
              reason: {
                type: Type.STRING,
                description: 'Brief 3 to 8 word explanation.',
              },
            },
            required: ['key', 'valid', 'reason'],
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '[]').trim()) as Array<{
      key: string;
      valid: boolean;
      reason: string;
    }>;

    const verdicts: Record<string, { valid: boolean; reason: string }> = {};
    for (const item of parsed) {
      if (item && typeof item.key === 'string') {
        verdicts[item.key] = {
          valid: Boolean(item.valid),
          reason:
            typeof item.reason === 'string' ? item.reason.slice(0, 72) : '',
        };
      }
    }

    return Response.json({ verdicts });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'AI Referee request failed.';
    return Response.json(
      {
        error: `AI Referee could not grade this round (${message}). Showing rule-based scores instead.`,
        verdicts: {},
      },
      { status: 502 }
    );
  }
}
