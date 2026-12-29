import { Link } from '../router';
import { LESSONS, PATHS, nextLesson } from '../content/lessons';
import { useProfile } from '../lib/profile';
import { useStore } from '../lib/use-store';

const ASKS: { label: string; text: string }[] = [
  { label: 'لخّص لي نصاً طويلاً', text: 'لخّص لي هذا النص في 5 نقاط بسيطة:\n' },
  { label: 'ساعدني في سيرة ذاتية', text: 'ساعدني في كتابة سيرة ذاتية لوظيفة محاسب في طرابلس، بأسلوب رسمي وفي صفحة واحدة. اسألني أولاً عن المعلومات الناقصة.' },
  { label: 'اشرح لي درساً صعباً', text: 'اشرح لي قانون أوم بأسلوب بسيط ومثال من البيت. أنا طالب في الثانوية.' },
];

export function Home() {
  const { done, convs } = useStore();
  const next = nextLesson(done);
  const n = LESSONS.filter((l) => done.includes(l.slug)).length;
  const last = convs[0];
  const { mark } = useProfile();
  return (
    <div className="page">
      <h1 className="vh">ليبيا برو AI</h1>
      <div className="split">
        <section className="today">
          {next ? (
            <>
              <span>{n ? 'درسك التالي' : 'ابدأ من هنا'}، {next.minutes} دقائق</span>
              <h2>{next.title}</h2>
              <Link className="btn" href={`/lessons/${next.slug}`}>ابدأ الدرس</Link>
            </>
          ) : (
            <>
              <span>أكملت مسار {PATHS[0].title}</span>
              <h2>أحسنت! طبّق ما تعلّمته في سؤال يخصّك</h2>
              <Link className="btn" href="/chat">افتح الدردشة</Link>
            </>
          )}
        </section>
        <section>
          <Progress n={n} of={LESSONS.length} label={PATHS[0].title} />
          <h2 className="h">اسأل الآن</h2>
          <div className="stack">
            {ASKS.map((a) => (
              <Link key={a.label} className="soft" href={`/chat?q=${encodeURIComponent(a.text)}`}>{a.label}</Link>
            ))}
          </div>
          {last && (
            <>
              <h2 className="h">آخر محادثة</h2>
              <Link className="soft clip" href={`/chat?c=${last.id}`}>{last.title}</Link>
            </>
          )}
        </section>
      </div>
      {mark === 'later' && (
        <section className="more">
          <h2>لم تسجّل بعد</h2>
          <p className="mut">أخبرنا من أي مدينة أنت. يستغرق أقل من دقيقة.</p>
          <Link className="link" href="/register">سجّل الآن</Link>
        </section>
      )}
      <section className="get">
        <h2>حمّل التطبيق على هاتفك</h2>
        <p className="mut">مجاني، وحجمه صغير. لهاتف أندرويد ملف جاهز، وللآيفون إضافة سريعة إلى الشاشة الرئيسية.</p>
        <div className="acts">
          <a className="btn" href="/ai/libyapro-ai.apk?v=3" download>حمّل لأندرويد</a>
          <a className="btn line" href="/#ai-app">طريقة التثبيت</a>
        </div>
      </section>
    </div>
  );
}

export const Progress = ({ n, of, label }: { n: number; of: number; label: string }) => (
  <div>
    <div className="between"><b>{label}</b><span>{n} من {of}</span></div>
    <div className="bar" role="progressbar" aria-label={label} aria-valuenow={n} aria-valuemin={0} aria-valuemax={of}>
      <i style={{ width: `${(n / of) * 100}%` }} />
    </div>
  </div>
);
