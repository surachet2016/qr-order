(() => {
'use strict';
const SHOP=(new URLSearchParams(location.search).get('s')||'demo').toLowerCase().replace(/[^a-z0-9-]/g,'');const withShop=u=>u+(u.includes('?')?'&':'?')+'s='+encodeURIComponent(SHOP);document.addEventListener('DOMContentLoaded',()=>document.querySelectorAll('a[href$=".html"]').forEach(a=>a.href=withShop(a.getAttribute('href'))));
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => new Intl.NumberFormat('th-TH', {style:'currency', currency:'THB'}).format(Number(n) || 0);
let items = [], cats = [], tables = [], settings = {}, editing = null;

async function api(action, data) {
  const opt = data === undefined ? {} : {method:'POST', headers:{'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'}, body:JSON.stringify(data)};
  const r = await fetch(withShop('api.php') + '&action=' + encodeURIComponent(action), {credentials:'same-origin', cache:'no-store', ...opt});
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = withShop('login.html'); throw Error('กรุณาเข้าสู่ระบบ'); }
  if (!r.ok || j.success === false) throw Error(j.error || j.message || 'เกิดข้อผิดพลาด');
  return j.data ?? j;
}
const say = (s, ok) => { const a = $('#alert'); a.textContent = s || ''; a.className = ok ? 'ok' : ''; if (ok) setTimeout(() => { if (a.textContent === s) a.textContent = ''; }, 3000); };
const tableUrl = t => { const u = new URL('./', location.href); u.searchParams.set('s', SHOP); u.searchParams.set('t', t.token); return u.href; };

// --- Shop branding: theme preset + logo ---
const PALETTES = { forest:['#243e36','#faf7ef','#f4d78b'], ocean:['#1f3a5f','#f5f8fb','#f6d38b'], terracotta:['#7a2e1c','#fbf5ee','#f3c98b'], berry:['#6b2155','#fcf6f9','#f7c6d9'], charcoal:['#1f2328','#f7f7f5','#f2c94c'], matcha:['#3d5a2a','#f7f8f0','#e9d88a'] };
let brand = { theme: 'forest', logo_url: null };
const note = (id, m, ok) => { const el = $(id); if (!el) return; el.textContent = m || ''; el.style.color = ok ? '#067647' : '#b42318'; };
function drawBrand() {
  const names = (window.qrBrand && qrBrand.themes) || {};
  const cur = (settings.theme && PALETTES[settings.theme]) ? settings.theme : 'forest';
  $('#theme-grid').innerHTML = Object.entries(PALETTES).map(([k, [ink, paper, acc]]) => `<label class="theme-card"><input type="radio" name="theme" value="${k}" ${k === cur ? 'checked' : ''}><span class="swatch" aria-hidden="true"><i style="background:${ink}"></i><i style="background:${paper}"></i><i style="background:${acc}"></i></span><span>${esc(names[k] || k)}</span></label>`).join('');
  const p = $('#logo-preview');
  if (brand.logo_url) { const img = new Image(); img.className = 'brand-logo'; img.alt = 'โลโก้ร้าน'; img.src = brand.logo_url; p.replaceChildren(img); } else p.textContent = 'ยังไม่มีโลโก้';
  $('#logo-remove').hidden = !brand.logo_url;
}
function setBrand(b) { brand = { theme: (b && b.theme) || 'forest', logo_url: (b && b.logo_url) || null }; if (window.qrBrand) qrBrand.apply(brand); }
$('#theme-grid').addEventListener('change', e => { if (e.target.name === 'theme' && window.qrBrand) { qrBrand.preview(e.target.value); note('#settings-msg', 'กำลังดูตัวอย่าง — กด “บันทึกข้อมูลร้าน” เพื่อใช้ธีมนี้', true); } });
$('#logo-file').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  if (file.size > 2097152) return note('#logo-msg', 'ไฟล์ต้องไม่เกิน 2MB');
  note('#logo-msg', 'กำลังอัปโหลด…', true);
  try {
    const fd = new FormData(); fd.append('logo', file);
    const r = await fetch(withShop('api.php') + '&action=upload_logo', {method:'POST', credentials:'same-origin', headers:{'X-Requested-With':'XMLHttpRequest'}, body:fd});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) throw Error(j.error || 'อัปโหลดโลโก้ไม่สำเร็จ');
    setBrand(j.brand); drawBrand(); note('#logo-msg', 'บันทึกโลโก้แล้ว ✓', true);
  } catch (err) { note('#logo-msg', err.message); }
});
$('#logo-remove').onclick = async () => {
  if (!confirm('ลบโลโก้ร้าน?')) return;
  try { await api('delete_logo', {}); setBrand({ theme: brand.theme, logo_url: null }); drawBrand(); note('#logo-msg', 'ลบโลโก้แล้ว', true); }
  catch (err) { note('#logo-msg', err.message); }
};

// --- Platform service fee (read-only for the owner) ---
const TMB = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const monthTh = m => { const [y, n] = String(m).split('-'); return `${TMB[+n - 1]} ${+y + 543}`; };
const baht = n => '฿' + (Number(n) || 0).toLocaleString('th-TH', {maximumFractionDigits: 2});
// --- PromptPay settings ---
let ppPreview = null;
function drawPayment() {
  if (document.activeElement !== $('#pp-id')) $('#pp-id').value = settings.promptpay_id || '';
  if (document.activeElement !== $('#pp-name')) $('#pp-name').value = settings.promptpay_name || '';
  $('#pp-on').checked = settings.promptpay_enabled === '1';
  $('#pp-preview-wrap').hidden = !ppPreview;
  $('#pp-preview').innerHTML = ppPreview && typeof qrcode === 'function' ? qrSvg(ppPreview, 4) : '';
}
$('#pp-save').onclick = async () => {
  const m = $('#pp-msg'), set = (t, ok) => { m.textContent = t; m.style.color = ok ? '#067647' : '#b42318'; };
  try { await api('save_payment', {enabled: $('#pp-on').checked, id: $('#pp-id').value.trim(), name: $('#pp-name').value.trim()}); await load(); set($('#pp-on').checked ? 'บันทึกแล้ว ✓ ลูกค้าเลือกโอน PromptPay ได้แล้ว' : 'บันทึกแล้ว ✓ ปิดการโอน PromptPay (เหลือเก็บเงินปลายทาง)', true); }
  catch (err) { set(err.message); }
};

const fmtD = s => { const [y, m, d] = String(s).split('-'); return `${+d} ${TMB[+m - 1]} ${+y + 543}`; };
const BILL_ST = { due: ['รอชำระ', 'bs-due'], overdue: ['เกินกำหนด', 'bs-over'], submitted: ['สลิปรอตรวจ', 'bs-wait'], paid: ['จ่ายแล้ว ✓', 'bs-ok'] };
let billData = null, billPaying = null;
async function loadBilling() {
  try {
    const b = billData = await api('billing'), pay = b.pay_to || {};
    const open = b.months.filter(m => ['due', 'overdue', 'submitted'].includes(m.status)), paid = b.months.filter(m => m.status === 'paid').slice(0, 3);
    $('#billing').classList.toggle('is-overdue', b.overdue > 0);
    const trial = b.in_trial ? `<p class="trial-box${b.trial_days_left <= 7 ? ' soon' : ''}">🎁 ทดลองใช้ฟรี เหลืออีก ${b.trial_days_left} วัน (ถึง ${esc(fmtD(b.trial_ends))}) — ออเดอร์ในช่วงนี้ไม่คิดค่าบริการ${b.trial_days_left <= 7 ? ' · หลังจากนั้นคิดออเดอร์ละ ' + baht(b.rate) : ''}</p>` : '';
    const row = m => { const [t, c] = BILL_ST[m.status] || ['', '']; const canPay = pay.id && m.payload && m.status !== 'paid';
      return `<li class="bill-row" data-month="${esc(m.month)}"><div><b>${esc(monthTh(m.month))}</b> · ${m.orders} ออเดอร์ · <b>${baht(m.amount)}</b><br><small>${m.status === 'paid' ? `ชำระแล้ว ${esc(fmtD(String(m.paid_at).slice(0, 10)))}` : `ครบกำหนด ${esc(fmtD(m.due_date))}`}${m.rejected ? ' · <b class="bs-bad">สลิปไม่ผ่าน กรุณาส่งใหม่</b>' : ''}</small></div><span class="bill-st ${c}">${t}</span>${canPay ? `<button type="button" class="button" data-bill-pay="${esc(m.month)}">${m.status === 'submitted' ? 'ส่งสลิปใหม่' : 'ชำระเงิน'}</button>` : ''}</li>`; };
    $('#billing-body').innerHTML = trial + (b.overdue > 0 ? `<p class="bill-alert" role="alert">⚠️ ค่าบริการเกินกำหนดชำระ ${baht(b.overdue)} (${b.overdue_months} เดือน) — กรุณาชำระโดยเร็ว</p>` : '')
      + `<div class="bill-grid"><div class="bill-box"><span>เดือนนี้ (${esc(monthTh(b.month))}) · กำลังนับ</span><strong>${baht(b.current.amount)}</strong><span>${b.current.orders} ออเดอร์ × ${baht(b.rate)} · ครบกำหนด ${esc(fmtD(b.current.due_date))}</span></div>`
      + (b.due ? `<div class="bill-box due"><span>ค้างชำระ</span><strong>${baht(b.due)}</strong><span>${b.due_months} เดือน${b.pending_slips ? ` · สลิปรอตรวจ ${b.pending_slips}` : ''}</span></div>` : `<div class="bill-box ok"><span>ค้างชำระ</span><strong>฿0</strong><span>ไม่มียอดค้าง ✓</span></div>`) + '</div>'
      + (open.length || paid.length ? `<ul class="bill-list">${open.map(row).join('')}${paid.map(row).join('')}</ul>` : '')
      + (!pay.id && open.length ? '<p class="bill-note">ผู้ดูแลระบบยังไม่ได้ตั้งบัญชีรับเงิน PromptPay — กรุณาติดต่อผู้ดูแลระบบเพื่อชำระ</p>' : '')
      + `<p class="small">คิดออเดอร์ละ ${baht(b.rate)} ทุกออเดอร์ที่ไม่ถูกยกเลิก (ทั้งโต๊ะและส่งถึงบ้าน) · สรุปยอดเมื่อจบเดือน · <b>ชำระภายในวันที่ 5 ของเดือนถัดไป</b> ผ่าน QR PromptPay แล้วแนบสลิป</p>`;
  } catch (e) { $('#billing-body').textContent = 'โหลดค่าบริการไม่สำเร็จ: ' + e.message; }
}
async function billQrPng(svg, amount, label) {
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 780; const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 40, 40, 560, 560);
  g.fillStyle = '#1d2939'; g.textAlign = 'center'; g.font = 'bold 44px sans-serif'; g.fillText(baht(amount), 320, 670); g.font = '28px sans-serif'; g.fillText(label.slice(0, 40), 320, 725);
  return cv.toDataURL('image/png');
}
function openBillPay(month) {
  const m = billData && billData.months.find(x => x.month === month), pay = (billData || {}).pay_to || {}; if (!m || !m.payload) return;
  billPaying = month; const svg = qrSvg(m.payload, 6);
  $('#bp-title').textContent = 'ชำระค่าบริการ ' + monthTh(month);
  $('#bp-body').innerHTML = `<p class="small">${m.orders} ออเดอร์ × ${baht(m.rate)} · ครบกำหนด ${esc(fmtD(m.due_date))}</p>
    <p id="bp-amount" class="bp-amount" data-amount="${esc(m.amount)}">${baht(m.amount)}</p>
    <div id="bp-qr" class="bp-qr" data-payload="${esc(m.payload)}" role="img" aria-label="QR PromptPay ${esc(baht(m.amount))}">${svg}</div>
    <p>${pay.name ? `ชื่อบัญชี <b>${esc(pay.name)}</b><br>` : ''}PromptPay <b>${esc(pay.id)}</b></p>
    <p><a id="bp-save" class="ghost" href="#" download="qr-order-fee-${esc(month)}.png">บันทึกรูป QR ลงเครื่อง</a></p>
    <ol class="small bp-steps"><li>สแกน QR ด้วยแอปธนาคาร (หรือบันทึกรูปแล้วสแกนจากรูปภาพ) ยอดเงินจะขึ้นให้อัตโนมัติ</li><li>ตรวจชื่อบัญชีก่อนกดโอน</li><li>แนบสลิปแล้วกด “ส่งสลิป” ผู้ดูแลระบบจะตรวจและยืนยัน</li></ol>
    <label>แนบสลิปการโอน<input id="bp-file" type="file" accept="image/png,image/jpeg,image/webp,image/*"></label>
    <img id="bp-preview" class="bp-preview" alt="ตัวอย่างสลิป" hidden><p id="bp-msg" class="brand-msg" role="status" aria-live="polite"></p>`;
  billQrPng(svg, m.amount, 'ค่าบริการ QR Order ' + monthTh(month)).then(u => { const a = $('#bp-save'); if (a) a.href = u; }).catch(() => {});
  $('#bill-pay').showModal();
}
$('#billing').addEventListener('click', e => { const b = e.target.closest('[data-bill-pay]'); if (b) openBillPay(b.dataset.billPay); });
$('#bill-pay').addEventListener('change', e => { if (e.target.id === 'bp-file' && e.target.files[0]) { const p = $('#bp-preview'); p.src = URL.createObjectURL(e.target.files[0]); p.hidden = false; $('#bp-msg').textContent = ''; } });
$('#bp-close').onclick = () => $('#bill-pay').close();
$('#bp-send').onclick = async () => {
  const inp = $('#bp-file'), msg = $('#bp-msg'), btn = $('#bp-send'), set = (t, ok) => { msg.textContent = t; msg.style.color = ok ? '#067647' : '#b42318'; };
  if (!inp || !inp.files[0]) return set('กรุณาเลือกรูปสลิปก่อน');
  if (inp.files[0].size > 5242880) return set('ไฟล์สลิปต้องไม่เกิน 5MB');
  btn.disabled = true; set('กำลังส่งสลิป…', true);
  try {
    const fd = new FormData(); fd.append('month', billPaying); fd.append('slip', inp.files[0]);
    const r = await fetch(withShop('api.php') + '&action=billing_slip', {method:'POST', credentials:'same-origin', headers:{'X-Requested-With':'XMLHttpRequest'}, body:fd});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) throw Error(j.error || 'ส่งสลิปไม่สำเร็จ');
    $('#bill-pay').close(); await loadBilling(); say('ส่งสลิปค่าบริการแล้ว รอผู้ดูแลระบบตรวจสอบ', true);
  } catch (err) { set(err.message); } finally { btn.disabled = false; }
};


// ---- Getting started checklist (shown for self-service signups until done or hidden) ----
const OB = {
  logo: ['ใส่โลโก้ร้าน', 'ลูกค้าจะเห็นบนหน้าเมนูและ QR ที่พิมพ์', 'ใส่โลโก้', () => go('#logo-file', true)],
  menu: ['เพิ่มเมนูอย่างน้อย 1 รายการ', 'ใส่ชื่อ ราคา และรูปอาหาร', '+ เพิ่มเมนู', () => { go('#add-menu'); $('#add-menu').click(); }],
  qr: ['พิมพ์ QR ติดโต๊ะ', 'เพิ่มโต๊ะให้ครบ แล้วกด “พิมพ์ QR ทุกโต๊ะ”', 'ไปที่โต๊ะ', () => go('#tables-panel')],
  staff: ['ตั้งรหัสพนักงาน', 'ให้พนักงานใช้เปิดหน้าออเดอร์ แยกจากรหัสเจ้าของร้าน', 'ตั้งรหัส', () => { go('#account'); setTimeout(() => $('#ps-new').focus(), 400); }],
  order: ['ทดลองสั่ง 1 ออเดอร์', 'สแกน QR ของคุณเองแล้วสั่ง จากนั้นดูที่หน้าออเดอร์ (ยกเลิกออเดอร์ทดสอบได้ ไม่คิดค่าบริการ)', 'ทดลองสั่ง ↗', () => { if (tables[0]) window.open(tableUrl(tables[0]), '_blank', 'noopener'); else go('#tables-panel'); }]
};
function go(sel, focus) { const el = $(sel); if (!el) return; (el.closest('section') || el).scrollIntoView({behavior: 'smooth', block: 'start'}); if (focus) setTimeout(() => el.focus(), 500); }
async function markStep(step) { try { await api('onboarding_step', {step}); loadOnboarding(); } catch (e) {} }
async function loadOnboarding() {
  try {
    const o = await api('onboarding');
    $('#acc-info').textContent = o.email ? `อีเมลเข้าสู่ระบบ: ${o.email} · รหัสร้าน: ${o.slug}` : `รหัสร้าน: ${o.slug}`;
    const box = $('#onboard'); box.hidden = !o.show; if (!o.show) return;
    const done = o.steps.filter(s => s.done).length, all = o.steps.length;
    $('#ob-fill').style.width = (done / all * 100) + '%';
    $('#ob-count').textContent = done === all ? 'ครบทุกขั้นแล้ว 🎉 ร้านพร้อมรับออเดอร์ — กด “ซ่อน” เพื่อปิดส่วนนี้' : `ทำแล้ว ${done} จาก ${all} ขั้น`;
    $('#ob-steps').innerHTML = o.steps.map((s, i) => { const [t, d, b] = OB[s.id] || [s.id, '', '']; return `<li class="${s.done ? 'done' : ''}"><span class="ob-i">${s.done ? '✓' : i + 1}</span><span class="ob-t"><b>${esc(t)}</b><small>${esc(d)}</small></span>${s.done ? '' : `<button type="button" class="ghost" data-ob="${esc(s.id)}">${esc(b)}</button>`}</li>`; }).join('');
    if (new URLSearchParams(location.search).get('welcome') === '1' && !sessionStorage.getItem('qrWelcome:' + SHOP)) {
      sessionStorage.setItem('qrWelcome:' + SHOP, '1');
      const w = $('#ob-welcome'); w.hidden = false;
      w.textContent = `🎉 สร้างร้าน “${settings.name || ''}” เรียบร้อย! ใช้ฟรี 1 เดือน — เริ่มจาก 5 ขั้นด้านล่างนี้ · ลิงก์ร้านของคุณ: ${new URL('./?s=' + SHOP + '&delivery=1', location.href).href}`;
    }
  } catch (e) {}
}
$('#ob-steps').addEventListener('click', e => { const b = e.target.closest('[data-ob]'); if (b && OB[b.dataset.ob]) OB[b.dataset.ob][3](); });
$('#ob-hide').onclick = async () => { if (!confirm('ซ่อนส่วน “เริ่มต้นใช้งาน”? (ดูขั้นตอนได้ในคู่มือ)')) return; await markStep('dismiss'); $('#onboard').hidden = true; };
function pwMsg(sel, t, ok) { const m = $(sel); m.textContent = t; m.style.color = ok ? '#067647' : '#b42318'; }
$('#pw-staff').onsubmit = async e => {
  e.preventDefault(); const a = $('#ps-new').value, b = $('#ps-new2').value;
  if (a.length < 8) return pwMsg('#ps-msg', 'รหัสต้องยาวอย่างน้อย 8 ตัวอักษร');
  if (a !== b) return pwMsg('#ps-msg', 'รหัสทั้งสองช่องไม่ตรงกัน');
  try { await api('change_password', {role: 'staff', new: a}); e.target.reset(); pwMsg('#ps-msg', 'บันทึกรหัสพนักงานแล้ว ✓ ส่งให้พนักงานทางช่องทางส่วนตัว พร้อมลิงก์ ' + new URL('login.html?s=' + SHOP, location.href).href, true); loadOnboarding(); }
  catch (err) { pwMsg('#ps-msg', err.message); }
};
$('#pw-owner').onsubmit = async e => {
  e.preventDefault(); const n = $('#po-new').value;
  if (n.length < 8) return pwMsg('#po-msg', 'รหัสใหม่ต้องยาวอย่างน้อย 8 ตัวอักษร');
  try { await api('change_password', {role: 'owner', current: $('#po-cur').value, new: n}); e.target.reset(); pwMsg('#po-msg', 'เปลี่ยนรหัสเจ้าของร้านแล้ว ✓ ครั้งหน้าใช้รหัสใหม่เข้าสู่ระบบ', true); }
  catch (err) { pwMsg('#po-msg', err.message); }
};

async function load() {
  try {
    const [m, t] = await Promise.all([api('menu'), api('tables')]);
    items = m.items || []; cats = m.categories || []; tables = t.tables || [];
    settings = Object.fromEntries((m.settings || []).map(s => [s.key, s.value])); ppPreview = m.pp_preview || null;
    draw(); drawDelivery(); drawBrand(); drawPayment(); loadOnboarding();
  } catch (e) { say(e.message); }
}

function draw() {
  $('#set-name').value = settings.name || 'ร้านตัวอย่าง นราคาเฟ่';
  $('#set-banner').value = settings.banner || '';
  $('#cats').innerHTML = cats.map(c => `<span class="chip">${esc(c.name)} <small>(${items.filter(i => +i.category_id === +c.id).length})</small>
    <button class="link" data-k="cat" data-do="edit" data-id="${c.id}">แก้ไข</button>
    <button class="link danger-text" data-k="cat" data-do="delete" data-id="${c.id}">ลบ</button></span>`).join('') || '<div class="empty">ยังไม่มีหมวด</div>';
  $('#menus').innerHTML = cats.map(c => {
    const list = items.filter(i => +i.category_id === +c.id);
    return `<h3 class="cat-h">${esc(c.name)}</h3>` + (list.map(m => `<article class="row">
      <div class="item-icon">${m.image ? `<img src="api.php?s=${SHOP}&action=image&id=${m.id}&v=${esc(m.image)}" alt="">` : esc(m.emoji || '🍽️')}</div>
      <div class="grow"><strong>${esc(m.name)}</strong>${+m.recommended ? ' <span class="tag">แนะนำ</span>' : ''}
        <small>${esc(m.description || 'ไม่มีรายละเอียด')}</small>
        <span class="price">${money(m.price)} · ${+m.sold_out ? '<b class="danger-text">หมด</b>' : 'พร้อมขาย'}</span></div>
      <div class="row-actions">
        <button class="ghost" data-k="menu" data-do="soldout" data-id="${m.id}">${+m.sold_out ? 'เปิดขาย' : 'ของหมด'}</button>
        <button class="ghost" data-k="menu" data-do="edit" data-id="${m.id}">แก้ไข</button>
        <button class="danger" data-k="menu" data-do="delete" data-id="${m.id}">ลบ</button></div></article>`).join('') || '<div class="empty">ไม่มีเมนูในหมวดนี้</div>');
  }).join('');
  $('#tables').innerHTML = tables.map(t => `<article class="row"><div class="item-icon">▦</div>
    <div class="grow"><strong>โต๊ะ ${esc(t.number)}</strong><small>${t.session_id ? 'มีลูกค้าอยู่' : 'ว่าง'}</small></div>
    <div class="row-actions">
      <button class="ghost" data-k="table" data-do="qr" data-id="${t.id}">QR</button>
      <button class="ghost" data-k="table" data-do="edit" data-id="${t.id}">แก้ไข</button>
      <button class="ghost" data-k="table" data-do="regen" data-id="${t.id}">เปลี่ยน QR</button>
      <button class="danger" data-k="table" data-do="delete" data-id="${t.id}">ลบ</button></div></article>`).join('') || '<div class="empty">ยังไม่มีโต๊ะ</div>';
}


let shopMap=null, shopPin=null, shopLL=null;
function dlvExample(){const b=+$('#dlv-base').value||0,k=+$('#dlv-km').value||0,f=+$('#dlv-free').value||0;const fee=x=>x<=f?0:b+Math.ceil(Math.max(0,x-1))*k;$('#dlv-example').textContent=`ตัวอย่างค่าส่ง: 1 กม. = ${fee(1)} บาท · 2.5 กม. = ${fee(2.5)} บาท · 5 กม. = ${fee(5)} บาท`;}
function drawDelivery(){
  const s=settings; $('#dlv-on').checked=s.delivery_enabled==='1';
  $('#dlv-max').value=s.delivery_max_km??5; $('#dlv-free').value=s.delivery_free_km??0; $('#dlv-base').value=s.delivery_base_fee??20; $('#dlv-km').value=s.delivery_per_km??10; $('#dlv-min').value=s.delivery_min_order??0;
  const u=new URL('./',location.href);u.searchParams.set('s',SHOP);u.searchParams.set('delivery','1');$('#dlv-link').textContent=u.href;
  dlvExample();
  shopLL=(+s.shop_lat||+s.shop_lng)?{lat:+s.shop_lat,lng:+s.shop_lng}:null;
  if(typeof L==='undefined')return;
  if(!shopMap){shopMap=L.map('shop-map').setView(shopLL||[6.4255,101.8253],shopLL?16:13);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap'}).addTo(shopMap);
    shopMap.on('click',e=>setShop(e.latlng));}
  if(shopLL)setShop(shopLL,true);
}
function setShop(ll,quiet){shopLL={lat:+(+ll.lat).toFixed(6),lng:+(+ll.lng).toFixed(6)};if(!shopPin){shopPin=L.marker(shopLL,{draggable:true}).addTo(shopMap);shopPin.on('dragend',()=>setShop(shopPin.getLatLng()));}else shopPin.setLatLng(shopLL);if(quiet)shopMap.setView(shopLL,16);$('#shop-pos').textContent=`ตำแหน่งร้าน: ${shopLL.lat}, ${shopLL.lng}`;}
['#dlv-base','#dlv-km','#dlv-free'].forEach(s=>$(s).addEventListener('input',dlvExample));
$('#shop-gps').onclick=()=>navigator.geolocation?navigator.geolocation.getCurrentPosition(p=>setShop({lat:p.coords.latitude,lng:p.coords.longitude},true),()=>say('ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง แตะบนแผนที่แทน'),{enableHighAccuracy:true}):say('อุปกรณ์ไม่รองรับ');
// Show delivery save feedback beside the button; the page-level alert sits off-screen on phones.
const dlvSay=(m,ok)=>{let el=$('#dlv-msg');if(!el){el=document.createElement('p');el.id='dlv-msg';el.setAttribute('role','status');el.style.cssText='margin:8px 0 0;font-weight:600';$('#dlv-save').insertAdjacentElement('afterend',el)}el.textContent=m;el.style.color=ok?'#067647':'#b42318';say(m,ok)};
$('#dlv-save').onclick=async()=>{if($('#dlv-on').checked&&!shopLL)return dlvSay('กรุณาปักหมุดตำแหน่งร้านก่อนเปิดรับส่งถึงบ้าน');
  try{await api('save_delivery',{enabled:$('#dlv-on').checked,shop_lat:shopLL?shopLL.lat:0,shop_lng:shopLL?shopLL.lng:0,delivery_max_km:+$('#dlv-max').value,delivery_free_km:+$('#dlv-free').value,delivery_base_fee:+$('#dlv-base').value,delivery_per_km:+$('#dlv-km').value,delivery_min_order:+$('#dlv-min').value});await load();dlvSay('บันทึกการตั้งค่าส่งถึงบ้านแล้ว ✓',true)}catch(e){dlvSay(e.message)}};
$('#dlv-qr').onclick=()=>{$('#qr-shop').textContent=settings.name||'';$('#qr-title').textContent='สั่งอาหารส่งถึงบ้าน';$('#qr-url').textContent=$('#dlv-link').textContent;$('#qr-image').innerHTML=qrSvg($('#dlv-link').textContent,7);$('#qr-dialog').showModal();};
function menuFields(m) {
  return `<label>ชื่อเมนู<input name="name" required maxlength="100" value="${esc(m?.name)}"></label>
  <div class="two"><label>หมวด<select name="category_id">${cats.map(c => `<option value="${c.id}" ${+c.id === +(m?.category_id ?? cats[0]?.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
  <label>ราคา (บาท)<input name="price" type="number" min="0" max="10000" step="1" required value="${esc(m?.price ?? '')}"></label></div>
  <label>รายละเอียด<textarea name="description" maxlength="500">${esc(m?.description)}</textarea></label>
  <div class="two"><label>อีโมจิ (ใช้เมื่อไม่มีรูป)<input name="emoji" maxlength="8" value="${esc(m?.emoji || '🍽️')}"></label>
  <label>รูปภาพ JPG/PNG/WebP ≤ 2MB<input name="image" type="file" accept="image/jpeg,image/png,image/webp"></label></div>
  <label class="check"><input name="recommended" type="checkbox" ${+m?.recommended ? 'checked' : ''}> เมนูแนะนำ</label>
  <label class="check"><input name="sold_out" type="checkbox" ${+m?.sold_out ? 'checked' : ''}> ของหมด (ลูกค้าสั่งไม่ได้)</label>
  <div class="opt-editor"><div class="section-head"><strong>ตัวเลือกที่ลูกค้าเลือกได้ (เช่น ขนาด ความหวาน)</strong><button type="button" class="ghost" data-opt="add-group">+ เพิ่มกลุ่มตัวเลือก</button></div>
  <small class="small">ราคาในตัวเลือก = <b>ราคาที่บวกเพิ่ม</b>จากราคาเมนู เช่น ราคาเมนู 40 + พิเศษ 10 = ลูกค้าจ่าย 50 บาท</small>
  <div id="opt-groups"></div></div>`;
}


let optGroups=[];
const slug=()=>Math.random().toString(36).slice(2,8);
function parseOpts(s){try{const a=JSON.parse(s||'[]');return Array.isArray(a)?a:[]}catch(_){return[]}}
function drawOpts(){const box=$('#opt-groups');if(!box)return;box.innerHTML=optGroups.map((g,gi)=>`<div class="opt-group">
 <div class="two"><label>ชื่อกลุ่ม<input data-g="${gi}" data-f="name" maxlength="40" value="${esc(g.name)}" placeholder="เช่น ขนาด" required></label>
 <div class="opt-flags"><label class="check"><input type="checkbox" data-g="${gi}" data-f="required" ${g.required?'checked':''}> ลูกค้าต้องเลือก</label>
 <label class="check"><input type="checkbox" data-g="${gi}" data-f="multiple" ${g.multiple?'checked':''}> เลือกได้หลายข้อ</label>
 <button type="button" class="link danger-text" data-opt="del-group" data-g="${gi}">ลบกลุ่ม</button></div></div>
 ${(g.choices||[]).map((c,ci)=>`<div class="opt-row"><input data-g="${gi}" data-c="${ci}" data-f="name" maxlength="40" value="${esc(c.name)}" placeholder="เช่น ธรรมดา" required>
 <label class="plus">+<input type="number" min="0" max="5000" step="1" data-g="${gi}" data-c="${ci}" data-f="price" value="${+c.price||0}"> บาท</label>
 <button type="button" class="link danger-text" data-opt="del-choice" data-g="${gi}" data-c="${ci}" aria-label="ลบ">✕</button></div>`).join('')}
 <button type="button" class="link" data-opt="add-choice" data-g="${gi}">+ เพิ่มตัวเลือก</button></div>`).join('')||'<p class="small">ยังไม่มีตัวเลือก — ลูกค้าสั่งได้ในราคาเมนูอย่างเดียว</p>'}
document.addEventListener('input',e=>{const t=e.target;if(t.dataset.g===undefined||!$('#opt-groups')?.contains(t))return;const g=optGroups[+t.dataset.g];const tgt=t.dataset.c!==undefined?g.choices[+t.dataset.c]:g;tgt[t.dataset.f]=t.type==='checkbox'?t.checked:t.type==='number'?Math.max(0,parseInt(t.value||'0',10)||0):t.value});
document.addEventListener('click',e=>{const b=e.target.closest('[data-opt]');if(!b)return;const gi=+b.dataset.g;
 if(b.dataset.opt==='add-group')optGroups.push({id:slug(),name:'',required:false,choices:[{id:slug(),name:'',price:0}]});
 if(b.dataset.opt==='del-group')optGroups.splice(gi,1);
 if(b.dataset.opt==='add-choice')optGroups[gi].choices.push({id:slug(),name:'',price:0});
 if(b.dataset.opt==='del-choice'){optGroups[gi].choices.splice(+b.dataset.c,1)}
 drawOpts()});
function collectOpts(){const out=optGroups.map(g=>({id:g.id||slug(),name:String(g.name||'').trim(),required:!!g.required,multiple:!!g.multiple,choices:(g.choices||[]).map(c=>({id:c.id||slug(),name:String(c.name||'').trim(),price:Math.max(0,parseInt(c.price,10)||0)})).filter(c=>c.name)})).filter(g=>g.name);
 for(const g of out)if(!g.choices.length)throw Error('กลุ่ม "'+g.name+'" ต้องมีตัวเลือกอย่างน้อย 1 ข้อ');return JSON.stringify(out)}
function openEditor(kind, obj) {
  editing = {kind, id: obj?.id};
  const what = {menu:'เมนู', table:'โต๊ะ', cat:'หมวด'}[kind];
  $('#form-title').textContent = (obj ? 'แก้ไข' : 'เพิ่ม') + what;
  $('#fields').innerHTML = kind === 'menu' ? menuFields(obj)
    : kind === 'table' ? `<label>ชื่อ/หมายเลขโต๊ะ<input name="number" required maxlength="30" value="${esc(obj?.number)}"></label>`
    : `<label>ชื่อหมวด<input name="name" required maxlength="60" value="${esc(obj?.name)}"></label>`;
  if (kind === 'menu') { optGroups = parseOpts(obj?.options); drawOpts(); }
  $('#editor').showModal(); $('#fields input').focus();
}

async function uploadImage(id, file) {
  if (file.size > 2097152) throw Error('ไฟล์ต้องไม่เกิน 2MB');
  const fd = new FormData(); fd.append('id', id); fd.append('image', file);
  const r = await fetch(withShop('api.php') + '&action=upload', {method:'POST', credentials:'same-origin', headers:{'X-Requested-With':'XMLHttpRequest'}, body:fd});
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) throw Error(j.error || 'อัปโหลดรูปไม่สำเร็จ');
}

$('#edit-form').onsubmit = async e => {
  e.preventDefault();
  const btn = $('#edit-form button[type=submit]'); btn.disabled = true;
  const f = new FormData(e.target), k = editing.kind;
  try {
    let data;
    if (k === 'menu') {
      const opts = collectOpts();
      data = {name:String(f.get('name')).trim(), price:parseInt(f.get('price'), 10), category_id:+f.get('category_id'),
        description:String(f.get('description')).trim(), emoji:String(f.get('emoji')).trim(),
        recommended:f.has('recommended') ? 1 : 0, sold_out:f.has('sold_out') ? 1 : 0, options:opts};
    } else if (k === 'table') data = {number:String(f.get('number')).trim()};
    else data = {name:String(f.get('name')).trim()};
    if (editing.id != null) data.id = editing.id;
    await api({menu:'save_menu', table:'save_table', cat:'save_category'}[k], data);
    const file = f.get('image');
    if (k === 'menu' && file && file.size) {
      let id = editing.id;
      if (!id) { const m = await api('menu'); id = (m.items || []).at(-1)?.id; }
      await uploadImage(id, file);
    }
    $('#editor').close(); await load(); say('บันทึกแล้ว', true);
  } catch (err) { say(err.message); alert(err.message); }
  finally { btn.disabled = false; }
};

function qrSvg(text, cell) { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({cellSize: cell, margin: 4}); }

function showQr(t) {
  $('#qr-shop').textContent = settings.name || 'ร้านตัวอย่าง นราคาเฟ่';
  $('#qr-title').textContent = 'โต๊ะ ' + t.number;
  $('#qr-url').textContent = tableUrl(t);
  $('#qr-image').innerHTML = qrSvg(tableUrl(t), 7);
  $('#qr-dialog').showModal();
}

function printAll() {
  const shop = esc(settings.name || 'ร้านตัวอย่าง นราคาเฟ่');
  const cards = tables.map(t => `<div class="card"><div class="shop">${shop}</div><div class="tb">โต๊ะ ${esc(t.number)}</div>${qrSvg(tableUrl(t), 5)}<div class="hint">สแกนเพื่อดูเมนูและสั่งอาหาร</div></div>`).join('');
  const w = window.open('', '_blank');
  if (!w) return say('เบราว์เซอร์บล็อกหน้าต่างใหม่ กรุณาอนุญาต pop-up');
  w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>QR ทุกโต๊ะ · ${shop}</title><style>
    @page{size:A4;margin:10mm}body{font-family:"Noto Sans Thai",system-ui,sans-serif;margin:0}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm}
    .card{border:1px dashed #999;border-radius:4mm;padding:4mm;text-align:center;break-inside:avoid}
    .shop{font-size:11pt;color:#555}.tb{font-size:20pt;font-weight:800;margin:1mm 0}.card svg{width:100%;height:auto;max-width:52mm}
    .hint{font-size:10pt}@media screen{body{padding:10mm}}</style></head><body><div class="grid">${cards}</div>
    <script>onload=()=>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
}

document.addEventListener('click', async e => {
  const b = e.target.closest('button[data-do]'); if (!b) return;
  const k = b.dataset.k, id = +b.dataset.id;
  const obj = (k === 'menu' ? items : k === 'table' ? tables : cats).find(x => +x.id === id);
  if (!obj) return;
  try {
    switch (b.dataset.do) {
      case 'edit': return openEditor(k, obj);
      case 'qr': return showQr(obj);
      case 'soldout':
        await api('save_menu', {...obj, sold_out: +obj.sold_out ? 0 : 1}); break;
      case 'regen':
        if (!confirm('สร้าง QR ใหม่ให้โต๊ะ ' + obj.number + '? QR เดิมที่พิมพ์ไว้จะใช้ไม่ได้')) return;
        await api('regenerate_token', {id}); break;
      case 'delete':
        if (k === 'cat' && items.some(i => +i.category_id === id)) return say('ย้ายหรือลบเมนูในหมวดนี้ก่อน');
        if (!confirm('ยืนยันการลบ?')) return;
        await api({menu:'delete_menu', table:'delete_table', cat:'delete_category'}[k], {id}); break;
    }
    await load(); say('บันทึกแล้ว', true);
  } catch (err) { say(err.message); }
});

$('#settings').onsubmit = async e => {
  e.preventDefault();
  const theme = (document.querySelector('input[name=theme]:checked') || {}).value || 'forest';
  try { await api('save_settings', {name:$('#set-name').value.trim(), banner:$('#set-banner').value.trim(), theme}); setBrand({ theme, logo_url: brand.logo_url }); await load(); say('บันทึกข้อมูลร้านแล้ว', true); note('#settings-msg', 'บันทึกข้อมูลร้านแล้ว ✓', true); }
  catch (err) { say(err.message); note('#settings-msg', err.message); }
};
$('#add-menu').onclick = () => cats.length ? openEditor('menu') : say('เพิ่มหมวดก่อน');
$('#add-table').onclick = () => openEditor('table');
$('#add-cat').onclick = () => openEditor('cat');
$('#print-all').onclick = () => { printAll(); markStep('qr'); };
$('#close').onclick = $('#cancel').onclick = () => $('#editor').close();
$('#qr-close').onclick = () => $('#qr-dialog').close();
$('#print').onclick = () => { markStep('qr'); window.print(); };
$('#logout').onclick = async () => { try { await api('logout', {}); } finally { location.href = withShop('login.html'); } };
api('me').then(m=>{if(m.role!=='owner'){location.href=withShop('staff.html');return}setBrand(m.brand);load();loadBilling()}).catch(e=>say(e.message));
})();
