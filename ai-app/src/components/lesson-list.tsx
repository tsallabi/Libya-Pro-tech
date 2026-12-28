import { Link } from '../router';
import { PATHS, nextLesson } from '../content/lessons';
import { useStore } from '../lib/use-store';
import { Icon } from './icons';

export function LessonList() {
  const { done } = useStore();
  const next = nextLesson(done)?.slug;
  return (
    <div className="page">
      <h1>الدروس</h1>
      {PATHS.filter((p) => p.lessons.length).map((p) => (
        <section key={p.id}>
          <h2 className="h">{p.title}</h2>
          <p className="mut">{p.about}</p>
          <ol className="rows">
            {p.lessons.map((l, i) => {
              const ok = done.includes(l.slug);
              return (
                <li key={l.slug}>
                  <Link href={`/lessons/${l.slug}`} className={l.slug === next ? 'row on' : 'row'}>
                    <em>{ok ? <Icon name="check" /> : i + 1}</em>
                    <span>{l.title}<small>{l.sub}{ok && <span className="vh">، مكتمل</span>}</small></span>
                    <small>{l.minutes} دقائق</small>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      <section>
        <h2 className="h">مسارات قادمة</h2>
        <ul className="soon">
          {PATHS.filter((p) => !p.lessons.length).map((p) => (
            <li key={p.id}><b>{p.title}</b><span className="mut">{p.about}</span><small>{p.count} دروس، قريباً</small></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
