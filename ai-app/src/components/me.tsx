import { Link } from '../router';
import { useState } from 'react';
import { LESSONS, PATHS, nextLesson } from '../content/lessons';
import { DAILY_LIMIT, clearConvs, leftToday, resetProgress } from '../lib/store';
import { useStore } from '../lib/use-store';
import { Progress } from './home';

export function Me() {
  const s = useStore();
  const [ask, setAsk] = useState<'convs' | 'done' | null>(null);
  const [said, setSaid] = useState('');
  const n = LESSONS.filter((l) => s.done.includes(l.slug)).length;
  const next = nextLesson(s.done);
  const left = leftToday(s);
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
          <Progress n={left} of={DAILY_LIMIT} label="الرسائل المتبقية اليوم" />
          <h2 className="h">بياناتك</h2>
          <p className="mut">تقدّمك ومحادثاتك محفوظة في هذا المتصفح فقط. إذا فتحت التطبيق من جهاز آخر فلن تجدها.</p>
          <button className="soft" disabled={!s.convs.length} onClick={() => { setAsk('convs'); setSaid(''); }}>حذف كل محادثاتي ({s.convs.length})</button>
          <button className="soft" disabled={!n} onClick={() => { setAsk('done'); setSaid(''); }}>إعادة الدروس من البداية</button>
          {ask && (
            <div className="warn" role="alertdialog" aria-label="تأكيد">
              <p>{ask === 'convs' ? 'ستُحذف كل المحادثات نهائياً. يبقى تقدّمك في الدروس.' : 'سيعود تقدّمك إلى الصفر. تبقى محادثاتك.'}</p>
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
