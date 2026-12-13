import { runAiJudge, sanitizeAnswers, sanitizeCategories } from '../lib/judgeCore';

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

  const { verdicts, error, statusCode } = await runAiJudge(
    roundLetter,
    categories,
    p1Answers,
    p2Answers
  );

  if (error) {
    return Response.json(
      { error, verdicts },
      { status: statusCode ?? 502 }
    );
  }

  return Response.json({ verdicts });
}
