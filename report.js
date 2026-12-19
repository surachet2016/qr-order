(() => {
'use strict';
const SHOP = (new URLSearchParams(location.search).get('s') || 'demo').toLowerCase().replace(/[^a-z0-9-]/g, '');
const withShop = u => u + (u.includes('?') ? '&' : '?') + 's=' + encodeURIComponent(SHOP);
document.querySelectorAll('a[href$=".html"]').forEach(a => a.href = withShop(a.getAttribute('href')));
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => '฿' + Math.round(Number(n) || 0).toLocaleString('th-TH');
const TM = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const thDate = s => { const [y, m, d] = s.split('-'); return `${+d} ${TM[+m - 1]} ${+y + 543}`; };
let last = null;

async function api(action, q = '') {
  const r = await fetch(withShop('api.php') + '&action=' + action + q, {credentials: 'same-origin', cache: 'no-store'});
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = withShop('login.html'); throw Error('กรุณาเข้าสู่ระบบ'); }
  if (r.status === 403) { location.href = withShop('staff.html'); throw Error('เฉพาะเจ้าของร้าน'); }
  if (!r.ok || j.success === false) throw Error(j.error || 'เกิดข้อผิดพลาด');
  return j;
}

function range(key) {
  const t = new Date(), d = new Date(t);
  if (key === 'today') return [ymd(t), ymd(t)];
  if (key === '7' || key === '30') { d.setDate(d.getDate() - (+key - 1)); return [ymd(d), ymd(t)]; }
  if (key === 'month') return [ymd(new Date(t.getFullYear(), t.getMonth(), 1)), ymd(t)];
  if (key === 'lastmonth') return [ymd(new Date(t.getFullYear(), t.getMonth() - 1, 1)), ymd(new Date(t.getFullYear(), t.getMonth(), 0))];
  if (key === 'year') return [ymd(new Date(t.getFullYear(), 0, 1)), ymd(t)];
}

function bars(el, axis, data, labelEvery = 1) {
  $(el).parentElement.style.setProperty('--plot-min', `${data.length * (el === '#monthly' ? 38 : 20)}px`);
  const max = Math.max(1, ...data.map(x => x.v));
  $(el).innerHTML = data.map(x => `<div class="bar" style="height:${Math.max(x.v ? 2 : 0, x.v / max * 100)}%" title="${esc(x.t)}: ${money(x.v)} (${x.n} ออเดอร์)">${x.v === max && x.v ? `<span>${money(x.v)}</span>` : ''}</div>`).join('') || '<p class="muted">ไม่มีข้อมูล</p>';
  $(axis).innerHTML = data.map((x, i) => `<div>${i % labelEvery === 0 ? esc(x.l) : ''}</div>`).join('');
}

function change(cur, prev) {
  if (!prev) return cur ? '<small class="up">ใหม่</small>' : '<small>&nbsp;</small>';
  const p = (cur - prev) / prev * 100;
  return `<small class="${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(0)}%</small>`;
}

function topList(el, items, key) {
  const list = [...items].sort((a, b) => b[key] - a[key] || b.sales - a.sales).slice(0, 5);
  const max = Math.max(1, ...list.map(x => +x[key]));
  $(el).innerHTML = list.map(x => `<li><div><strong>${esc(x.name)}</strong><div class="meter"><i style="width:${x[key] / max * 100}%"></i></div></div>
    <div style="text-align:right"><strong>${key === 'qty' ? (+x.qty).toLocaleString('th-TH') + ' ชิ้น' : money(x.sales)}</strong><br><small class="muted">${key === 'qty' ? money(x.sales) : (+x.qty).toLocaleString('th-TH') + ' ชิ้น'}</small></div></li>`).join('') || '<p class="muted">ยังไม่มียอดขายในช่วงนี้</p>';
}

async function load(from, to) {
  try {
    const j = await api('report', `&from=${from}&to=${to}`); last = j;
    $('#from').value = from; $('#to').value = to;
    const k = j.kpi, avg = x => x.orders ? x.sales / x.orders : 0;
    $('#kpis').innerHTML = [
      ['ยอดขายวันนี้', money(k.today.sales), `${k.today.orders} ออเดอร์ · เทียบเมื่อวาน ` + change(+k.today.sales, +k.yesterday.sales)],
      ['ยอดขายเดือนนี้', money(k.month.sales), `${k.month.orders} ออเดอร์ · เทียบเดือนก่อน ` + change(+k.month.sales, +k.last_month.sales)],
      ['ยอดขายปีนี้', money(k.year.sales), `${k.year.orders} ออเดอร์`],
      ['เฉลี่ยต่อออเดอร์ (ช่วงที่เลือก)', money(avg(k.range)), `${k.range.orders} ออเดอร์`]
    ].map(([t, v, s]) => `<div class="stat kpi"><span>${t}</span><strong>${v}</strong><small>${s}</small></div>`).join('');
    $('#range-sum').innerHTML = `${thDate(from)} – ${thDate(to)}: ยอดขาย <b>${money(k.range.sales)}</b> จาก <b>${k.range.orders}</b> ออเดอร์` + (+k.cancelled_range.orders ? ` · ยกเลิก ${k.cancelled_range.orders} ออเดอร์ (${money(k.cancelled_range.sales)}) ไม่นับรวม` : '');
    // daily bars with zero-filled days
    const map = Object.fromEntries(j.daily.map(x => [x.d, x])), days = [];
    for (let d = new Date(from + 'T00:00:00'); ymd(d) <= to && days.length < 400; d.setDate(d.getDate() + 1)) {
      const key = ymd(d), x = map[key]; days.push({t: thDate(key), l: `${d.getDate()}/${d.getMonth() + 1}`, v: x ? +x.sales : 0, n: x ? +x.orders : 0});
    }
    bars('#daily', '#daily-x', days, Math.ceil(days.length / 15));
    topList('#top-qty', j.items, 'qty'); topList('#top-sales', j.items, 'sales');
    // low sellers
    const low = [...j.items].sort((a, b) => a.qty - b.qty).slice(0, 3).filter(x => j.items.length > 5);
    $('#low').innerHTML = (j.unsold.length ? `<p><b>ยังไม่มีคนสั่งเลย (${j.unsold.length})</b><br>${j.unsold.map(esc).join(', ')}</p>` : '') +
      (low.length ? `<p><b>ขายน้อยที่สุด</b><br>${low.map(x => `${esc(x.name)} (${x.qty} ชิ้น)`).join(', ')}</p>` : '') || '<p class="muted">—</p>';
    const top = [...j.items].sort((a, b) => b.qty - a.qty)[0];
    const hr = [...j.hours].sort((a, b) => b.orders - a.orders)[0];
    $('#advice').innerHTML = '💡 ' + [
      top ? `<b>${esc(top.name)}</b> ขายดีที่สุด — ควรมีของพร้อมเสมอ และตั้งเป็น "เมนูแนะนำ"` : 'ยังไม่มีข้อมูลพอให้คำแนะนำ',
      hr ? `ลูกค้าสั่งมากที่สุดช่วง <b>${hr.h}:00–${hr.h + 1}:00 น.</b> — เตรียมวัตถุดิบและพนักงานก่อนช่วงนี้` : '',
      j.unsold.length ? `เมนูที่ไม่มีคนสั่ง ลองเพิ่มรูป ปรับราคา จัดโปรคู่กับเมนูขายดี หรือพิจารณาถอดออก` : ''
    ].filter(Boolean).join('<br>');
    const hmap = Object.fromEntries(j.hours.map(x => [x.h, x]));
    const hs = []; for (let h = 0; h < 24; h++) if (hmap[h] || (h >= 6 && h <= 21)) hs.push({t: `${h}:00`, l: String(h), v: hmap[h] ? +hmap[h].sales : 0, n: hmap[h] ? +hmap[h].orders : 0});
    bars('#hours', '#hours-x', hs, 2);
    const mm = j.monthly.map(x => { const [y, m] = x.m.split('-'); return {t: `${TM[+m - 1]} ${+y + 543}`, l: TM[+m - 1], v: +x.sales, n: +x.orders}; });
    bars('#monthly', '#monthly-x', mm);
    $('#monthly-t').innerHTML = '<tr><th>เดือน</th><th>ออเดอร์</th><th>ยอดขาย</th></tr>' + [...mm].reverse().map(x => `<tr><td>${esc(x.t)}</td><td>${x.n}</td><td>${money(x.v)}</td></tr>`).join('');
    $('#yearly').innerHTML = '<tr><th>ปี</th><th>ออเดอร์</th><th>ยอดขาย</th></tr>' + (j.yearly.map(x => `<tr><td>พ.ศ. ${+x.y + 543}</td><td>${x.orders}</td><td>${money(x.sales)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">ยังไม่มีข้อมูล</td></tr>');
    $('#allitems').innerHTML = '<tr><th>เมนู</th><th>ชิ้น</th><th>ยอดขาย</th></tr>' + (j.items.map(x => `<tr><td>${esc(x.name)}</td><td>${x.qty}</td><td>${money(x.sales)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">ไม่มีข้อมูล</td></tr>');
    $('#alert').textContent = '';
  } catch (e) { $('#alert').textContent = e.message; }
}

function pick(key) {
  document.querySelectorAll('#ranges [data-r]').forEach(b => b.classList.toggle('selected', b.dataset.r === key));
  const [f, t] = range(key); load(f, t);
}
$('#ranges').onclick = e => { const b = e.target.closest('[data-r]'); if (b) pick(b.dataset.r); };
$('#apply').onclick = () => { document.querySelectorAll('#ranges [data-r]').forEach(b => b.classList.remove('selected')); if ($('#from').value && $('#to').value) load($('#from').value, $('#to').value); };
$('#csv').onclick = () => {
  if (!last) return;
  const rows = [['ช่วง', last.from + ' ถึง ' + last.to], [], ['วันที่', 'ออเดอร์', 'ยอดขาย'], ...last.daily.map(x => [x.d, x.orders, x.sales]), [], ['เมนู', 'จำนวนชิ้น', 'ยอดขาย'], ...last.items.map(x => [x.name, x.qty, x.sales])];
  const csv = '\ufeff' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], {type: 'text/csv'})); a.download = `sales-${SHOP}-${last.from}_${last.to}.csv`; a.click();
};
$('#logout').onclick = async () => { try { await fetch(withShop('api.php') + '&action=logout', {method: 'POST', headers: {'X-Requested-With': 'XMLHttpRequest'}}); } finally { location.href = withShop('login.html'); } };
api('me').then(m => { if (window.qrBrand) qrBrand.apply(m.brand); $('#shopname').textContent = m.shop + ' — สรุปยอดขายและเมนูขายดี'; document.title = 'รายงานยอดขาย · ' + m.shop; if (m.role !== 'owner') location.href = withShop('staff.html'); else pick('30'); }).catch(e => $('#alert').textContent = e.message);
})();
