/* لوحة التحكم — تبويب تطبيق AI: المصروف وسقفه، والاشتراكات ورموزها */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const post = async b => {
    const r = await fetch("/api/admin/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "تعذّر الحفظ"); return d;
  };
  const usd = m => "$" + (m / 1e6).toFixed(2);
  const date = t => new Date(t).toLocaleDateString("en-GB");
  const say = (el, text, ok) => { el.hidden = false; el.style.color = ok ? "" : "#B42318"; el.textContent = text; };
  const make = $("#ai-new"), capsForm = $("#ai-caps");

  window.loadAi = async () => {
    const r = await fetch("/api/admin/ai");
    if (!r.ok) { $("#ai-note").textContent = "تعذّر تحميل بيانات التطبيق."; return; }
    const d = await r.json();
    const pool = k => d.spend.find(x => x.pool === k) || { micro: 0, n: 0, today: 0, today_n: 0 };
    const f = pool("free"), s = pool("subs"), active = d.subs.filter(x => x.status === "active" && x.ends > d.now);
    $("#ai-kpis").innerHTML = [["مصروف المجانيين هذا الشهر", `${usd(f.micro)} / $${d.caps.ai_cap_free}`], ["مصروف المشتركين هذا الشهر", `${usd(s.micro)} / $${d.caps.ai_cap_subs}`],
      ["رسائل اليوم", f.today_n + s.today_n], ["مشتركون بمقابل حالياً", active.length], ["المسجّلون", d.people.length], ["مسجّلون جدد هذا الأسبوع", d.people.filter(x => x.ts > d.now - 7 * 864e5).length]].map(([k, v]) => `<div class="adm-kpi"><span>${k}</span><b dir="ltr">${v}</b></div>`).join("");
    const near = [["المجانيين", f.micro, d.caps.ai_cap_free], ["المشتركين", s.micro, d.caps.ai_cap_subs]].filter(([, m, c]) => m >= c * 8e5).map(([k]) => k);
    $("#ai-note").textContent = (d.live ? "الردود حقيقية: مفتاح Claude مضاف." : "الردود تجريبية: مفتاح Claude غير مضاف، ولا يوجد مصروف.")
      + ` يُحسب الشهر من ${d.from}.` + (near.length ? ` تنبيه: مصروف ${near.join(" و")} تجاوز 80% من السقف.` : "");
    make.plan.innerHTML = Object.entries(d.plans).map(([k, p]) => `<option value="${k}">${p.title}، ${p.lyd} ديناراً</option>`).join("");
    for (const [k, v] of Object.entries(d.caps)) capsForm.elements[k].value = v;
    $("#ai-subs").innerHTML = d.subs.length ? `<table class="adm-table"><thead><tr><th>الاسم</th><th>الهاتف</th><th>المدة</th><th>مجموع المدفوع</th><th>الدفع</th><th>ينتهي</th><th>الأجهزة</th><th>الرمز</th><th>الحالة</th><th></th></tr></thead><tbody>${
      d.subs.map(x => {
        const on = x.status === "active", old = x.ends <= d.now;
        const wa = `https://wa.me/${String(x.phone).replace(/\D/g, "").replace(/^0/, "218")}?text=${encodeURIComponent(`مرحباً ${x.name}، تم تفعيل اشتراكك في ليبيا برو AI حتى ${date(x.ends)}.\nالرمز: ${x.code}\nافتح «حسابي» وأدخل الرمز: https://libyaprotech.com/ai/me`)}`;
        return `<tr><td>${esc(x.name)}</td><td dir="ltr">${esc(x.phone)}</td><td>${esc((d.plans[x.plan] || {}).title || x.plan)}</td><td>${x.amount} د.ل</td><td>${x.paid_by === "mypay" ? "ماي باي" : "يدوي"}</td><td dir="ltr">${date(x.ends)}</td><td>${x.devices} من 2</td>
        <td dir="ltr"><b>${esc(x.code)}</b></td><td>${!on ? "موقوف" : old ? "منتهٍ" : "فعّال"}</td>
        <td>${on && !old && x.phone ? `<a class="adm-ghost" href="${wa}" target="_blank" rel="noopener">أرسل الرمز واتساب</a> ` : ""}${x.devices ? `<button class="adm-ghost" data-ai="devices" data-id="${x.id}">فصل الأجهزة</button> ` : ""}<button class="adm-ghost" data-ai="${on ? "cancel" : "resume"}" data-id="${x.id}">${on ? "إيقاف" : "إعادة التفعيل"}</button></td></tr>`;
      }).join("")}</tbody></table>` : `<p class="adm-empty">لا يوجد مشتركون بعد.</p>`;
    showPeople(d.people);
    $("#ai-orders").innerHTML = d.orders.length ? `<table class="adm-table"><thead><tr><th>التاريخ</th><th>الاسم</th><th>الهاتف</th><th>المدة</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead><tbody>${
      d.orders.map(o => `<tr><td dir="ltr">${date(o.ts)}</td><td>${esc(o.name)}</td><td dir="ltr">${esc(o.phone)}</td><td>${esc((d.plans[o.plan] || {}).title || o.plan)}</td><td>${o.amount} د.ل</td><td>${o.status === "failed" ? "فشل الدفع" : o.method === "manual" ? "ينتظر الدفع بالواتساب" : "لم يكتمل"}${o.note ? `<br><small class="mut" dir="ltr">${esc(o.note)}</small>` : ""}</td>
        <td><button class="adm-ghost" data-ai="paid" data-id="${esc(o.id)}">وصلني المبلغ</button></td></tr>`).join("")}</tbody></table>` : `<p class="adm-empty">لا توجد طلبات معلّقة.</p>`;
    bind();
  };
  function bind() {
    $$("[data-ai]").forEach(b => b.onclick = async () => {
      const ask = { cancel: "إيقاف هذا الاشتراك؟ يعود المشترك إلى الخطة المجانية.", devices: "فصل كل الأجهزة؟ يُدخل المشترك الرمز من جديد.", resume: "إعادة تفعيل الاشتراك؟", paid: "تأكيد استلام المبلغ وتفعيل الاشتراك؟", forget: "حذف بيانات هذا المسجّل نهائياً؟ لا يتأثر اشتراكه." }[b.dataset.ai];
      if (!confirm(ask)) return;
      try { await post({ action: b.dataset.ai, id: b.dataset.id }); } catch (e) { alert(e.message); }
      window.loadAi();
    });
  }

  /* المسجّلون: العدد حسب المدينة والدولة، والقائمة، وملف Excel */
  let people = [];
  const bars = (el, list) => {
    const by = new Map(); list.forEach(k => by.set(k, (by.get(k) || 0) + 1));
    const rows = [...by].sort((a, b) => b[1] - a[1]), max = rows.length ? rows[0][1] : 1;
    el.innerHTML = rows.length ? '<div class="adm-bars">' + rows.map(([k, n]) => `<div class="adm-bar"><span class="k">${esc(k)}</span><em>${n}</em><i><s data-w="${100 * n / max}"></s></i></div>`).join("") + "</div>" : '<p class="adm-empty">لا يوجد مسجّلون بعد.</p>';
    el.querySelectorAll("s[data-w]").forEach(s => { s.style.width = s.dataset.w + "%"; });
  };
  const list = () => {
    const f = $("#ai-find").value.trim().toLowerCase();
    const rows = people.filter(x => !f || [x.name, x.phone, x.city, x.country].join(" ").toLowerCase().includes(f));
    $("#ai-people").innerHTML = rows.length ? `<table class="adm-table"><thead><tr><th>تاريخ التسجيل</th><th>الاسم</th><th>الهاتف</th><th>المدينة</th><th>الدولة</th><th>الخطة</th><th></th></tr></thead><tbody>${
      rows.slice(0, 300).map(x => `<tr><td dir="ltr">${date(x.ts)}</td><td>${esc(x.name)}</td><td dir="ltr">${esc(x.phone)}</td><td>${esc(x.city)}</td><td>${esc(x.country)}</td><td>${x.sub ? "مشترك" : "مجاني"}</td>
      <td><a class="adm-ghost" href="https://wa.me/${String(x.phone).replace(/\D/g, "").replace(/^0/, "218")}" target="_blank" rel="noopener">واتساب</a> <button class="adm-ghost" type="button" data-ai="forget" data-id="${esc(x.phone)}">حذف</button></td></tr>`).join("")}</tbody></table>${rows.length > 300 ? `<p class="mut">يظهر أحدث 300 من ${rows.length}. الملف يحوي الجميع.</p>` : ""}` : `<p class="adm-empty">${people.length ? "لا نتائج." : "لا يوجد مسجّلون بعد."}</p>`;
    bind();
  };
  function showPeople(d) {
    people = d;
    const ly = d.filter(x => x.country === "ليبيا");
    $("#ai-people-note").textContent = d.length ? `العدد ${d.length}: من ليبيا ${ly.length}، ومن خارجها ${d.length - ly.length}. كل رقم هاتف يُعدّ مرة واحدة. البيانات كما كتبها أصحابها.` : "عندما يسجّل أول مستخدم تظهر الأعداد هنا.";
    bars($("#ai-cities"), ly.map(x => x.city)); bars($("#ai-countries"), d.map(x => x.country));
    $("#ai-csv").disabled = !d.length; list();
  }
  $("#ai-find").addEventListener("input", list);
  $("#ai-csv").addEventListener("click", () => {
    /* ما يبدأ بـ = أو + أو - أو @ يعامله Excel معادلةً: نسبقه بمسافة ليبقى نصاً */
    const cell = v => `"${String(v == null ? "" : v).replace(/^(?=[=+\-@\t\r])/, " ").replace(/"/g, '""')}"`;
    const rows = [["تاريخ التسجيل", "الاسم", "الهاتف", "المدينة", "الدولة", "الخطة"], ...people.map(x => [date(x.ts), x.name, x.phone, x.city, x.country, x.sub ? "مشترك" : "مجاني"])];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = "libyapro-ai-users.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  make.addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const d = await post({ action: "create", name: make.elements.name.value, phone: make.phone.value, plan: make.plan.value, amount: make.amount.value });
      make.reset(); await window.loadAi(); say($("#ai-new-ok"), "الرمز: " + d.code, true);
    } catch (x) { say($("#ai-new-ok"), x.message, false); }
  });
  capsForm.addEventListener("submit", async e => {
    e.preventDefault();
    try { await post({ action: "caps", ...Object.fromEntries(new FormData(capsForm)) }); await window.loadAi(); say($("#ai-caps-ok"), "حُفظ ✓", true); }
    catch (x) { say($("#ai-caps-ok"), x.message, false); }
  });
})();
