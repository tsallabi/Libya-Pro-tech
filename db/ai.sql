-- تطبيق ليبيا برو AI: حدود الرسائل، وسقف التكلفة، والاشتراكات. آمن للتشغيل أكثر من مرة.
-- التطبيق:  npx wrangler d1 execute libyapro-analytics --remote --file=db/ai.sql
-- لا يُحفظ هنا نص أي رسالة: العدد والتكلفة فقط. micro = جزء من مليون من الدولار.
CREATE TABLE IF NOT EXISTS ai_msgs (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, day TEXT NOT NULL,
  who TEXT NOT NULL, ip TEXT NOT NULL, pool TEXT NOT NULL, tier TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
  micro INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_ai_who ON ai_msgs(who, ts);
CREATE INDEX IF NOT EXISTS ix_ai_ip ON ai_msgs(ip, day);
-- مجموع كل يوم لكل حصة، حتى لا نجمع آلاف الصفوف مع كل رسالة
CREATE TABLE IF NOT EXISTS ai_spend (pool TEXT NOT NULL, day TEXT NOT NULL, micro INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (pool, day));
CREATE TRIGGER IF NOT EXISTS ai_msgs_add AFTER INSERT ON ai_msgs BEGIN
  INSERT INTO ai_spend (pool, day, micro, n) VALUES (NEW.pool, NEW.day, NEW.micro, 1)
    ON CONFLICT(pool, day) DO UPDATE SET micro = micro + NEW.micro, n = n + 1;
END;
CREATE TRIGGER IF NOT EXISTS ai_msgs_fix AFTER UPDATE OF micro, status ON ai_msgs BEGIN
  UPDATE ai_spend SET micro = micro + NEW.micro - OLD.micro, n = n + (OLD.status = 'failed') - (NEW.status = 'failed')
    WHERE pool = NEW.pool AND day = NEW.day;
END;
CREATE TABLE IF NOT EXISTS ai_subs (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, code TEXT NOT NULL UNIQUE,
  name TEXT, phone TEXT, plan TEXT NOT NULL, amount REAL, starts INTEGER NOT NULL, ends INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', paid_by TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS ai_devices (uid TEXT PRIMARY KEY, sub_id INTEGER NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS ix_ai_dev ON ai_devices(sub_id);
-- طلبات الدفع. id عشوائي لا يُخمَّن، وهو نفسه مرجع الدفعة عند ماي باي
CREATE TABLE IF NOT EXISTS ai_orders (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, uid TEXT NOT NULL, ip TEXT NOT NULL, plan TEXT NOT NULL,
  amount REAL NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, method TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  token TEXT, sub_id INTEGER, note TEXT);
CREATE INDEX IF NOT EXISTS ix_ai_ord ON ai_orders(ts);
-- محادثات المشتركين الذين فعّلوا الحفظ فقط. data = NULL محادثة محذوفة. تُحذف كلها بعد 90 يوماً من انتهاء الاشتراك
CREATE TABLE IF NOT EXISTS ai_convs (sub_id INTEGER NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, rev INTEGER NOT NULL, data TEXT, PRIMARY KEY (sub_id, id));
-- المسجّلون: صف لكل جهاز. الشخص الواحد يُعدّ برقم هاتفه. ip بصمة يومية لا العنوان نفسه. الهاتف غير موثّق برسالة
CREATE TABLE IF NOT EXISTS ai_users (uid TEXT PRIMARY KEY, ts INTEGER NOT NULL, upd INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
  country TEXT NOT NULL, city TEXT NOT NULL, ip TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_ai_usr_phone ON ai_users(phone);
CREATE INDEX IF NOT EXISTS ix_ai_usr_ip ON ai_users(ip);
