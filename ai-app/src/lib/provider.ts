import { findLesson } from '../content/lessons';

export type ChatTurn = { role: 'user' | 'assistant'; content: string };
export type ChatRequest = { messages: ChatTurn[]; lesson: string | null };

/** المرحلة الثانية تضيف مزوّد Claude بالواجهة نفسها. */
export interface ChatProvider {
  stream(req: ChatRequest, signal: AbortSignal): AsyncIterable<string>;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function demoReply({ messages, lesson }: ChatRequest): string {
  const first = messages.filter((m) => m.role === 'user').length === 1;
  const l = findLesson(lesson);
  if (l && first)
    return `هذا مثال مكتوب مسبقاً لرد على نص التمرين الأصلي، ولا يتغيّر بتعديلك:\n\n${l.exercise.demoReply}`;
  if (l) return 'في النسخة الحقيقية سيعدّل المساعد رده السابق حسب طلبك. طلب التعديل بهذه الطريقة هو التصرف الصحيح.';
  return 'وصلت رسالتك. الدردشة الآن في وضع تجريبي، وسيظهر هنا رد حقيقي بعد ربط نموذج الذكاء الاصطناعي في المرحلة القادمة.\n\nحتى ذلك الوقت، يعطيك وضع «مدرّب» ملاحظات فعلية على طريقة كتابة سؤالك.';
}

export const demoProvider: ChatProvider = {
  async *stream(req, signal) {
    for (const piece of demoReply(req).match(/\S+\s*/g) ?? []) {
      if (signal.aborted) return;
      yield piece;
      await sleep(35);
    }
  },
};
