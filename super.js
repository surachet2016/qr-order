(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => new Intl.NumberFormat('th-TH', {style:'currency', currency:'THB', maximumFractionDigits:0}).format(Number(n) || 0);
let shops = [], today = '', editing = null, feeRate = 1, billSlug = null;
const TM = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const monthTh = m => { const [y, n] = m.split('-'); return `${TM[+n - 1]} ${+y + 543}`; };
const baht = n => '฿' + (Number(n) || 0).toLocaleString('th-TH', {maximumFractionDigits: 2});

async function api(action, data, qs = '') {
  const opt = data === undefined ? {} : {method:'POST', headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'}, body:JSON.stringify(data)};
  const r = await fetch('super-api.php?action=' + encodeURIComponent(action) + qs, {credentials:'same-origin', cache:'no-store', ...opt});
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && action !== 'login') { show(false); throw Error('กรุณาเข้าสู่ระบบ'); }
  if (!r.ok || j.success === false) throw Error(j.error || 'เกิดข้อผิดพลาด');
  return j;
}
const say = (m, ok) => { const a = $('#alert'); a.textContent = m || ''; a.style.color = ok ? '#067647' : '#b42318'; };
function show(app) { $('#app').hidden = !app; $('#login-box').hidden = app; if (!app) $('#pw').focus(); }

const daysLeft = d => d ? Math.round((new Date(d + 'T00:00:00') - new Date(today + 'T00:00:00')) / 864e5) : null;
const isNew = s => s.created_at && daysLeft(String(s.created_at).slice(0, 10)) >= -7;
function state(s) {
  if (s.status !== 'active') return ['suspended', '<span class="badge b-off">ระงับ</span>'];
  if (s.billing?.in_trial && !s.expires_at) return ['trial', `<span class="badge b-trial">ช่วงฟรี เหลือ ${s.billing.trial_days_left} วัน</span>`];
  const d = daysLeft(s.expires_at);
  if (d !== null && d < 0) return ['expired', `<span class="badge b-off">หมดอายุ ${-d} วันแล้ว</span>`];
  if (d !== null && d <= 14) return ['expiring', `<span class="badge b-warn">เหลือ ${d} วัน</span>`];
  return ['active', `<span class="badge b-on">ใช้งาน</span>${d !== null ? ` <small>ถึง ${esc(s.expires_at)}</small>` : ' <small>ไม่มีวันหมดอายุ</small>'}`];
}

async function load() {
  try {
    const j = await api('shops'); shops = j.shops; today = j.today; feeRate = j.fee_rate ?? 1; show(true); draw(); say(''); if (document.activeElement !== $('#fee-rate')) $('#fee-rate').value = feeRate; drawPlatformPP(j); const ct = j.contact || {}; [['#ct-line', ct.line], ['#ct-phone', ct.phone], ['#ct-email', ct.email]].forEach(([k, v]) => { if (document.activeElement !== $(k)) $(k).value = v || ''; }); if (document.activeElement !== $('#gcid')) $('#gcid').value = j.google_client_id || ''; $('#cfg-status').textContent = j.google_client_id ? '✅ ตั้งค่าแล้ว — ลูกค้าทุกร้านใช้ Login with Google ได้' : '⚠️ ยังไม่ได้ตั้งค่า — หน้าสั่งส่งถึงบ้านจะยังใช้ไม่ได้';
  } catch (e) { if (!$('#app').hidden) say(e.message); }
}

function draw() {
  const act = shops.filter(s => ['active', 'expiring', 'trial'].includes(state(s)[0])), trial = shops.filter(s => state(s)[0] === 'trial').length, fresh = shops.filter(isNew).length, paying = shops.filter(s => ['active', 'expiring'].includes(state(s)[0])).length;
  const sum = k => shops.reduce((n, s) => n + (s.stats?.[k] || 0), 0);
  const feeNow = shops.reduce((n, s) => n + (s.billing?.current?.amount || 0), 0), feeDue = shops.reduce((n, s) => n + (s.billing?.due || 0), 0), feeOver = shops.reduce((n, s) => n + (s.billing?.overdue || 0), 0), overShops = shops.filter(s => s.billing?.overdue > 0).length, slips = shops.reduce((n, s) => n + (s.billing?.pending_slips || 0), 0);
  $('#kpis').innerHTML = [['ร้านทั้งหมด', shops.length], ['สมัครใหม่ 7 วัน', fresh, fresh ? 'new' : ''], ['ช่วงทดลองฟรี', trial], ['ร้านที่คิดค่าบริการ', paying], ['ใช้งานอยู่', act.length], ['ออเดอร์วันนี้ (ทุกร้าน)', sum('orders_today')], ['ยอดขายวันนี้ (ทุกร้าน)', money(sum('sales_today'))], ['ค่าบริการเดือนนี้ (ทุกร้าน)', baht(feeNow), 'fee'], ['ค้างชำระรวม', baht(feeDue), 'fee'], ['เกินกำหนดชำระ' + (overShops ? ` (${overShops} ร้าน)` : ''), baht(feeOver), feeOver ? 'fee over' : 'fee'], ['สลิปรอตรวจ', slips, slips ? 'fee wait' : 'fee']]
    .map(([k, v, c]) => `<div class="stat ${c || ''}"><strong>${v}</strong><span>${k}</span></div>`).join('');
  const q = $('#q').value.trim().toLowerCase(), f = $('#f').value;
  const list = shops.filter(s => (!q || [s.name, s.slug, s.email, s.phone, s.owner_name].some(v => String(v || '').toLowerCase().includes(q))) && (!f || (f === 'new' ? isNew(s) : f === 'active' ? ['active', 'trial'].includes(state(s)[0]) : state(s)[0] === f)));
  $('#shops').innerHTML = list.map(s => {
    const st = s.stats || {}, [, badge] = state(s);
    return `<div class="shop">
      <div><strong>${esc(s.name)}</strong> ${badge}${s.source === 'signup' ? ' <span class="badge b-new">สมัครเอง</span>' : ''}<small>รหัส: ${esc(s.slug)}${s.plan ? ' · ' + esc(s.plan) : ''} · สมัคร ${esc(String(s.created_at || '').slice(0, 10) || '—')}</small>${s.owner_name || s.phone || s.email ? `<small>👤 ${esc([s.owner_name, s.phone, s.email].filter(Boolean).join(' · '))}</small>` : s.contact ? `<small>${esc(s.contact)}</small>` : ''}${s.note ? `<small>📝 ${esc(s.note)}</small>` : ''}</div>
      <div><small>วันนี้</small><strong>${st.orders_today || 0} ออเดอร์ · ${money(st.sales_today)}</strong><small>เดือนนี้ ${money(st.sales_month)}</small><small>ค่าบริการเดือนนี้ ${baht(s.billing?.current?.amount)} (${s.billing?.current?.orders || 0} ออเดอร์)</small>${s.billing?.due ? `<small class="fee-note">ค้างชำระ ${baht(s.billing.due)} (${s.billing.due_months} เดือน)</small>` : ''}${s.billing?.overdue ? `<small><span class="badge b-off">เกินกำหนด ${baht(s.billing.overdue)}</span></small>` : ''}${s.billing?.pending_slips ? `<small><span class="badge b-slip">🧾 สลิปรอตรวจ ${s.billing.pending_slips}</span></small>` : ''}</div>
      <div><small>โต๊ะ ${st.tables || 0} (มีลูกค้า ${st.open_tables || 0}) · เมนู ${st.items || 0}</small><small>ออเดอร์ล่าสุด: ${esc(st.last_order || '—')}</small></div>
      <div class="acts">
        <button class="button" data-a="open" data-s="${esc(s.slug)}">เข้าหลังร้าน</button>
        <button class="ghost" data-a="bill" data-s="${esc(s.slug)}">ค่าบริการ</button>
        <button class="ghost" data-a="edit" data-s="${esc(s.slug)}">แก้ไข/ต่ออายุ</button>
        <button class="ghost" data-a="pw-owner" data-s="${esc(s.slug)}">รีเซ็ตรหัสเจ้าของ</button>
        <button class="ghost" data-a="pw-staff" data-s="${esc(s.slug)}">รีเซ็ตรหัสพนักงาน</button>
        <button class="ghost" data-a="links" data-s="${esc(s.slug)}">ลิงก์</button>
        <button class="danger" data-a="delete" data-s="${esc(s.slug)}">ลบ</button>
      </div></div>`;
  }).join('') || '<div class="empty">ยังไม่มีร้าน</div>';
}

const STATUS = {current: '<span class="badge b-warn">กำลังนับ</span>', due: '<span class="badge b-warn">รอชำระ</span>', overdue: '<span class="badge b-off">เกินกำหนด</span>', submitted: '<span class="badge b-slip">สลิปรอตรวจ</span>', paid: '<span class="badge b-on">จ่ายแล้ว</span>', none: '<span class="small">ไม่มีออเดอร์</span>'};
const fmtD = s => { const [y, m, d] = String(s).split('-'); return `${+d} ${TM[+m - 1]} ${+y + 543}`; };
function drawBill(j) {
  $('#bill-title').textContent = 'ค่าบริการ · ' + j.shop.name;
  $('#bill-sum').innerHTML = `อัตราปัจจุบัน <b>${baht(j.rate)}</b> ต่อออเดอร์ · เดือนนี้ <b>${baht(j.current.amount)}</b> (${j.current.orders} ออเดอร์) · ค้างชำระ <b>${baht(j.due)}</b>`;
  $('#bill-t').innerHTML = '<tr><th>เดือน</th><th>ออเดอร์</th><th>ยอด</th><th>สถานะ</th><th></th></tr>' + j.months.map(m => `<tr data-month="${esc(m.month)}"><td>${esc(monthTh(m.month))}</td><td>${m.orders}</td><td>${baht(m.amount)}${m.status === 'paid' && m.rate !== j.rate ? ` <small class="small">(${baht(m.rate)}/ออเดอร์)</small>` : ''}</td><td>${STATUS[m.status] || ''}${m.paid_at ? `<br><small class="small">${esc(m.paid_at.slice(0, 10))}</small>` : ['due', 'overdue', 'submitted'].includes(m.status) ? `<br><small class="small">ครบกำหนด ${esc(fmtD(m.due_date))}</small>` : ''}${m.rejected ? '<br><small class="small">สลิปก่อนหน้าไม่ผ่าน</small>' : ''}${m.slip ? `<br><a class="slip-link" target="_blank" rel="noopener" href="super-api.php?action=bslip&slug=${encodeURIComponent(billSlug)}&month=${encodeURIComponent(m.month)}">🧾 ดูสลิป</a>` : ''}</td><td>${['due', 'overdue', 'submitted'].includes(m.status) ? `<button class="button" data-pay="${esc(m.month)}">${m.status === 'submitted' ? 'ยืนยันรับเงิน' : 'บันทึกว่าจ่ายแล้ว'}</button>${m.status === 'submitted' ? ` <button class="ghost" data-reject="${esc(m.month)}">สลิปไม่ถูกต้อง</button>` : ''}` : m.status === 'paid' ? `<button class="ghost" data-unpay="${esc(m.month)}">ยกเลิกสถานะจ่าย</button>` : ''}</td></tr>`).join('');
}
async function openBill(slug) { billSlug = slug; $('#bill-sum').textContent = 'กำลังโหลด…'; $('#bill-t').innerHTML = ''; drawBill(await api('billing', undefined, '&slug=' + encodeURIComponent(slug))); if (!$('#bill').open) $('#bill').showModal(); }
$('#bill').addEventListener('close', () => { billSlug = null; load(); });
$('#bill-t').addEventListener('click', async e => {
  const p = e.target.closest('[data-pay]'), u = e.target.closest('[data-unpay]'), x = e.target.closest('[data-reject]'), el = p || u || x; if (!el || !billSlug) return;
  const month = p ? p.dataset.pay : u ? u.dataset.unpay : x.dataset.reject, s = shops.find(y => y.slug === billSlug);
  if (u && !confirm(`ยกเลิกสถานะ "จ่ายแล้ว" ของ ${monthTh(month)}? ยอดจะกลับมาคำนวณตามอัตราปัจจุบัน`)) return;
  if (x && !confirm(`แจ้งร้านว่าสลิปเดือน ${monthTh(month)} ไม่ถูกต้อง และให้ส่งใหม่?`)) return;
  if (p && !confirm(`ยืนยันว่าได้รับค่าบริการเดือน ${monthTh(month)} เข้าบัญชีแล้ว?`)) return;
  el.disabled = true;
  try { const j = await api(p ? 'mark_paid' : u ? 'mark_unpaid' : 'reject_slip', {slug: billSlug, month}); drawBill({...j, shop: {name: s ? s.name : billSlug}}); }
  catch (err) { alert(err.message); el.disabled = false; }
});

function openEdit(s) {
  editing = s || null;
  const f = $('#edit-form');
  f.reset();
  $('#edit-title').textContent = s ? 'แก้ไขร้าน: ' + s.name : 'เพิ่มร้านใหม่';
  f.slug.readOnly = !!s;
  document.querySelectorAll('.new-only').forEach(e => e.hidden = !!s);
  document.querySelectorAll('.edit-only').forEach(e => e.hidden = !s);
  if (s) { f.name.value = s.name; f.slug.value = s.slug; f.plan.value = s.plan || ''; f.expires_at.value = s.expires_at || ''; f.contact.value = s.contact || ''; f.note.value = s.note || ''; f.email.value = s.email || ''; f.owner_name.value = s.owner_name || ''; f.phone.value = s.phone || ''; f.trial_ends.value = s.trial_ends || ''; f.active.checked = s.status === 'active'; }
  else { const d = new Date(); d.setMonth(d.getMonth() + 1); f.expires_at.value = d.toISOString().slice(0, 10); }
  $('#edit').showModal();
}

function showPasswords(title, rows, slug) {
  const base = new URL('./', location.href).href;
  $('#pwd-body').innerHTML = `<p><b>${esc(title)}</b></p>` + rows.map(([k, v]) => `<p>${esc(k)}<br><span class="pw">${esc(v)}</span> <button class="ghost" data-copy="${esc(v)}">คัดลอก</button></p>`).join('')
    + `<p class="small">หน้าเข้าสู่ระบบของร้าน:<br><code>${esc(base)}login.html?s=${esc(slug)}</code></p>`;
  $('#pwd').showModal();
}

$('#edit-form').onsubmit = async e => {
  e.preventDefault();
  const f = e.target, data = {slug: f.slug.value.trim().toLowerCase(), name: f.name.value.trim(), plan: f.plan.value.trim(), expires_at: f.expires_at.value, contact: f.contact.value.trim(), note: f.note.value.trim(), email: f.email.value.trim(), owner_name: f.owner_name.value.trim(), phone: f.phone.value.trim(), trial_ends: f.trial_ends.value};
  try {
    if (editing) { data.status = f.active.checked ? 'active' : 'suspended'; await api('update', data); $('#edit').close(); say('บันทึกแล้ว', true); }
    else {
      data.tables = +f.tables.value; data.seed = f.seed.value;
      const j = await api('create', data); $('#edit').close();
      showPasswords('สร้างร้าน "' + data.name + '" แล้ว', [['รหัสเจ้าของร้าน (แก้เมนูได้)', j.passwords.owner], ['รหัสพนักงาน (ดูออเดอร์)', j.passwords.staff]], j.slug);
    }
    await load();
  } catch (err) { alert(err.message); }
};

document.addEventListener('click', async e => {
  const c = e.target.closest('[data-close]'); if (c) { c.closest('dialog').close(); return; }
  const cp = e.target.closest('[data-copy]'); if (cp) { navigator.clipboard?.writeText(cp.dataset.copy); cp.textContent = 'คัดลอกแล้ว ✓'; return; }
  const b = e.target.closest('[data-a]'); if (!b) return;
  const s = shops.find(x => x.slug === b.dataset.s); if (!s) return;
  try {
    switch (b.dataset.a) {
      case 'edit': return openEdit(s);
      case 'bill': return openBill(s.slug);
      case 'open': { const j = await api('impersonate', {slug: s.slug}); window.open(j.url, '_blank'); return; }
      case 'pw-owner': case 'pw-staff': {
        const role = b.dataset.a === 'pw-owner' ? 'owner' : 'staff';
        if (!confirm(`สร้างรหัส${role === 'owner' ? 'เจ้าของร้าน' : 'พนักงาน'}ใหม่ให้ "${s.name}"? รหัสเดิมจะใช้ไม่ได้ทันที`)) return;
        const j = await api('reset_password', {slug: s.slug, role});
        return showPasswords(s.name, [[role === 'owner' ? 'รหัสเจ้าของร้านใหม่' : 'รหัสพนักงานใหม่', j.password]], s.slug);
      }
      case 'links': {
        const base = new URL('./', location.href).href;
        $('#pwd-body').innerHTML = `<p><b>${esc(s.name)}</b></p><p>หน้าเข้าสู่ระบบร้าน:<br><code>${esc(base)}login.html?s=${esc(s.slug)}</code></p><p>หน้าออเดอร์:<br><code>${esc(base)}staff.html?s=${esc(s.slug)}</code></p><p>หน้าจัดการร้าน / พิมพ์ QR:<br><code>${esc(base)}admin.html?s=${esc(s.slug)}</code></p><p class="small">ลิงก์ลูกค้าของแต่ละโต๊ะอยู่ใน QR ที่พิมพ์จากหน้าจัดการร้าน</p>`;
        $('#pwd').querySelector('h2').textContent = 'ลิงก์ของร้าน';
        $('#pwd').showModal(); $('#pwd').addEventListener('close', () => $('#pwd').querySelector('h2').textContent = 'รหัสผ่านใหม่', {once: true});
        return;
      }
      case 'delete': {
        const typed = prompt(`ลบร้าน "${s.name}"?\nข้อมูลจะถูกย้ายไปถังขยะบน server (กู้คืนได้โดยผู้ดูแล server)\nพิมพ์รหัสร้าน "${s.slug}" เพื่อยืนยัน`);
        if (typed === null) return;
        await api('delete', {slug: s.slug, confirm: typed.trim()}); say('ลบร้านแล้ว', true); return load();
      }
    }
  } catch (err) { say(err.message); }
});

$('#login').onsubmit = async e => {
  e.preventDefault(); $('#login-err').textContent = '';
  try { await api('login', {password: $('#pw').value}); $('#pw').value = ''; await load(); }
  catch (err) { $('#login-err').textContent = err.message; }
};
$('#logout').onclick = async () => { try { await api('logout', {}); } finally { show(false); } };
$('#add').onclick = () => openEdit(null);
$('#cfg').onsubmit = async e => { e.preventDefault(); try { await api('save_config', {google_client_id: $('#gcid').value.trim()}); say('บันทึก Client ID แล้ว', true); await load(); } catch (err) { say(err.message); } };
function drawPlatformPP(j) {
  const pp = j.platform_pp || {};
  if (document.activeElement !== $('#ppp-id')) $('#ppp-id').value = pp.id || '';
  if (document.activeElement !== $('#ppp-name')) $('#ppp-name').value = pp.name || '';
  $('#ppp-preview').innerHTML = j.pp_preview && typeof qrcode === 'function' ? (() => { const q = qrcode(0, 'M'); q.addData(j.pp_preview); q.make(); return q.createSvgTag({cellSize: 4, margin: 4}); })() : '';
  $('#ppp-preview-wrap').hidden = !j.pp_preview;
}
$('#ppp').onsubmit = async e => {
  e.preventDefault(); const m = $('#ppp-msg'), set = (t, ok) => { m.textContent = t; m.style.color = ok ? '#067647' : '#b42318'; };
  try { await api('save_platform_pp', {id: $('#ppp-id').value.trim(), name: $('#ppp-name').value.trim()}); await load(); set('บันทึกบัญชีรับค่าบริการแล้ว ✓', true); }
  catch (err) { set(err.message); }
};
$('#contact-f').onsubmit = async e => {
  e.preventDefault(); const m = $('#ct-msg');
  try { await api('save_contact', {line: $('#ct-line').value.trim(), phone: $('#ct-phone').value.trim(), email: $('#ct-email').value.trim()}); m.textContent = 'บันทึกแล้ว ✓ หน้าแรกแสดงช่องทางนี้แล้ว'; m.style.color = '#067647'; }
  catch (err) { m.textContent = err.message; m.style.color = '#b42318'; }
};
$('#fee').onsubmit = async e => {
  e.preventDefault(); const m = $('#fee-msg');
  try { const j = await api('save_fee', {rate: +$('#fee-rate').value}); m.textContent = 'บันทึกค่าบริการต่อออเดอร์แล้ว ✓'; m.style.color = '#067647'; $('#fee-rate').value = j.rate; await load(); }
  catch (err) { m.textContent = err.message; m.style.color = '#b42318'; }
};
$('#refresh').onclick = load;
$('#q').oninput = draw; $('#f').onchange = draw;
load().then(() => { if ($('#app').hidden) show(false); });
setInterval(() => { if (!$('#app').hidden) load(); }, 30000);
})();
