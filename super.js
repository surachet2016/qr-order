(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => new Intl.NumberFormat('th-TH', {style:'currency', currency:'THB', maximumFractionDigits:0}).format(Number(n) || 0);
let shops = [], today = '', editing = null;

async function api(action, data) {
  const opt = data === undefined ? {} : {method:'POST', headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'}, body:JSON.stringify(data)};
  const r = await fetch('super-api.php?action=' + encodeURIComponent(action), {credentials:'same-origin', cache:'no-store', ...opt});
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && action !== 'login') { show(false); throw Error('กรุณาเข้าสู่ระบบ'); }
  if (!r.ok || j.success === false) throw Error(j.error || 'เกิดข้อผิดพลาด');
  return j;
}
const say = (m, ok) => { const a = $('#alert'); a.textContent = m || ''; a.style.color = ok ? '#067647' : '#b42318'; };
function show(app) { $('#app').hidden = !app; $('#login-box').hidden = app; if (!app) $('#pw').focus(); }

const daysLeft = d => d ? Math.round((new Date(d + 'T00:00:00') - new Date(today + 'T00:00:00')) / 864e5) : null;
function state(s) {
  if (s.status !== 'active') return ['suspended', '<span class="badge b-off">ระงับ</span>'];
  const d = daysLeft(s.expires_at);
  if (d !== null && d < 0) return ['expired', `<span class="badge b-off">หมดอายุ ${-d} วันแล้ว</span>`];
  if (d !== null && d <= 14) return ['expiring', `<span class="badge b-warn">เหลือ ${d} วัน</span>`];
  return ['active', `<span class="badge b-on">ใช้งาน</span>${d !== null ? ` <small>ถึง ${esc(s.expires_at)}</small>` : ' <small>ไม่มีวันหมดอายุ</small>'}`];
}

async function load() {
  try {
    const j = await api('shops'); shops = j.shops; today = j.today; show(true); draw(); say('');
  } catch (e) { if (!$('#app').hidden) say(e.message); }
}

function draw() {
  const act = shops.filter(s => ['active', 'expiring'].includes(state(s)[0]));
  const sum = k => shops.reduce((n, s) => n + (s.stats?.[k] || 0), 0);
  $('#kpis').innerHTML = [['ร้านทั้งหมด', shops.length], ['ใช้งานอยู่', act.length], ['ออเดอร์วันนี้ (ทุกร้าน)', sum('orders_today')], ['ยอดขายวันนี้ (ทุกร้าน)', money(sum('sales_today'))]]
    .map(([k, v]) => `<div class="stat"><strong>${v}</strong><span>${k}</span></div>`).join('');
  const q = $('#q').value.trim().toLowerCase(), f = $('#f').value;
  const list = shops.filter(s => (!q || s.name.toLowerCase().includes(q) || s.slug.includes(q)) && (!f || state(s)[0] === f));
  $('#shops').innerHTML = list.map(s => {
    const st = s.stats || {}, [, badge] = state(s);
    return `<div class="shop">
      <div><strong>${esc(s.name)}</strong> ${badge}<small>รหัส: ${esc(s.slug)}${s.plan ? ' · ' + esc(s.plan) : ''}${s.contact ? ' · ' + esc(s.contact) : ''}</small>${s.note ? `<small>📝 ${esc(s.note)}</small>` : ''}</div>
      <div><small>วันนี้</small><strong>${st.orders_today || 0} ออเดอร์ · ${money(st.sales_today)}</strong><small>เดือนนี้ ${money(st.sales_month)}</small></div>
      <div><small>โต๊ะ ${st.tables || 0} (มีลูกค้า ${st.open_tables || 0}) · เมนู ${st.items || 0}</small><small>ออเดอร์ล่าสุด: ${esc(st.last_order || '—')}</small></div>
      <div class="acts">
        <button class="button" data-a="open" data-s="${esc(s.slug)}">เข้าหลังร้าน</button>
        <button class="ghost" data-a="edit" data-s="${esc(s.slug)}">แก้ไข/ต่ออายุ</button>
        <button class="ghost" data-a="pw-owner" data-s="${esc(s.slug)}">รีเซ็ตรหัสเจ้าของ</button>
        <button class="ghost" data-a="pw-staff" data-s="${esc(s.slug)}">รีเซ็ตรหัสพนักงาน</button>
        <button class="ghost" data-a="links" data-s="${esc(s.slug)}">ลิงก์</button>
        <button class="danger" data-a="delete" data-s="${esc(s.slug)}">ลบ</button>
      </div></div>`;
  }).join('') || '<div class="empty">ยังไม่มีร้าน</div>';
}

function openEdit(s) {
  editing = s || null;
  const f = $('#edit-form');
  f.reset();
  $('#edit-title').textContent = s ? 'แก้ไขร้าน: ' + s.name : 'เพิ่มร้านใหม่';
  f.slug.readOnly = !!s;
  document.querySelectorAll('.new-only').forEach(e => e.hidden = !!s);
  document.querySelectorAll('.edit-only').forEach(e => e.hidden = !s);
  if (s) { f.name.value = s.name; f.slug.value = s.slug; f.plan.value = s.plan || ''; f.expires_at.value = s.expires_at || ''; f.contact.value = s.contact || ''; f.note.value = s.note || ''; f.active.checked = s.status === 'active'; }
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
  const f = e.target, data = {slug: f.slug.value.trim().toLowerCase(), name: f.name.value.trim(), plan: f.plan.value.trim(), expires_at: f.expires_at.value, contact: f.contact.value.trim(), note: f.note.value.trim()};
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
$('#refresh').onclick = load;
$('#q').oninput = draw; $('#f').onchange = draw;
load().then(() => { if ($('#app').hidden) show(false); });
setInterval(() => { if (!$('#app').hidden) load(); }, 30000);
})();
