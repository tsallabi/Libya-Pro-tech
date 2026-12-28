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
      ["رسائل اليوم", f.today_n + s.today_n], ["مشتركون حالياً", active.length]].map(([k, v]) => `<div class="adm-kpi"><span>${k}</span><b dir="ltr">${v}</b></div>`).join("");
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
    $("#ai-orders").innerHTML = d.orders.length ? `<table class="adm-table"><thead><tr><th>التاريخ</th><th>الاسم</th><th>الهاتف</th><th>المدة</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead><tbody>${
      d.orders.map(o => `<tr><td dir="ltr">${date(o.ts)}</td><td>${esc(o.name)}</td><td dir="ltr">${esc(o.phone)}</td><td>${esc((d.plans[o.plan] || {}).title || o.plan)}</td><td>${o.amount} د.ل</td><td>${o.status === "failed" ? "فشل الدفع" : o.method === "manual" ? "ينتظر الدفع بالواتساب" : "لم يكتمل"}${o.note ? `<br><small class="mut" dir="ltr">${esc(o.note)}</small>` : ""}</td>
        <td><button class="adm-ghost" data-ai="paid" data-id="${esc(o.id)}">وصلني المبلغ</button></td></tr>`).join("")}</tbody></table>` : `<p class="adm-empty">لا توجد طلبات معلّقة.</p>`;
    $$("[data-ai]").forEach(b => b.onclick = async () => {
      const ask = { cancel: "إيقاف هذا الاشتراك؟ يعود المشترك إلى الخطة المجانية.", devices: "فصل كل الأجهزة؟ يُدخل المشترك الرمز من جديد.", resume: "إعادة تفعيل الاشتراك؟", paid: "تأكيد استلام المبلغ وتفعيل الاشتراك؟" }[b.dataset.ai];
      if (!confirm(ask)) return;
      try { await post({ action: b.dataset.ai, id: b.dataset.id }); } catch (e) { alert(e.message); }
      window.loadAi();
    });
  };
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
