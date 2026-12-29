import { useState, type FormEvent } from 'react';
import { COUNTRIES, LY_CITIES } from '../lib/places';
import { later, saveProfile, useProfile } from '../lib/profile';
import { go } from '../router';

const OTHER = 'other';
const listed = (c: string) => (LY_CITIES as readonly string[]).includes(c);

/** first: تظهر مكان الرئيسية عند أول فتح، ومعها «لاحقاً». */
export function Register({ first = false }: { first?: boolean }) {
  const { me } = useProfile();
  return <Form key={me?.phone ?? ''} first={first} />;
}

function Form({ first }: { first: boolean }) {
  const { me } = useProfile();
  const [name, setName] = useState(me?.name ?? '');
  const [phone, setPhone] = useState(me?.phone ?? '');
  const [country, setCountry] = useState(me?.country ?? 'LY');
  const [pick, setPick] = useState(!me || me.country !== 'LY' ? '' : listed(me.city) ? me.city : OTHER);
  const [typed, setTyped] = useState(me && !(me.country === 'LY' && listed(me.city)) ? me.city : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ly = country === 'LY';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const bad = await saveProfile({ name, phone, country, city: ly && pick !== OTHER ? pick : typed });
    if (!bad) return go(first ? '/' : '/me');
    setError(bad);
    setBusy(false);
  };
  return (
    <div className="page read">
      <h1>{me ? 'تعديل بياناتك' : first ? 'أهلاً بك، عرّفنا بنفسك' : 'التسجيل'}</h1>
      <form className="pay" onSubmit={(e) => void submit(e)}>
        <label className="in">الاسم<input required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="in">الدولة
          <select autoComplete="country" value={country} onChange={(e) => { setCountry(e.target.value); setPick(''); setTyped(''); }}>
            {Object.entries(COUNTRIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {ly && (
          <label className="in">المدينة
            <select required value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="" disabled>اختر مدينتك</option>
              {LY_CITIES.map((c) => <option key={c}>{c}</option>)}
              <option value={OTHER}>مدينة أخرى</option>
            </select>
          </label>
        )}
        {(!ly || pick === OTHER) && <label className="in">{country === 'ZZ' ? 'الدولة والمدينة' : ly ? 'اسم مدينتك' : 'المدينة'}<input required maxLength={60} value={typed} onChange={(e) => setTyped(e.target.value)} /></label>}
        <label className="in">رقم الهاتف<input required dir="ltr" type="tel" inputMode="tel" autoComplete="tel" maxLength={25} placeholder={ly ? '0912345678' : '+21612345678'} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <p className="mut"><small>تصل هذه البيانات إلى إدارة ليبيا برو لتعرف عدد المستخدمين ومدنهم، ولتتواصل معك بخصوص التطبيق. يمكنك تعديلها أو حذفها من «حسابي».</small></p>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="acts">
          <button className="btn" disabled={busy}>{busy ? 'جارٍ الحفظ…' : me ? 'احفظ' : 'سجّل'}</button>
          <button type="button" className="link" onClick={() => (first ? later() : go('/me'))}>{first ? 'لاحقاً' : 'رجوع'}</button>
        </div>
      </form>
    </div>
  );
}
