import { useEffect, useState, type FormEvent } from 'react';
import { FREE, PLANS, SUB, type PlanId } from '../lib/plans';
import { refreshQuota, useQuota } from '../lib/quota';
import { Link, go, useRoute } from '../router';

const day = (t: number) => new Date(t).toLocaleDateString('ar-LY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });

export function Subscribe() {
  const { query } = useRoute();
  const id = query.get('order');
  return id ? <Order key={id} id={id} cancelled={query.has('cancel')} /> : <Buy />;
}

function Buy() {
  const quota = useQuota();
  const [plan, setPlan] = useState<PlanId>('m1');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const renew = quota?.plan === 'sub';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/ai/pay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plan, name, phone }) });
      const v = (await r.json()) as { order: string; url?: string } | { error: string };
      if ('error' in v) setError(v.error);
      else if (v.url) return location.assign(v.url);
      else return go(`/subscribe?order=${v.order}`);
    } catch {
      setError('لا يوجد اتصال. حاول مرة أخرى.');
    }
    setBusy(false);
  };
  return (
    <div className="page">
      <h1>{renew ? 'تجديد الاشتراك' : 'الاشتراك'}</h1>
      <div className="split">
        <section>
          <h2>ماذا يضيف الاشتراك؟</h2>
          <ul className="gets">
            <li>{SUB.perDay} رسالة يومياً بدل {FREE.perDay}، وحتى {SUB.perMonth.toLocaleString('en')} في الشهر.</li>
            <li>{SUB.advPerMonth} رسالة متقدمة شهرياً للمهام الصعبة.</li>
            <li>حفظ محادثاتك لتجدها على جهازيك، إذا فعّلته من «حسابي».</li>
            <li>كل مسارات الدروس الجديدة عند صدورها.</li>
            <li>يعمل على جهازين بالرمز نفسه.</li>
          </ul>
          <p className="mut">مسار البداية يبقى مجانياً للجميع. الاشتراك لا يتجدد وحده، ولا يُخصم منك شيء بعد انتهائه.</p>
        </section>
        {quota?.sales ? (
          <form className="pay" onSubmit={(e) => void submit(e)}>
            <fieldset className="plans">
              <legend className="vh">مدة الاشتراك</legend>
              {(Object.keys(PLANS) as PlanId[]).map((k) => (
                <label key={k}>
                  <input type="radio" name="plan" checked={plan === k} onChange={() => setPlan(k)} />
                  <span>{PLANS[k].title}<b>{PLANS[k].lyd} ديناراً</b>{k === 'm3' && <small className="mut">توفّر {PLANS.m1.lyd * 3 - PLANS.m3.lyd} ديناراً</small>}</span>
                </label>
              ))}
            </fieldset>
            <label className="in">الاسم<input required maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="in">رقم الهاتف<input required dir="ltr" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="0912345678" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
            {renew && quota.ends && <p className="mut">تُضاف المدة إلى اشتراكك الحالي الذي ينتهي في {day(quota.ends)}، ويبقى رمزك كما هو.</p>}
            {error && <p className="err" role="alert">{error}</p>}
            <button className="btn" disabled={busy}>{busy ? 'جارٍ فتح الدفع…' : `ادفع ${PLANS[plan].lyd} ديناراً`}</button>
          </form>
        ) : (
          <div className="stack">
            <p className="empty">{quota ? 'الاشتراك يفتح قريباً. حتى ذلك الوقت، الدروس والرسائل المجانية متاحة لك.' : 'جارٍ التحميل…'}</p>
            <Link className="link" href="/me">عندي رمز اشتراك</Link>
          </div>
        )}
      </div>
    </div>
  );
}

type State = { status: 'pending' | 'failed' | 'paid'; method?: string; plan: PlanId; amount: number; code?: string; ends?: number; whatsapp?: string } | { error: string };

function Order({ id, cancelled }: { id: string; cancelled: boolean }) {
  const [s, setS] = useState<State | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    let stop = false;
    let timer = 0;
    // يصل إشعار ماي باي عادة خلال ثوانٍ. نسأل كل 3 ثوانٍ، ثم كل 15.
    const ask = async (n: number) => {
      let v: State | null = null;
      try { v = (await (await fetch(`/api/ai/pay?order=${encodeURIComponent(id)}`)).json()) as State; } catch { /* دون اتصال: نعيد المحاولة */ }
      if (stop) return;
      if (v) setS(v);
      if (v && 'status' in v && v.status === 'paid') return void refreshQuota();
      if (v && 'error' in v && n > 2) return;
      if (n === 10) setSlow(true);
      timer = window.setTimeout(() => void ask(n + 1), n < 20 ? 3000 : 15_000);
    };
    void ask(0);
    return () => { stop = true; clearTimeout(timer); };
  }, [id]);

  const wa = s && 'whatsapp' in s && s.whatsapp
    ? `https://wa.me/${s.whatsapp}?text=${encodeURIComponent(`مرحباً، طلبت اشتراك ليبيا برو AI (${PLANS[s.plan].title}، ${s.amount} ديناراً).\nرقم الطلب: ${id.slice(0, 8)}`)}` : null;
  const help = wa && <a className="btn" href={wa} target="_blank" rel="noopener">راسلنا على واتساب</a>;
  const again = <Link className="link" href="/subscribe">ابدأ طلباً جديداً</Link>;
  return (
    <div className="page read" aria-live="polite">
      {!s ? <h1>جارٍ التحقق من طلبك…</h1>
      : 'error' in s ? <><h1>لم نجد الطلب</h1><p>{s.error}</p>{again}</>
      : s.status === 'paid' ? (
        <>
          <h1>اشتراكك فعّال</h1>
          <p>ينتهي في {day(s.ends ?? 0)}. هذا رمزك، احفظه لتفعيل جهازك الثاني من صفحة «حسابي»:</p>
          <p className="codebox" dir="ltr">{s.code}</p>
          <Link className="btn" href="/chat">ابدأ الدردشة</Link>
        </>
      ) : s.status === 'failed' ? <><h1>لم يكتمل الدفع</h1><p>لم نستلم أي مبلغ لهذا الطلب. إذا خُصم المبلغ من حسابك فراسلنا.</p>{again}{help}</>
      : s.method === 'manual' ? <><h1>أكمل الدفع على واتساب</h1><p>سجّلنا طلبك بقيمة {s.amount} ديناراً. راسلنا لنعطيك طريقة الدفع. بعد استلام المبلغ يظهر رمزك في هذه الصفحة، فاحفظ رابطها.</p>{help}</>
      : cancelled ? <><h1>ألغيت الدفع</h1><p>لم يُفعّل الاشتراك. إذا خُصم المبلغ من حسابك فسيظهر رمزك هنا وحده.</p>{again}{help}</>
      : <><h1>ننتظر تأكيد الدفع</h1><p>{slow ? 'تأخر التأكيد. إذا خُصم المبلغ فلا تدفع مرة أخرى: احفظ رابط هذه الصفحة أو راسلنا.' : 'يصل التأكيد من ماي باي خلال لحظات. لا تغلق الصفحة.'}</p>{slow && help}</>}
    </div>
  );
}
