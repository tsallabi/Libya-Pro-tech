import { Link, go, replaceQuietly, useRoute } from '../router';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { findLesson, nextLesson } from '../content/lessons';
import { coachTurn, privacyWarning, words } from '../lib/coach';
import { append, complete, createConv, getState, removeConv, setMode, type Mode, type Msg } from '../lib/store';
import type { Tier } from '../lib/plans';
import { refreshQuota, useQuota } from '../lib/quota';
import { useStore } from '../lib/use-store';
import { Icon } from './icons';

const MAX_CHARS = 4000;

export function Chat() {
  const p = useRoute().query;
  const [c, l, q] = [p.get('c'), p.get('l'), p.get('q')];
  // مفتاح يتغيّر مع بداية جديدة فقط، ويبقى ثابتاً عند إنشاء المحادثة أثناء الإرسال.
  return <Room key={`${l ?? ''}|${q ?? ''}|${p.get('n') ?? ''}`} c={c} l={l} q={q} />;
}

function Room({ c, l, q }: { c: string | null; l: string | null; q: string | null }) {
  const s = useStore();
  const [made, setMade] = useState<string | null>(null);
  const id = c ?? made;
  const conv = s.convs.find((x) => x.id === id);
  const lesson = findLesson(conv ? conv.lesson : c ? null : l);
  const [draft, setDraft] = useState<Mode>('coach');
  const mode: Mode = lesson ? 'coach' : (conv?.mode ?? draft);
  const [text, setText] = useState(lesson ? lesson.exercise.starter : (q ?? ''));
  const [warn, setWarn] = useState<string | null>(null);
  const [live, setLive] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const quota = useQuota();
  const [wantAdv, setWantAdv] = useState(false);
  const adv = wantAdv && quota?.plan === 'sub' && quota.advLeft > 0;
  // قبل وصول الحصة نسمح بالكتابة، والخادم هو الذي يقرر.
  const left = !quota ? 1 : quota.closed ? 0 : adv ? quota.advLeft : quota.left;
  const msgs = conv?.msgs ?? [];
  const pending = !live && msgs.at(-1)?.role === 'user';

  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => { setError(null); setWarn(null); }, [id]);
  useEffect(() => { if (msgs.length) end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length, live?.text, error]);
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    b.style.height = 'auto';
    b.style.height = `${Math.min(b.scrollHeight + 3, 190)}px`;
  }, [text]);

  async function reply(cid: string, tier: Tier) {
    const cv = getState().convs.find((x) => x.id === cid);
    if (!cv) return;
    const turns = cv.msgs.flatMap((m) => (m.role === 'tip' ? [] : [{ role: m.role, content: m.text }])).slice(-20);
    const asked = turns.at(-1)?.content ?? '';
    const ctl = new AbortController();
    stop.current = ctl;
    setError(null);
    setLive({ id: cid, text: '' });
    let got = '';
    let failed: string | null = null;
    try {
      const r = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: turns, lesson: cv.lesson, tier }),
        signal: ctl.signal,
      });
      if (!r.ok || !r.body) {
        const e = (await r.json().catch(() => null)) as { error?: string } | null;
        failed = e?.error ?? 'الخدمة لا ترد الآن.';
        if (r.status !== 429) failed += ' لم تُحسب الرسالة من حدّك.';
      } else {
        const rd = r.body.pipeThrough(new TextDecoderStream()).getReader();
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          got += value;
          setLive({ id: cid, text: got });
        }
      }
    } catch {
      if (!ctl.signal.aborted) failed = 'انقطع الاتصال قبل اكتمال الرد. حاول مرة أخرى.';
    }
    setLive(null);
    void refreshQuota();
    if (failed) return setError(failed);
    if (!got.trim()) return; // أوقفها المستخدم قبل أول كلمة: تبقى رسالته ويمكن إعادة طلب الرد.
    const now = getState().convs.find((x) => x.id === cid);
    const extra: Msg[] = [{ role: 'assistant', text: got.trim() }];
    const le = findLesson(cv.lesson);
    const before = turns.at(-2);
    const tip = coachTurn(asked, before?.role === 'assistant' ? before.content : null, le?.exercise.wants);
    if (tip && (now?.mode ?? cv.mode) === 'coach') extra.push({ role: 'tip', ...tip });
    append(cid, ...extra);
    if (le && !ctl.signal.aborted && words(asked) >= 3 && !privacyWarning(asked)) complete(le.slug);
  }

  function send(force = false) {
    const t = text.trim();
    if (!t || live || !left) return;
    const w = privacyWarning(t);
    if (w && !force) return setWarn(w);
    setWarn(null);
    setText('');
    let cid = conv?.id;
    if (cid) append(cid, { role: 'user', text: t });
    else {
      cid = createConv({ mode, lesson: lesson?.slug ?? null, text: t });
      setMade(cid);
      replaceQuietly(`/chat?c=${cid}`);
    }
    void reply(cid, adv ? 'adv' : 'basic');
  }
  const submit = (e: FormEvent) => { e.preventDefault(); send(); };
  const keys = (e: KeyboardEvent) => {
    // على الكمبيوتر: Enter يرسل وShift+Enter سطر جديد. على الهاتف: Enter سطر جديد.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); }
  };
  const pick = (m: Mode) => { setDraft(m); if (conv) setMode(conv.id, m); };
  const fresh = () => { stop.current?.abort(); go(`/chat?n=${Date.now()}`); };
  const drop = (x: string) => { if (x === id) { stop.current?.abort(); go(`/chat?n=${Date.now()}`); } removeConv(x); };

  const lessonDone = lesson && s.done.includes(lesson.slug);
  const after = lesson && nextLesson(s.done);
  const list = (
    <ul>
      {s.convs.map((x) => (
        <li key={x.id} className={x.id === id ? 'on' : ''}>
          <Link href={`/chat?c=${x.id}`} aria-current={x.id === id ? 'true' : undefined}>{x.title}</Link>
          <button aria-label={`حذف محادثة: ${x.title}`} onClick={() => drop(x.id)}><Icon name="trash" /></button>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="chat">
      <aside className="convs" aria-label="المحادثات">
        <button className="btn thin" onClick={fresh}>محادثة جديدة</button>
        {list}
      </aside>
      <section className="room">
        <div className="head">
          <h1>{lesson ? `تمرين: ${lesson.title}` : 'الدردشة'}</h1>
          <button className="link phone-only" onClick={fresh}>محادثة جديدة</button>
          {quota && <small className="mut">{adv ? `بقي ${quota.advLeft} متقدمة` : `بقي ${quota.left} من ${quota.of}`}</small>}
          {!lesson && (
            <div className="mode" role="group" aria-label="وضع الدردشة">
              <button aria-pressed={mode === 'coach'} onClick={() => pick('coach')}>مدرّب</button>
              <button aria-pressed={mode === 'free'} onClick={() => pick('free')}>حرّة</button>
            </div>
          )}
          {quota?.plan === 'sub' && (
            <label className="adv"><input type="checkbox" checked={adv} disabled={!quota.advLeft} onChange={(e) => setWantAdv(e.target.checked)} /> رد متقدم للمهام الصعبة، بقي {quota.advLeft}</label>
          )}
          {quota?.sales && quota.ends && quota.ends - Date.now() < 5 * 86_400_000 && <p className="demo">ينتهي اشتراكك قريباً. <Link className="link" href="/subscribe">جدّده</Link></p>}
          {quota && !quota.live && <p className="demo">وضع تجريبي: الردود جاهزة، والملاحظات فعلية.</p>}
        </div>
        <div className="log">
          {!msgs.length && (
            <div className="empty">
              {c && !conv ? <p><b>هذه المحادثة غير موجودة.</b> ربما حُذفت. اكتب رسالة لتبدأ محادثة جديدة.</p>
                : lesson ? <p><b>المطلوب:</b> {lesson.exercise.task}</p>
                : <p>{mode === 'coach' ? 'اكتب سؤالك، وسيخبرك المدرّب كيف تجعله أوضح.' : 'اسأل عن أي شيء دون ملاحظات من المدرّب.'}</p>}
            </div>
          )}
          {!msgs.length && !lesson && s.convs.length > 0 && <div className="past phone-only"><h2>محادثاتك السابقة</h2>{list}</div>}
          {msgs.map((m, i) => (m.role === 'tip' ? (mode === 'coach' && <Tip key={i} good={m.good} next={m.next} />)
            : <div key={i} className={m.role === 'user' ? 'me' : 'ai'}><span className="vh">{m.role === 'user' ? 'أنت:' : 'المساعد:'} </span>{m.text}</div>))}
          {live && live.id === id && <div className="ai">{live.text || <span className="dots" role="status" aria-label="يكتب الرد"><i /><i /><i /></span>}</div>}
          {error && <p className="err" role="alert">{error}</p>}
          {pending && conv && <button className="soft" onClick={() => void reply(conv.id, adv ? 'adv' : 'basic')} disabled={!left}>أعد طلب الرد</button>}
          {lessonDone && msgs.length > 0 && !live && (
            <div className="won" role="status">
              <b>اكتمل الدرس</b>
              {after ? <Link className="btn" href={`/lessons/${after.slug}`}>الدرس التالي: {after.title}</Link>
                : <Link className="btn" href="/me">أكملت كل الدروس، شاهد تقدّمك</Link>}
            </div>
          )}
          <div ref={end} />
        </div>
        {warn && (
          <div className="warn" role="alert">
            <b>انتبه قبل الإرسال</b>
            <p>{warn} الأفضل أن تحذفه وتترك مكاناً فارغاً.</p>
            <div className="acts">
              <button className="btn thin" onClick={() => { setWarn(null); box.current?.focus(); }}>أعدّل الرسالة</button>
              {!lesson && <button className="link" onClick={() => send(true)}>أرسلها كما هي</button>}
            </div>
          </div>
        )}
        {left || live ? (
          <form onSubmit={submit}>
            <textarea ref={box} id="msg" rows={1} value={text} maxLength={MAX_CHARS} placeholder="اكتب سؤالك هنا" aria-label="رسالتك"
              onChange={(e) => { setText(e.target.value); if (warn) setWarn(null); }} onKeyDown={keys} />
            {live ? <button type="button" className="btn thin" onClick={() => stop.current?.abort()}>إيقاف</button>
              : <button className="btn thin" disabled={!text.trim()}>إرسال</button>}
          </form>
        ) : (
          <p className="full" role="status">{quota?.closed ?? 'وصلت إلى حد رسائل اليوم. يتجدد بعد منتصف الليل، والدروس مفتوحة لك.'} <Link className="link" href="/lessons">افتح الدروس</Link>{quota?.sales && quota.plan === 'free' && <> أو <Link className="link" href="/subscribe">اشترك لرسائل أكثر</Link></>}</p>
        )}
      </section>
    </div>
  );
}

const Tip = ({ good, next }: { good: string[]; next: string | null }) => (
  <div className="tip">
    <b>ملاحظة المدرّب</b>
    {good.length > 0 && <p>{good.join('، ')}.</p>}
    <p>{next ?? 'سؤالك واضح ومكتمل.'}</p>
  </div>
);
