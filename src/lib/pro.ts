// Profesional: lectura de planes y bancos de preguntas pegados como texto.

export type Question = { id?: string; question: string; options: string[]; correct: number[]; explanation: string | null; topic: string | null };
export type PlanLine = { title: string; due_date: string | null; hours: number | null; resource: string | null };

const LETTER = 'abcdefghij';

/* Formato de preguntas (una en blanco entre preguntas):
   P: ¿Cuál es la capital de México?
   a) Guadalajara
   *b) Ciudad de México
   c) Monterrey
   E: Explicación opcional
   T: Tema opcional
   También acepta un arreglo JSON: [{"question":"…","options":["…"],"answer":"b","explanation":"…","topic":"…"}] */
export function parseQuestions(text: string): { ok: Question[]; errors: string[] } {
  const t = text.trim();
  const errors: string[] = [];
  if (t.startsWith('[')) {
    try {
      const arr = JSON.parse(t) as any[];
      const ok = arr.map((q, i) => {
        const options: string[] = (q.options ?? []).map(String);
        const raw = Array.isArray(q.answer) ? q.answer : [q.answer ?? q.correct];
        const correct = raw.map((a: any) => typeof a === 'number' ? a : LETTER.indexOf(String(a).trim().toLowerCase())).filter((n: number) => n >= 0 && n < options.length);
        if (!q.question || options.length < 2 || !correct.length) { errors.push(`Pregunta ${i + 1}: falta texto, opciones o respuesta`); return null; }
        return { question: String(q.question), options, correct, explanation: q.explanation ?? null, topic: q.topic ?? null };
      }).filter(Boolean) as Question[];
      return { ok, errors };
    } catch (e) { return { ok: [], errors: ['El JSON no es válido: ' + (e as Error).message] }; }
  }
  const ok: Question[] = [];
  t.split(/\n\s*\n/).forEach((block, i) => {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    let question = '', explanation: string | null = null, topic: string | null = null;
    const options: string[] = []; const correct: number[] = [];
    for (const l of lines) {
      if (/^E:/i.test(l)) { explanation = l.slice(2).trim(); continue; }
      if (/^T:/i.test(l)) { topic = l.slice(2).trim(); continue; }
      if (/^R:/i.test(l)) { // R: b   (respuesta por letra)
        l.slice(2).split(/[ ,]+/).filter(Boolean).forEach(x => { const n = LETTER.indexOf(x.trim().toLowerCase()); if (n >= 0) correct.push(n); });
        continue;
      }
      const opt = l.match(/^(\*)?\s*([a-jA-J])[).-]\s+(.+?)(\s*\(correcta\))?$/);
      if (opt && question) {
        if (opt[1] || opt[4]) correct.push(options.length);
        options.push(opt[3].trim());
      } else question += (question ? ' ' : '') + l.replace(/^(P:|\d+[).]\s*)/i, '').trim();
    }
    const uniq = [...new Set(correct)].filter(n => n < options.length);
    if (!question || options.length < 2 || !uniq.length) errors.push(`Bloque ${i + 1}: ${!question ? 'sin pregunta' : options.length < 2 ? 'menos de 2 opciones' : 'sin respuesta correcta (marca con * o R:)'}`);
    else ok.push({ question, options, correct: uniq, explanation, topic });
  });
  return { ok, errors };
}

// "2027-01-15 | Tema | 3 | enlace"  o solo  "Tema"
export function parsePlan(text: string): PlanLine[] {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const p = l.split('|').map(x => x.trim());
    if (p.length > 1 && /^\d{4}-\d{2}-\d{2}$/.test(p[0])) {
      return { due_date: p[0], title: p[1] || 'Tema', hours: p[2] ? Number(p[2]) || null : null, resource: p[3] || null };
    }
    return { title: p[0].replace(/^[-•*]\s*/, ''), due_date: null, hours: p[1] ? Number(p[1]) || null : null, resource: p[2] || null };
  });
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every(x => b.includes(x));
export const letter = (i: number) => LETTER[i];
