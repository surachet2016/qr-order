(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const SHOP=(new URLSearchParams(location.search).get('s')||'demo').toLowerCase().replace(/[^a-z0-9-]/g,'');const withShop=u=>u+(u.includes('?')?'&':'?')+'s='+encodeURIComponent(SHOP);document.addEventListener('DOMContentLoaded',()=>document.querySelectorAll('a[href$=".html"]').forEach(a=>a.href=withShop(a.getAttribute('href'))));
const token = new URLSearchParams(location.search).get('t');
const DELIVERY = !token && new URLSearchParams(location.search).has('delivery');
  const state = { items: [], categories: [], orders: [], cart: [], active: 'all', selected: null, quantity: 1, busy: false };
  const money = n => `฿${Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const list = x => Array.isArray(x) ? x : (x && typeof x === 'object' ? Object.values(x) : []);
  const idOf = x => String(x.id ?? x.item_id ?? '');
  const label = x => x.name_th || x.name || x.title || '';
  const price = x => Number(x.price ?? x.unit_price ?? 0);
  const total = () => state.cart.reduce((sum, row) => sum + row.unitPrice * row.quantity, 0);
  const toast = text => { $('toast').textContent = text; $('toast').hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => $('toast').hidden = true, 3000); };
  const notice = text => { $('notice').textContent = text; $('notice').hidden = !text; };
  async function request(action, body) {
    if (DELIVERY) action = ({ menu: 'dmenu', order: 'dorder' })[action] || action;
    const url = `api.php?s=${encodeURIComponent(SHOP)}&action=${encodeURIComponent(action)}` + (DELIVERY ? '' : `&t=${encodeURIComponent(token || '')}`);
    const response = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin', body: JSON.stringify(DELIVERY ? body : { token, t: token, ...body }) });
    const data = await response.json();
    if (DELIVERY && response.status === 401 && action !== 'dlogin') { state.customer = null; }
    if (!response.ok || data.error || data.success === false) throw new Error(typeof data.error === 'string' ? data.error : data.message || 'ไม่สามารถดำเนินการได้');
    return data;
  }
  // Match demo dishes by name so a renamed item never inherits an unrelated photo.
  const menuPhotos = new Map([
    ['ปาท่องโก๋ชุดเล็ก', 'assets/menu/fritters.webp'],
    ['ข้าวยำสมุนไพร', 'assets/menu/herb-rice.webp'],
    ['ขนมจีบไก่', 'assets/menu/chicken-shumai.webp'],
    ['โรตีกรอบ', 'assets/menu/crispy-roti.webp'],
    ['ปาท่องโก๋สังขยา', 'assets/menu/pandan-fritters.webp'],
    ['ข้าวเหนียวไก่ทอด', 'assets/menu/chicken-sticky-rice.webp'],
    ['ขนมจีบกุ้ง', 'assets/menu/shrimp-shumai.webp'],
    ['ซาลาเปาไส้ไก่', 'assets/menu/chicken-bun.webp'],
    ['ขนมถ้วย', 'assets/menu/coconut-cups.webp'],
    ['ชาชัก', 'assets/menu/pulled-tea.webp'],
    ['ชาเย็น', 'assets/menu/iced-tea.webp'],
    ['กาแฟโบราณ', 'assets/menu/traditional-coffee.webp'],
  ]);
  function renderMenu() {
    const cats = state.categories;
    $('categories').innerHTML = [{ id: 'all', name: 'ทั้งหมด' }, ...cats].map(c => `<button type="button" class="chip ${state.active === String(c.id) ? 'active' : ''}" aria-pressed="${state.active === String(c.id)}" data-category="${esc(c.id)}">${esc(label(c))}</button>`).join('');
    const items = state.items.filter(i => state.active === 'all' || String(i.category_id ?? i.categoryId ?? i.category) === state.active);
    $('item-count').textContent = `${items.length} เมนู`;
    $('menu').innerHTML = items.length ? items.map(i => {
      const image = i.image_url || i.image || i.photo || menuPhotos.get(label(i).trim());
      const available = i.available !== false && i.is_available !== false && i.status !== 'sold_out' && !Number(i.sold_out);
      return `<article class="menu-card"><div class="photo">${image ? `<img src="${esc(image)}" alt="" loading="lazy" onerror="this.hidden=true">` : esc(i.emoji || '🍽️')}</div><div class="card-info"><h3>${esc(label(i))}</h3>${Number(i.recommended) ? '<span class="pick">✳ ร้านแนะนำ</span>' : ''}${i.description || i.description_th ? `<p class="description">${esc(i.description || i.description_th)}</p>` : ''}<div class="card-bottom"><span class="price">${money(price(i))}</span><button type="button" class="add-button" data-item="${esc(idOf(i))}" aria-label="เพิ่ม ${esc(label(i))}" ${available ? '' : 'disabled'}>${available ? '+' : 'หมด'}</button></div></div></article>`;
    }).join('') : '<div class="empty">ยังไม่มีเมนูในหมวดนี้</div>';
  }
  function orderRows() {
    const orders = list(state.orders);
    return orders.flatMap(o => {
      const lines = list(o.items || o.lines || o.order_items);
      return lines.length ? lines.map(line => ({ ...line, status: line.status || o.status })) : (o.item_name || o.name ? [o] : []);
    });
  }
  function renderBill() {
    const rows = orderRows();
    const session = state.session || {};
    const subtotal = rows.reduce((sum, r) => sum + Number(r.total ?? r.subtotal ?? (price(r) * Number(r.quantity || r.qty || 1))), 0);
    const amount = Number(session.total ?? session.grand_total ?? rows.filter(r=>r.status!=='cancelled').reduce((n,r)=>n+Number(r.total||0),0));
    $('orders').innerHTML = rows.length ? rows.map(r => `<div class="bill-row"><div><strong>${esc(r.item_name || r.name || r.name_th || label(state.items.find(i => idOf(i) === String(r.item_id)) || {}) || 'รายการอาหาร')}</strong><small>${esc(r.quantity || r.qty || 1)} × ${money(price(r))}${r.options_text || r.note ? ` · ${esc(r.options_text || r.note)}` : ''}</small></div><div style="text-align:right"><strong>${money(r.total ?? r.subtotal ?? price(r) * Number(r.quantity || r.qty || 1))}</strong><br><span class="status">${esc(({ new: 'รอรับออเดอร์', pending: 'รอรับออเดอร์', preparing: 'กำลังทำ', ready: 'พร้อมเสิร์ฟ', served: 'เสิร์ฟแล้ว', cancelled: 'ยกเลิก' })[r.status] || r.status || 'รับออเดอร์แล้ว')}</span></div></div>`).join('') + `<div class="bill-total"><span>รวมทั้งหมด</span><span>${money(amount)}</span></div>` : '<p class="muted">ยังไม่มีรายการสั่งอาหาร</p>';
  }
  function renderCartBar() {
    const count = state.cart.reduce((n, row) => n + row.quantity, 0);
    $('cart-bar').hidden = !count;
    $('cart-count').textContent = count;
    $('cart-total').textContent = money(total());
  }
  function openSheet(title, body, footer) { $('sheet-title').textContent = title; $('sheet-body').innerHTML = body; $('sheet-footer').innerHTML = footer; $('overlay').hidden = false; document.body.style.overflow = 'hidden'; }
  function closeSheet() { $('overlay').hidden = true; document.body.style.overflow = ''; state.selected = null; }
  const optionGroups = item => list(item.option_groups || item.options || item.modifiers).filter(x => x && typeof x === 'object');
  function selectedOptions() {
    return [...$('sheet-body').querySelectorAll('input[data-option]:checked')].map(input => ({ group_id: input.dataset.group, option_id: input.value, name: input.dataset.name, price: Number(input.dataset.price || 0) }));
  }
  function showItem(item) {
    state.selected = item; state.quantity = 1;
    const groups = optionGroups(item);
    const body = `<p class="muted">${esc(item.description || item.description_th || '')}</p>${groups.map((g, gi) => {
      const choices = list(g.choices || g.values || g.options || g.items);
      const required = Boolean(g.required || g.is_required);
      return `<div><label class="field-label">${esc(label(g))}${required ? ' *' : ''}</label>${choices.map((choice, ci) => `<label class="option"><span><input data-option data-group="${esc(idOf(g))}" data-name="${esc(label(choice))}" data-price="${price(choice)}" type="${g.multiple || g.type === 'multiple' ? 'checkbox' : 'radio'}" name="group-${gi}" value="${esc(idOf(choice))}" ${required && ci === 0 && !(g.multiple || g.type === 'multiple') ? 'checked' : ''}>${esc(label(choice))}</span><span>+${money(price(choice))}</span></label>`).join('')}</div>`;
    }).join('')}<label class="field-label" for="item-note">หมายเหตุเพิ่มเติม</label><textarea id="item-note" class="note" maxlength="300" placeholder="เช่น ไม่เผ็ด ไม่ใส่ผัก"></textarea><div class="quantity"><button data-qty="-1" type="button" aria-label="ลดจำนวน">−</button><strong id="quantity-value">1</strong><button data-qty="1" type="button" aria-label="เพิ่มจำนวน">+</button></div>`;
    openSheet(label(item), body, `<button id="add-cart" type="button" class="primary-button"><span>เพิ่มลงตะกร้า</span><span id="option-total">${money(price(item))}</span></button>`);
  }
  function showCart() {
    if (!state.cart.length) return;
    openSheet('ตะกร้าของคุณ', state.cart.map((row, index) => `<div class="cart-line"><div><strong>${esc(label(row.item))}</strong><small>${esc(row.options.map(o => o.name).join(', '))}${row.note ? ` · ${esc(row.note)}` : ''}</small><small>${row.quantity} × ${money(row.unitPrice)}</small></div><div style="text-align:right"><strong>${money(row.unitPrice * row.quantity)}</strong><br><button type="button" data-remove="${index}">ลบ</button></div></div>`).join('') + (DELIVERY ? deliverySummary() : `<div class="cart-summary"><span>ยอดรวม</span><span>${money(total())}</span></div>`), DELIVERY ? deliveryFooter() : `<button id="submit-order" type="button" class="primary-button"><span>ยืนยันสั่งอาหาร</span><span>${money(total())}</span></button>`);
  }
  async function load(initial = false) {
    try {
      const data = await request('menu');
      state.items = list(data.items);
      state.categories = list(data.categories);
      state.orders = data.orders || [];
      state.session = data.session || {};
      if (data.brand && window.qrBrand) qrBrand.apply(data.brand);
      $('shop-name').textContent = typeof data.shop === 'string' ? data.shop : label(data.shop || {}) || 'ร้านตัวอย่าง นราคาเฟ่'; { const nm = $('shop-name').textContent.trim(); const lg = document.getElementById('shop-logo'); if (lg && nm) lg.textContent = [...nm.replace(/^ร้าน(ตัวอย่าง)?\s*/,'')][0] || '🍽'; const bn = document.getElementById('shop-banner'); if (bn && data.shop && data.shop.banner) bn.textContent = data.shop.banner; document.title = nm + ' · สั่งอาหาร'; }
      if (DELIVERY) { state.customer = data.customer; state.payment = data.payment || {}; if (!state.payment.promptpay) state.payMethod = 'cod'; state.quote = data.quote; state.delivery = data.delivery; state.gcid = data.google_client_id; renderAccount(); if (initial) { renderMenu(); restorePendingLogin(); } renderDeliveryOrders(); notice(data.delivery && data.delivery.enabled ? '' : 'ร้านปิดรับออเดอร์ส่งถึงบ้านชั่วคราว'); return; }
      const table = data.table;
      $('table-name').textContent = `โต๊ะ ${typeof table === 'object' ? (table.name || table.number || table.label || table.id || '') : (table || '')}`;
      if (initial) renderMenu();
      renderBill(); notice('');
    } catch (e) { if (initial) { $('menu').innerHTML = '<div class="empty">โหลดเมนูไม่สำเร็จ กรุณาลองใหม่อีกครั้ง</div>'; $('table-name').textContent = 'ไม่สามารถตรวจสอบโต๊ะ'; } notice(e.message); }
  }
  document.addEventListener('click', async e => {
    if (e.target.closest('[data-close]')) return closeSheet();
    const cat = e.target.closest('[data-category]'); if (cat) { state.active = cat.dataset.category; renderMenu(); return; }
    const add = e.target.closest('[data-item]'); if (add) { const item = state.items.find(i => idOf(i) === add.dataset.item); if (item) showItem(item); return; }
    const qty = e.target.closest('[data-qty]'); if (qty) { state.quantity = Math.max(1, Math.min(99, state.quantity + Number(qty.dataset.qty))); $('quantity-value').textContent = state.quantity; updateOptionTotal(); return; }
    if (e.target.closest('#add-cart') && state.selected) {
      const item = state.selected, options = selectedOptions(), groups = optionGroups(item);
      for (const group of groups) if ((group.required || group.is_required) && !options.some(o => o.group_id === idOf(group))) return toast(`กรุณาเลือก${label(group)}`);
      const note = $('item-note').value.trim(); const unitPrice = price(item) + options.reduce((n, o) => n + o.price, 0);
      const existing = state.cart.find(r => idOf(r.item) === idOf(item) && JSON.stringify(r.options) === JSON.stringify(options) && r.note === note);
      if (existing) existing.quantity += state.quantity; else state.cart.push({ item, quantity: state.quantity, options, note, unitPrice });
      closeSheet(); renderCartBar(); toast('เพิ่มลงตะกร้าแล้ว'); return;
    }
    if (e.target.closest('#open-cart')) return showCart();
    const remove = e.target.closest('[data-remove]'); if (remove) { state.cart.splice(Number(remove.dataset.remove), 1); renderCartBar(); state.cart.length ? showCart() : closeSheet(); return; }
    if (e.target.closest('#refresh')) return load();
    if (e.target.closest('#submit-order')) {
      if (state.busy || !state.cart.length) return;
      state.busy = true; $('submit-order').disabled = true;
      try {
        if (DELIVERY && !deliveryReady()) { state.busy = false; $('submit-order').disabled = false; return; }
        const res = await request('order', { payment: DELIVERY ? (state.payMethod || 'cod') : undefined, note: DELIVERY && $('order-note') ? $('order-note').value.trim() : '', items: state.cart.map(r => ({ item_id: r.item.id ?? r.item.item_id, quantity: r.quantity, options: r.options.map(o => ({ group_id: o.group_id, option_id: o.option_id })), note: r.note })) });
        state.cart = []; renderCartBar(); closeSheet(); const ppOrder = DELIVERY && res.payment && res.payment.method === 'promptpay';
        toast(DELIVERY ? (ppOrder ? `ส่งออเดอร์แล้ว · โอน ${money(res.total)} แล้วแนบสลิป` : `ส่งออเดอร์แล้ว ยอดรวม ${money(res.total)} (ชำระเงินปลายทาง)`) : 'ส่งออเดอร์แล้ว'); await load();
        if (ppOrder) showPayment({ ...res.payment, id: res.id }); else if (DELIVERY) document.getElementById('orders')?.scrollIntoView({ behavior: 'smooth' });
      } catch (err) { toast(err.message); $('submit-order').disabled = false; } finally { state.busy = false; }
      return;
    }
    if (e.target.closest('#call')) {
      if (state.busy) return;
      state.busy = true; $('call').disabled = true;
      try { await request('call', {}); toast('เรียกพนักงานแล้ว กรุณารอสักครู่'); await load(); } catch (err) { toast(err.message); } finally { state.busy = false; $('call').disabled = false; }
    }
  });

  // ---------- Delivery mode ----------
  const STATUS_D = { new: 'ร้านได้รับออเดอร์', preparing: 'กำลังทำอาหาร', ready: 'กำลังไปส่ง', served: 'ส่งถึงแล้ว', cancelled: 'ยกเลิก' };
  function deliveryReady() {
    if (!state.customer) { showLogin(); return false; }
    if (!state.customer.phone || state.customer.lat == null) { showAddress(); return false; }
    if (state.quote && !state.quote.ok) { toast(state.quote.error); showAddress(); return false; }
    if (state.delivery && total() < state.delivery.min_order) { toast(`ยอดอาหารขั้นต่ำ ${money(state.delivery.min_order)}`); return false; }
    return true;
  }
  function deliverySummary() {
    const c = state.customer, q = state.quote, fee = q && q.ok ? q.fee : null;
    const addr = c && c.lat != null ? `<div class="cart-line"><div><strong>📍 ส่งที่: ${esc(c.recipient)} · ${esc(c.phone)}</strong><small>${esc(c.address_text)}</small>${q ? `<small>${q.ok ? `ระยะทางประมาณ ${q.km} กม. (เส้นตรง)` : '⚠️ ' + esc(q.error)}</small>` : ''}</div><div><button type="button" data-d="address">แก้ไข</button></div></div>` : '<p class="muted">ยังไม่ได้ระบุที่อยู่จัดส่ง</p>';
    const pp = state.payment && state.payment.promptpay, pm = pp ? (state.payMethod || 'cod') : 'cod';
    const choice = pp ? `<fieldset class="pay-choice"><legend class="field-label">วิธีชำระเงิน</legend>
      <label class="option"><span><input type="radio" name="pay" value="cod" ${pm === 'cod' ? 'checked' : ''}>เก็บเงินปลายทาง</span><span aria-hidden="true">💵</span></label>
      <label class="option"><span><input type="radio" name="pay" value="promptpay" ${pm === 'promptpay' ? 'checked' : ''}>โอนผ่าน PromptPay แล้วแนบสลิป</span><span aria-hidden="true">📱</span></label></fieldset>` : '';
    return addr + choice + `<label class="field-label" for="order-note">หมายเหตุถึงร้าน / คนส่ง</label><textarea id="order-note" class="note" maxlength="300" placeholder="เช่น โทรก่อนถึง ฝากไว้หน้าบ้าน"></textarea>
      <div class="cart-summary"><span>ค่าอาหาร</span><span>${money(total())}</span></div>
      <div class="cart-summary"><span>ค่าส่ง</span><span>${fee == null ? '—' : money(fee)}</span></div>
      <div class="cart-summary"><span><b id="pay-total-label">รวมทั้งหมด (${(state.payMethod === 'promptpay' && state.payment && state.payment.promptpay) ? 'โอน PromptPay' : 'ชำระปลายทาง'})</b></span><span><b>${money(total() + (fee || 0))}</b></span></div>`;
  }
  function deliveryFooter() {
    if (!state.customer) return `<button type="button" class="primary-button" data-d="login"><span>เข้าสู่ระบบด้วย Google เพื่อสั่ง</span><span>→</span></button>`;
    if (state.customer.lat == null) return `<button type="button" class="primary-button" data-d="address"><span>ระบุที่อยู่จัดส่ง</span><span>📍</span></button>`;
    const fee = state.quote && state.quote.ok ? state.quote.fee : 0;
    return `<button id="submit-order" type="button" class="primary-button" ${state.quote && !state.quote.ok ? 'disabled' : ''}><span>${(state.payMethod === 'promptpay' && state.payment && state.payment.promptpay) ? 'ยืนยันสั่ง · ไปหน้าชำระเงิน' : 'ยืนยันสั่ง · เก็บเงินปลายทาง'}</span><span>${money(total() + fee)}</span></button>`;
  }
  function renderAccount() {
    const c = state.customer;
    $('table-name').innerHTML = c ? `🛵 ส่งถึงบ้าน · ${esc(c.name || c.email)} <button type="button" class="link-btn" data-d="address">📍 ที่อยู่</button> <button type="button" class="link-btn" data-d="logout">ออก</button>` : '🛵 สั่งอาหารส่งถึงบ้าน <button type="button" class="link-btn" data-d="login">เข้าสู่ระบบ</button>';
  }
  const PAY_D = { awaiting: 'รอชำระเงิน — โอนแล้วแนบสลิป', submitted: 'ส่งสลิปแล้ว — รอร้านตรวจสลิป', confirmed: 'ร้านยืนยันรับเงินแล้ว ✓', rejected: 'สลิปไม่ผ่านการตรวจ — กรุณาส่งใหม่' };
  function payLine(o) {
    if (o.payment_method !== 'promptpay') return '<small class="pay-line">💵 ชำระปลายทาง</small>';
    const btn = o.pay ? `<button type="button" class="link-btn pay-btn" data-pay-order="${esc(o.id)}">${o.payment_status === 'submitted' ? 'ส่งสลิปใหม่' : 'ชำระเงิน / แนบสลิป'}</button>` : '';
    return `<div class="pay-line pay-${esc(o.payment_status)}"><small>📱 PromptPay · ${esc(PAY_D[o.payment_status] || o.payment_status)}</small>${btn}</div>`;
  }
  const fmtPP = id => { const d = String(id || '').replace(/\D/g, ''); return d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d.length === 13 ? `${d[0]}-${d.slice(1, 5)}-${d.slice(5, 10)}-${d.slice(10, 12)}-${d[12]}` : d; };
  async function qrPng(svg, amount, name) {
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
    const cv = document.createElement('canvas'); cv.width = 640; cv.height = 780; const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 40, 40, 560, 560);
    g.fillStyle = '#1d2939'; g.textAlign = 'center'; g.font = 'bold 44px sans-serif'; g.fillText(money(amount), 320, 670);
    g.font = '28px sans-serif'; g.fillText(('PromptPay ' + (name || '')).slice(0, 40), 320, 725);
    return cv.toDataURL('image/png');
  }
  async function shrink(file) {
    if (file.size < 1.5e6 || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    try { const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)); const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .85)); return blob ? new File([blob], 'slip.jpg', { type: 'image/jpeg' }) : file; } catch (_) { return file; }
  }
  async function showPayment(p) {
    state.paying = p;
    openSheet('ชำระเงินผ่าน PromptPay', '<p class="muted">กำลังสร้าง QR…</p>', '');
    try { await loadScript('qr.js'); } catch (_) { $('sheet-body').innerHTML = '<p>โหลด QR ไม่สำเร็จ กรุณาลองใหม่</p>'; return; }
    const q = qrcode(0, 'M'); q.addData(p.payload); q.make(); const svg = q.createSvgTag({ cellSize: 6, margin: 4 });
    $('sheet-body').innerHTML = `<div class="pay-box"><p class="muted">ออเดอร์ #${esc(p.id)} · ยอดที่ต้องโอน</p>
      <p id="pay-amount" class="pay-amount" data-amount="${esc(p.amount)}">${money(p.amount)}</p>
      <div id="pay-qr" class="pay-qr" data-payload="${esc(p.payload)}" role="img" aria-label="QR PromptPay ยอด ${esc(money(p.amount))}">${svg}</div>
      <p class="pay-acc">${p.name ? `ชื่อบัญชี <b>${esc(p.name)}</b><br>` : ''}PromptPay <b>${esc(fmtPP(p.pp_id))}</b> <button type="button" class="link-btn" data-copy-pp="${esc(String(p.pp_id).replace(/\D/g, ''))}">คัดลอก</button></p>
      <p><a id="pay-save" class="outline-button" download="promptpay-order-${esc(p.id)}.png" href="#">บันทึกรูป QR ลงเครื่อง</a></p>
      <ol class="pay-steps"><li>สแกน QR นี้ด้วยแอปธนาคาร หรือบันทึกรูป QR แล้วเลือก “สแกนจากรูปภาพ” ในแอปธนาคาร ยอดเงินจะขึ้นให้อัตโนมัติ</li><li>ตรวจชื่อบัญชีให้ตรงก่อนกดโอน</li><li>แนบสลิปการโอนด้านล่าง แล้วกด “ส่งสลิป”</li></ol>
      <label class="field-label" for="slip-file">แนบสลิปการโอน</label><input id="slip-file" class="note" type="file" accept="image/png,image/jpeg,image/webp,image/*">
      <img id="slip-preview" class="slip-preview" alt="ตัวอย่างสลิป" hidden><p id="slip-msg" class="pay-msg" role="status" aria-live="polite"></p></div>`;
    $('sheet-footer').innerHTML = '<button id="slip-send" type="button" class="primary-button"><span>ส่งสลิป</span><span>↑</span></button>';
    qrPng(svg, p.amount, p.name).then(u => { const a = $('pay-save'); if (a) a.href = u; }).catch(() => { const a = $('pay-save'); if (a) a.hidden = true; });
  }
  async function sendSlip() {
    const p = state.paying, inp = $('slip-file'), msg = $('slip-msg'), btn = $('slip-send'); if (!p || !inp) return;
    const say = (t, ok) => { msg.textContent = t; msg.style.color = ok ? '#067647' : '#b42318'; };
    if (!inp.files[0]) return say('กรุณาเลือกรูปสลิปก่อน');
    if (inp.files[0].size > 15e6) return say('ไฟล์ใหญ่เกินไป กรุณาเลือกรูปสลิปที่เล็กกว่านี้');
    btn.disabled = true; say('กำลังส่งสลิป…', true);
    try {
      const fd = new FormData(); fd.append('id', p.id); fd.append('slip', await shrink(inp.files[0]));
      const r = await fetch(`api.php?s=${encodeURIComponent(SHOP)}&action=dslip`, { method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' }, body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.success === false) throw Error(j.error || 'ส่งสลิปไม่สำเร็จ');
      state.paying = null; closeSheet(); toast('ส่งสลิปแล้ว ร้านกำลังตรวจสอบ'); await load();
      document.getElementById('orders')?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) { say(err.message); btn.disabled = false; }
  }
  document.addEventListener('change', e => {
    if (e.target.name === 'pay') { state.payMethod = e.target.value; if ($('sheet-footer')) $('sheet-footer').innerHTML = deliveryFooter(); const lbl = $('pay-total-label'); if (lbl) lbl.textContent = `รวมทั้งหมด (${state.payMethod === 'promptpay' ? 'โอน PromptPay' : 'ชำระปลายทาง'})`; }
    if (e.target.id === 'slip-file' && e.target.files[0]) { const pv = $('slip-preview'); pv.src = URL.createObjectURL(e.target.files[0]); pv.hidden = false; $('slip-msg').textContent = ''; }
  });
  document.addEventListener('click', e => {
    const po = e.target.closest('[data-pay-order]'); if (po) { const o = (state.orders || []).find(x => String(x.id) === po.dataset.payOrder); if (o && o.pay) showPayment({ ...o.pay, id: o.id }); return; }
    if (e.target.closest('#slip-send')) return sendSlip();
    const cp = e.target.closest('[data-copy-pp]'); if (cp) { navigator.clipboard?.writeText(cp.dataset.copyPp).then(() => { cp.textContent = 'คัดลอกแล้ว ✓'; }, () => {}); }
  });
  function renderDeliveryOrders() {
    const os = state.orders || [];
    $('orders').innerHTML = !state.customer ? '<p class="muted">เข้าสู่ระบบเพื่อดูออเดอร์ของคุณ</p>' : os.length ? os.map(o => `<div class="bill-row" style="display:block"><div style="display:flex;justify-content:space-between"><strong>ออเดอร์ #${esc(o.id)}</strong><span class="status">${esc(STATUS_D[o.status] || o.status)}</span></div>
      <small>${esc(o.created_at)}</small>${(o.items || []).map(i => `<div style="display:flex;justify-content:space-between"><small>${esc(i.quantity)} × ${esc(i.name)}${i.options_text ? ' · ' + esc(i.options_text) : ''}</small><small>${money(i.total)}</small></div>`).join('')}
      <div style="display:flex;justify-content:space-between"><small>ค่าส่ง (${esc(o.distance_km)} กม.)</small><small>${money(o.delivery_fee)}</small></div>
      ${payLine(o)}<div style="display:flex;justify-content:space-between"><b>รวม (${o.payment_method === 'promptpay' ? 'โอน PromptPay' : 'ชำระปลายทาง'})</b><b>${money(o.total)}</b></div></div>`).join('') : '<p class="muted">ยังไม่มีออเดอร์</p>';
  }
  function loadScript(src) { return new Promise((ok, bad) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => bad(Error('โหลดไม่สำเร็จ')); document.head.append(s); }); }
  function restorePendingLogin() {
    const saved = sessionStorage.getItem('qrPendingCart'), done = sessionStorage.getItem('qrLoginDone');
    if (saved === null && !done) return;
    sessionStorage.removeItem('qrPendingCart'); sessionStorage.removeItem('qrLoginDone');
    try { for (const r of JSON.parse(saved || '[]')) { const item = state.items.find(i => idOf(i) === String(r.id)); if (item) state.cart.push({ item, quantity: Number(r.quantity) || 1, options: Array.isArray(r.options) ? r.options : [], note: String(r.note || ''), unitPrice: Number(r.unitPrice) || price(item) }); } } catch (_) {}
    renderCartBar();
    if (done && state.customer) { toast('เข้าสู่ระบบแล้ว'); setTimeout(() => { if (state.customer.lat == null) showAddress(); else if (state.cart.length) showCart(); }, 0); }
  }
  async function showLogin() {
    if (!state.gcid) { openSheet('เข้าสู่ระบบ', '<p>ร้านยังไม่พร้อมรับออเดอร์ส่งถึงบ้าน (ระบบ Google Login ยังไม่ได้ตั้งค่า)</p>', ''); return; }
    openSheet('เข้าสู่ระบบเพื่อสั่งส่งถึงบ้าน', `<p>ใช้บัญชี Google เพื่อยืนยันตัวตน ร้านจะได้รับ <b>ชื่อ อีเมล</b> และข้อมูลที่คุณกรอก (<b>ชื่อผู้รับ เบอร์โทร ที่อยู่ และตำแหน่งบนแผนที่</b>) เพื่อใช้ <b>จัดส่งอาหารและติดต่อเรื่องออเดอร์เท่านั้น</b> ไม่เปิดเผยแก่ผู้อื่น และคุณลบข้อมูลของคุณได้ทุกเมื่อ</p><div id="gbtn" style="display:flex;justify-content:center;margin:16px 0"></div><p class="muted" style="font-size:.85rem">การเข้าสู่ระบบถือว่ายินยอมให้ร้านใช้ข้อมูลตามวัตถุประสงค์ข้างต้น</p>`, '');
    try {
      await loadScript('https://accounts.google.com/gsi/client');
      // Redirect mode: mobile browsers open the popup flow in a new tab, where Google answers 400.
      const nonce = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem('qrGsiNonce', nonce); sessionStorage.setItem('qrGsiShop', SHOP);
      sessionStorage.setItem('qrPendingCart', JSON.stringify(state.cart.map(r => ({ id: idOf(r.item), quantity: r.quantity, options: r.options, note: r.note, unitPrice: r.unitPrice }))));
      google.accounts.id.initialize({ client_id: state.gcid, ux_mode: 'redirect', login_uri: new URL('glogin.php', location.href).href, nonce });
      google.accounts.id.renderButton($('gbtn'), { theme: 'filled_blue', size: 'large', text: 'signin_with', shape: 'pill', locale: 'th' });
    } catch (e) { $('gbtn').textContent = 'โหลดปุ่ม Google ไม่สำเร็จ กรุณาลองใหม่'; }
  }
  async function showAddress() {
    if (!state.customer) return showLogin();
    const c = state.customer, d = state.delivery || {};
    openSheet('ที่อยู่จัดส่ง', `<p class="muted">แตะบนแผนที่หรือลากหมุดไปยังจุดส่ง ร้านส่งได้ไม่เกิน ${esc(d.max_km)} กม.</p>
      <button type="button" class="chip" data-d="gps">📍 ใช้ตำแหน่งปัจจุบันของฉัน</button>
      <div id="dmap" style="height:260px;border-radius:12px;margin:10px 0;background:#eef1f5"></div><p id="dq" class="muted"></p>
      <label class="field-label" for="d-rec">ชื่อผู้รับ</label><input id="d-rec" class="note" maxlength="80" value="${esc(c.recipient || c.name || '')}">
      <label class="field-label" for="d-phone">เบอร์โทร</label><input id="d-phone" class="note" inputmode="tel" maxlength="12" placeholder="0812345678" value="${esc(c.phone || '')}">
      <label class="field-label" for="d-addr">รายละเอียดที่อยู่ / จุดสังเกต</label><textarea id="d-addr" class="note" maxlength="300" placeholder="บ้านเลขที่ ซอย หมู่บ้าน ตึก ชั้น จุดสังเกต">${esc(c.address_text || '')}</textarea>
      <p style="margin-top:12px"><button type="button" class="link-btn" data-d="forget">ลบข้อมูลของฉันออกจากร้านนี้</button></p>`,
      `<button type="button" class="primary-button" data-d="save-address"><span>บันทึกที่อยู่</span><span>✓</span></button>`);
    if (!document.querySelector('link[href*="leaflet.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'vendor/leaflet/leaflet.css'; document.head.append(l); }
    await loadScript('vendor/leaflet/leaflet.js');
    const start = c.lat != null ? [c.lat, c.lng] : (d.shop_lat ? [d.shop_lat, d.shop_lng] : [6.4255, 101.8253]);
    const map = L.map('dmap').setView(start, c.lat != null ? 17 : 15);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
    if (d.shop_lat) { L.circle([d.shop_lat, d.shop_lng], { radius: d.max_km * 1000, color: '#2e7d5b', weight: 1, fillOpacity: .05 }).addTo(map); L.marker([d.shop_lat, d.shop_lng], { title: 'ร้าน', opacity: .6 }).addTo(map).bindTooltip('ร้าน'); }
    // Show the delivery pin only once a spot is chosen: a pin at a default spot looked selected but was ignored.
    state.pin = c.lat != null ? { lat: c.lat, lng: c.lng } : null;
    let pin = null;
    const placePin = ll => { if (!pin) { pin = L.marker(ll, { draggable: true }).addTo(map); pin.on('dragend', () => setPin(pin.getLatLng())); } else pin.setLatLng(ll); };
    if (state.pin) placePin(start);
    const est = () => { if (!state.pin) { $('dq').innerHTML = '<b>👆 แตะบนแผนที่ตรงจุดส่ง</b> หรือกด “ใช้ตำแหน่งปัจจุบันของฉัน”'; return; } if (!d.shop_lat) { $('dq').textContent = ''; return; } const R = 6371, r = x => x * Math.PI / 180, dl = r(state.pin.lat - d.shop_lat), dg = r(state.pin.lng - d.shop_lng); const h = Math.sin(dl / 2) ** 2 + Math.cos(r(d.shop_lat)) * Math.cos(r(state.pin.lat)) * Math.sin(dg / 2) ** 2; const km = 2 * R * Math.asin(Math.min(1, Math.sqrt(h))); $('dq').innerHTML = km > d.max_km ? `⚠️ ห่างร้าน ${km.toFixed(2)} กม. — นอกพื้นที่จัดส่ง` : `ห่างร้านประมาณ ${km.toFixed(2)} กม. (ค่าส่งคำนวณเมื่อบันทึก)`; };
    const setPin = ll => { state.pin = { lat: ll.lat, lng: ll.lng }; placePin(ll); est(); };
    map.on('click', e => setPin(e.latlng));
    state.map = { map, setPin }; est(); setTimeout(() => map.invalidateSize(), 200);
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const act = b.dataset.d;
    if (act === 'login') return showLogin();
    if (act === 'address') return showAddress();
    if (act === 'logout') { try { await request('dlogout', {}); } catch (_) {} state.customer = null; await load(); return toast('ออกจากระบบแล้ว'); }
    if (act === 'gps') {
      if (!navigator.geolocation) return toast('อุปกรณ์ไม่รองรับการระบุตำแหน่ง');
      b.textContent = 'กำลังหาตำแหน่ง…';
      navigator.geolocation.getCurrentPosition(p => { const ll = { lat: p.coords.latitude, lng: p.coords.longitude }; state.map.map.setView(ll, 17); state.map.setPin(ll); b.textContent = '📍 ใช้ตำแหน่งปัจจุบันของฉัน'; }, () => { toast('ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง กรุณาแตะบนแผนที่แทน'); b.textContent = '📍 ใช้ตำแหน่งปัจจุบันของฉัน'; }, { enableHighAccuracy: true, timeout: 10000 });
      return;
    }
    if (act === 'save-address') {
      if (!state.pin) { $('dq').scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('แตะบนแผนที่ตรงจุดส่งก่อนบันทึก'); }
      try {
        const j = await request('dprofile', { lat: state.pin.lat, lng: state.pin.lng, recipient: $('d-rec').value.trim(), phone: $('d-phone').value.trim(), address_text: $('d-addr').value.trim() });
        state.quote = j.quote; await load(); closeSheet();
        toast(j.quote.ok ? `บันทึกแล้ว · ค่าส่ง ${money(j.quote.fee)} (${j.quote.km} กม.)` : j.quote.error);
        if (state.cart.length) showCart();
      } catch (err) { toast(err.message); }
      return;
    }
    if (act === 'forget') {
      if (!confirm('ลบชื่อ เบอร์โทร ที่อยู่ และตำแหน่งของคุณออกจากร้านนี้? (ประวัติออเดอร์จะไม่แสดงข้อมูลติดต่ออีก)')) return;
      try { await request('dforget', {}); state.customer = null; closeSheet(); await load(); toast('ลบข้อมูลของคุณแล้ว'); } catch (err) { toast(err.message); }
    }
  });
  function updateOptionTotal() { if (state.selected && $('option-total')) $('option-total').textContent = money((price(state.selected) + selectedOptions().reduce((n, o) => n + o.price, 0)) * state.quantity); }
  $('sheet-body').addEventListener('change', updateOptionTotal);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('overlay').hidden) closeSheet(); });
  if (DELIVERY) { const cb = document.getElementById('call'); if (cb) cb.hidden = true; load(true); setInterval(() => { if (!document.hidden && !state.busy && $('overlay').hidden) load(); }, 15000); }
  else if (!token) { $('menu').innerHTML = '<div class="empty">กรุณาสแกน QR code ที่โต๊ะเพื่อสั่งอาหาร</div>'; $('table-name').textContent = 'ยังไม่ได้เลือกโต๊ะ'; notice('ไม่พบรหัสโต๊ะ กรุณาสแกน QR code ใหม่'); }
  else { load(true); setInterval(() => { if (!document.hidden && !state.busy) load(); }, 15000); }
})();
