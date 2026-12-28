import { Link } from '../router';
export const NotFound = () => (
  <div className="page read">
    <h1>الصفحة غير موجودة</h1>
    <p>ربما تغيّر الرابط أو كُتب خطأ.</p>
    <Link className="btn" href="/lessons">اذهب إلى الدروس</Link>
  </div>
);
