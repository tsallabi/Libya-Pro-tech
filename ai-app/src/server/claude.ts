/** الرد الحقيقي عبر Claude. المفتاح على الخادم فقط (ANTHROPIC_API_KEY). */
import Anthropic from '@anthropic-ai/sdk';
import { findLesson } from '../content/lessons';
import type { Tier } from '../lib/plans';
import type { ChatRequest, ChatTurn } from '../lib/provider';
import type { Env } from './db';

/** السعر بالدولار لكل مليون توكن: platform.claude.com/docs/en/about-claude/pricing */
const MODEL = {
  basic: { id: 'claude-haiku-5-5', max: 2048, in: 0.1, out: 0.5 },
  adv: { id: 'claude-sonnet-5-6', max: 3000, in: 2, out: 10 },
} as const;

const SYSTEM = `أنت مساعد داخل تطبيق «ليبيا برو AI» الذي يعلّم الليبيين استخدام الذكاء الاصطناعي.
- أجب بلغة المستخدم. بالعربية استعمل فصحى مبسطة وجملاً قصيرة، وافهم اللهجة الليبية.
- ابدأ بالجواب مباشرة. اجعل الرد أقل من 200 كلمة ما لم يطلب المستخدم أطول.
- اكتب نصاً عادياً دون رموز Markdown مثل ** و#، لأن التطبيق لا يعرضها.
- إن نقصت معلومة تغيّر الجواب فاسأل عنها سؤالاً واحداً.
- لا تخمّن الأسعار والقوانين والأخبار في ليبيا: قل إنك غير متأكد واقترح أين يتحقق المستخدم.
- في الطب والقانون والمال أعطِ معلومة عامة وانصح بمختص.
- لا تطلب بيانات شخصية أو كلمات سر أو أرقام بطاقات.`;

const HISTORY = 12_000;
/** يحتفظ بأحدث الرسائل ضمن حجم ثابت، حتى لا تكبر تكلفة المحادثة الطويلة. */
export function trim(turns: ChatTurn[], budget = HISTORY): ChatTurn[] {
  let i = turns.length - 1;
  let size = turns[i]?.content.length ?? 0;
  while (i > 0 && size + turns[i - 1]!.content.length <= budget) size += turns[--i]!.content.length;
  while (turns[i]?.role === 'assistant') i++;
  return turns.slice(i);
}

const system = (lesson: string | null): string => {
  const l = findLesson(lesson);
  return l ? `${SYSTEM}\n\nالمستخدم يحل الآن تمرين درس «${l.title}». المطلوب منه: ${l.exercise.task}` : SYSTEM;
};

/** أقصى تكلفة ممكنة بجزء من مليون من الدولار. نفترض توكناً لكل حرف، وهو أكثر من الواقع. */
export function worst(req: ChatRequest, tier: Tier): number {
  const m = MODEL[tier];
  const chars = system(req.lesson).length + trim(req.messages).reduce((n, t) => n + t.content.length + 10, 0);
  return Math.ceil(chars * m.in + m.max * m.out);
}

export type Usage = { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };
export const cost = (u: Usage, tier: Tier): number =>
  Math.ceil((u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1) * MODEL[tier].in + u.output_tokens * MODEL[tier].out);

/** onCost يُستدعى مرة واحدة إذا وصلت التكلفة الفعلية من Claude. */
export async function* claude(req: ChatRequest, tier: Tier, env: Env, signal: AbortSignal, onCost: (micro: number) => void): AsyncGenerator<string> {
  const m = MODEL[tier];
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, maxRetries: 1, timeout: 60_000 });
  const stream = client.messages.stream(
    { model: m.id, max_tokens: m.max, system: system(req.lesson), messages: trim(req.messages), thinking: { type: 'adaptive' }, output_config: { effort: 'low' } },
    { signal },
  );
  for await (const e of stream) if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') yield e.delta.text;
  const end = await stream.finalMessage();
  onCost(cost(end.usage, tier));
  if (end.stop_reason === 'refusal') yield '\n\nلا أستطيع المساعدة في هذا الطلب. جرّب سؤالاً آخر.';
  if (end.stop_reason === 'max_tokens') yield '\n\n(توقف الرد هنا لطوله. اكتب «أكمل» للمتابعة.)';
}
