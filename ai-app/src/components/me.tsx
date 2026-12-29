import { Link } from '../router';
import { useState, type FormEvent } from 'react';
import { LESSONS, PATHS, nextLesson } from '../content/lessons';
import { clearConvs, resetProgress } from '../lib/store';
import { COUNTRIES } from '../lib/places';
import { saveProfile, useProfile } from '../lib/profile';
import { FREE, PLANS, SUB } from '../lib/plans';
import { activate, deactivate, refreshQuota, useQuota } from '../lib/quota';
import { startSync, stopSync, useSyncOn, wipeSync } from '../lib/sync';
import { useStore } from '../lib/use-store';
import { Progress } from './home';

export function Me() {
  const s = useStore();
  const [ask, setAsk] = useState<'convs' | 'done' | null>(null);
  const [said, setSaid] = useState('');
  const n = LESSONS.filter((l) => s.done.includes(l.slug)).length;
  const next = nextLesson(s.done);
  const quota = useQuota();
  const synced = useSyncOn();
  const run = () => {
    if (ask === 'convs') { clearConvs(); setSaid('حُذفت كل المحادثات.'); }
    else { resetProgress(); setSaid('عاد التقدّم إلى البداية.'); }
    setAsk(null);
  };
  return (
    <div className="page">
      <h1>حسابي</h1>
      <div className="split">
        <section className="today">
          <span>الدروس المكتملة</span>
          <h2 className="big">{n} من {LESSONS.length}</h2>
          {next ? <Link className="btn" href={`/lessons/${next.slug}`}>{n ? 'أكمل' : 'ابدأ'}: {next.title}</Link> : <span>أكملت مسار {PATHS[0].title}. مسارات جديدة قادمة.</span>}
        </section>
        <section className="stack">
          {quota && <Progress n={quota.left} of={quota.of} label="الرسائل المتبقية اليوم" />}
          {quota?.plan === 'sub' && <Progress n={quota.advLeft} of={SUB.advPerMonth} label="الرسائل المتقدمة هذا الشهر" />}
          {quota?.closed && <p className="err">{quota.closed}</p>}
          <Plan />
          <Card />
          <h2 className="h">محادثاتك وتقدّمك</h2>
          <p className="mut">{synced ? 'تقدّمك محفوظ في هذا المتصفح، ومحادثاتك محفوظة هنا وعلى خادمنا.' : 'تقدّمك ومحادثاتك محفوظة في هذا المتصفح فقط. إذا فتحت التطبيق من جهاز آخر فلن تجدها.'}{quota?.live && ' عند الإرسال يصل نص رسالتك إلى خدمة Claude لكتابة الرد.'}{!synced && ' نحفظ في موقعنا عدد رسائلك، لا نصّها.'}</p>
          {quota?.plan === 'sub' && <Sync />}
          <button className="soft" disabled={!s.convs.length} onClick={() => { setAsk('convs'); setSaid(''); }}>حذف كل محادثاتي ({s.convs.length})</button>
          <button className="soft" disabled={!n} onClick={() => { setAsk('done'); setSaid(''); }}>إعادة الدروس من البداية</button>
          {ask && (
            <div className="warn" role="alertdialog" aria-label="تأكيد">
              <p>{ask === 'convs' ? synced ? 'ستُحذف كل المحادثات من هذا الجهاز ومن الخادم ومن جهازك الآخر. يبقى تقدّمك في الدروس.' : 'ستُحذف كل المحادثات نهائياً. يبقى تقدّمك في الدروس.' : 'سيعود تقدّمك إلى الصفر. تبقى محادثاتك.'}</p>
              <div className="acts"><button className="btn thin" onClick={run}>تأكيد</button><button className="link" onClick={() => setAsk(null)}>إلغاء</button></div>
            </div>
          )}
          <p role="status" className="mut">{said}</p>
        </section>
      </div>
      <section className="more">
        <h2>تريد دورة كاملة مع مدرّب؟</h2>
        <p className="mut">أكاديمية ليبيا برو تقدّم دورات في المحتوى والتسويق والبرمجة والإنجليزية. الأسعار وشروط التسجيل في صفحة الأكاديمية.</p>
        <a className="link" href="/academy.html">افتح أكاديمية ليبيا برو</a>
        <p className="mut">هذا التطبيق من <a className="link" href="/">ليبيا برو للتقنية</a>.</p>
      </section>
    </div>
  );
}

function Card() {
  const { me } = useProfile();
  const [note, setNote] = useState('');
  const [sure, setSure] = useState(false);
  if (!me)
    return (
      <>
        <h2 className="h">بياناتك</h2>
        <Link className="soft" href="/register">سجّل اسمك ومدينتك</Link>
        <p role="status" className="note">{note}</p>
      </>
    );
  const drop = async () => { setSure(false); setNote((await saveProfile({ off: true })) ?? 'حُذفت بياناتك من عندنا.'); };
  return (
    <>
      <h2 className="h">بياناتك</h2>
      <div className="empty" id="card">
        <b>{me.name}</b>
        <p>{me.city}{me.country !== 'ZZ' && `، ${COUNTRIES[me.country]}`}</p>
        <p><bdi dir="ltr">{me.phone}</bdi></p>
        {sure ? (
          <div className="acts"><span>نحذفها نهائياً؟</span><button className="btn thin" onClick={() => void drop()}>احذف</button><button className="link" onClick={() => setSure(false)}>إلغاء</button></div>
        ) : (
          <div className="acts"><Link className="link" href="/register">تعديل</Link><button className="link" onClick={() => setSure(true)}>حذف بياناتي</button></div>
        )}
      </div>
      <p role="status" className="note">{note}</p>
    </>
  );
}

function Sync() {
  const on = useSyncOn();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const run = async (f: () => Promise<string | null>, done: string) => { setBusy(true); setNote((await f()) ?? done); setBusy(false); };
  return (
    <div className="empty stack">
      <b>حفظ المحادثات على جهازيك</b>
      {on ? (
        <>
          <p>مفعّل على هذا الجهاز. فعّله على جهازك الآخر لتظهر المحادثات هناك. نحذفها من الخادم بعد 90 يوماً من انتهاء الاشتراك.</p>
          <div className="acts">
            <button className="link" disabled={busy} onClick={() => { stopSync(); setNote('توقف الحفظ على هذا الجهاز. النسخ السابقة باقية على الخادم.'); }}>إيقاف على هذا الجهاز</button>
            <button className="link" disabled={busy} onClick={() => void run(wipeSync, 'حُذفت النسخ من الخادم. محادثاتك باقية على هذا الجهاز.')}>إيقاف وحذف النسخ من الخادم</button>
          </div>
        </>
      ) : (
        <>
          <p>تُحفظ محادثاتك على خادمنا. من يستعمل رمز اشتراكك يستطيع رؤيتها، فلا تفعّله إذا أعطيت الرمز لغيرك.</p>
          <button className="btn thin" disabled={busy} onClick={() => void run(startSync, 'حُفظت محادثاتك.')}>{busy ? 'جارٍ الحفظ…' : 'فعّل الحفظ'}</button>
        </>
      )}
      <p role="status" className="note">{note}</p>
    </div>
  );
}

function Plan() {
  const quota = useQuota();
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (!quota) return <button className="soft" onClick={() => void refreshQuota()}>تعذّر تحميل حصتك بعد. اضغط للمحاولة مرة أخرى</button>;
  const days = Math.ceil(((quota.ends ?? 0) - Date.now()) / 86_400_000);
  const run = async (f: () => Promise<string | null>, done: string) => {
    setBusy(true);
    setNote((await f()) ?? done);
    setBusy(false);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void run(() => activate(code), 'تم تفعيل اشتراكك على هذا الجهاز.'); };
  return (
    <>
      <h2 className="h">اشتراكك</h2>
      {quota.plan === 'sub' ? (
        <>
          <p>مشترك حتى {new Date(quota.ends ?? 0).toLocaleDateString('ar-LY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}.{days <= 5 && ` بقي ${days === 1 ? 'يوم واحد' : days === 2 ? 'يومان' : `${days} أيام`}.`}</p>
          {quota.sales && <Link className="btn" href="/subscribe">جدّد الاشتراك</Link>}
          <button className="soft" disabled={busy} onClick={() => void run(deactivate, 'فُصل الاشتراك عن هذا الجهاز. يبقى رمزك صالحاً.')}>فصل الاشتراك عن هذا الجهاز</button>
        </>
      ) : (
        <>
        {quota.sales && <Link className="btn" href="/subscribe">اشترك من {PLANS.m1.lyd} ديناراً شهرياً</Link>}
        <form className="code" onSubmit={submit}>
          <label htmlFor="code">الخطة المجانية: {FREE.perDay} رسائل يومياً. عندك رمز اشتراك؟</label>
          <input id="code" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="AI-XXXX-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" maxLength={40} />
          <button className="btn thin" disabled={busy || !code.trim()}>تفعيل</button>
        </form>
        </>
      )}
      <p role="status" className="note">{note}</p>
    </>
  );
}
