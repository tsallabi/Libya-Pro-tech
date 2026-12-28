import { useState } from 'react';
import type { Lesson } from '../content/lessons';

export function Quiz({ q, options }: Lesson['quiz']) {
  const [pick, setPick] = useState<number | null>(null);
  const o = pick === null ? null : options[pick];
  return (
    <section className="quiz">
      <h2>{q}</h2>
      {options.map((x, i) => (
        <button key={x.text} className={pick === i ? (x.ok ? 'opt y' : 'opt n') : 'opt'} aria-pressed={pick === i} onClick={() => setPick(i)}>
          {x.text}
        </button>
      ))}
      <p role="status" className="fb">{o && <><b>{o.ok ? 'إجابة صحيحة' : 'جرّب مرة أخرى'}</b> {o.note}</>}</p>
    </section>
  );
}
