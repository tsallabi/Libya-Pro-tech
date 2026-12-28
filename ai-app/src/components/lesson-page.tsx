import { LESSONS, type Lesson } from '../content/lessons';
import { Link } from '../router';
import { Quiz } from './quiz';

export function LessonPage({ lesson: l }: { lesson: Lesson }) {
  const i = LESSONS.indexOf(l);
  const prev = LESSONS[i - 1];
  const next = LESSONS[i + 1];
  return (
    <article className="page read">
      <p className="mut"><Link className="link" href="/lessons">الدروس</Link>، الدرس {i + 1} من {LESSONS.length}، {l.minutes} دقائق</p>
      <h1>{l.title}</h1>
      {l.idea.map((p) => <p key={p}>{p}</p>)}
      <div className="ex bad"><b>{l.compare.weakLabel}</b>{l.compare.weak}</div>
      <div className="ex ok"><b>{l.compare.strongLabel}</b>{l.compare.strong}</div>
      <p>{l.compare.why}</p>
      <Quiz key={l.slug} q={l.quiz.q} options={l.quiz.options} />
      <section className="try">
        <h2>جرّبها بنفسك</h2>
        <p>{l.exercise.task}</p>
        <Link className="btn" href={`/chat?l=${l.slug}`}>جرّبها الآن في الدردشة</Link>
      </section>
      <nav className="between" aria-label="الدروس المجاورة">
        {prev ? <Link className="link" href={`/lessons/${prev.slug}`}>السابق: {prev.title}</Link> : <span />}
        {next ? <Link className="link" href={`/lessons/${next.slug}`}>التالي: {next.title}</Link> : <span />}
      </nav>
    </article>
  );
}
