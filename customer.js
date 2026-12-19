(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const SHOP=(new URLSearchParams(location.search).get('s')||'demo').toLowerCase().replace(/[^a-z0-9-]/g,'');const withShop=u=>u+(u.includes('?')?'&':'?')+'s='+encodeURIComponent(SHOP);document.addEventListener('DOMContentLoaded',()=>document.querySelectorAll('a[href$=".html"]').forEach(a=>a.href=withShop(a.getAttribute('href'))));
const token = new URLSearchParams(location.search).get('t');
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
    const url = `api.php?s=${encodeURIComponent(SHOP)}&action=${encodeURIComponent(action)}&t=${encodeURIComponent(token || '')}`;
    const response = await fetch(url, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify({ token, t: token, ...body }) });
    const data = await response.json();
    if (!response.ok || data.error || data.success === false) throw new Error(typeof data.error === 'string' ? data.error : data.message || 'ไม่สามารถดำเนินการได้');
    return data;
  }
  function renderMenu() {
    const cats = state.categories;
    $('categories').innerHTML = [{ id: 'all', name: 'ทั้งหมด' }, ...cats].map(c => `<button type="button" class="chip ${state.active === String(c.id) ? 'active' : ''}" data-category="${esc(c.id)}">${esc(label(c))}</button>`).join('');
    const items = state.items.filter(i => state.active === 'all' || String(i.category_id ?? i.categoryId ?? i.category) === state.active);
    $('item-count').textContent = `${items.length} เมนู`;
    $('menu').innerHTML = items.length ? items.map(i => {
      const image = i.image_url || i.image || i.photo;
      const available = i.available !== false && i.is_available !== false && i.status !== 'sold_out' && !Number(i.sold_out);
      return `<article class="menu-card"><div class="photo">${image ? `<img src="${esc(image)}" alt="" loading="lazy" onerror="this.hidden=true">` : esc(i.emoji || '🍽️')}</div><div class="card-info"><h3>${esc(label(i))}</h3><p class="description">${esc(i.description || i.description_th || 'ปรุงสดใหม่ทุกจาน')}</p><div class="card-bottom"><span class="price">${money(price(i))}</span><button type="button" class="add-button" data-item="${esc(idOf(i))}" aria-label="เพิ่ม ${esc(label(i))}" ${available ? '' : 'disabled'}>${available ? '+' : 'หมด'}</button></div></div></article>`;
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
    openSheet('ตะกร้าของคุณ', state.cart.map((row, index) => `<div class="cart-line"><div><strong>${esc(label(row.item))}</strong><small>${esc(row.options.map(o => o.name).join(', '))}${row.note ? ` · ${esc(row.note)}` : ''}</small><small>${row.quantity} × ${money(row.unitPrice)}</small></div><div style="text-align:right"><strong>${money(row.unitPrice * row.quantity)}</strong><br><button type="button" data-remove="${index}">ลบ</button></div></div>`).join('') + `<div class="cart-summary"><span>ยอดรวม</span><span>${money(total())}</span></div>`, `<button id="submit-order" type="button" class="primary-button"><span>ยืนยันสั่งอาหาร</span><span>${money(total())}</span></button>`);
  }
  async function load(initial = false) {
    try {
      const data = await request('menu');
      state.items = list(data.items);
      state.categories = list(data.categories);
      state.orders = data.orders || [];
      state.session = data.session || {};
      $('shop-name').textContent = typeof data.shop === 'string' ? data.shop : label(data.shop || {}) || 'ร้านตัวอย่าง นราคาเฟ่'; { const nm = $('shop-name').textContent.trim(); const lg = document.getElementById('shop-logo'); if (lg && nm) lg.textContent = [...nm.replace(/^ร้าน(ตัวอย่าง)?\s*/,'')][0] || '🍽'; const bn = document.getElementById('shop-banner'); if (bn && data.shop && data.shop.banner) bn.textContent = data.shop.banner; document.title = nm + ' · สั่งอาหาร'; }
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
        await request('order', { items: state.cart.map(r => ({ item_id: r.item.id ?? r.item.item_id, quantity: r.quantity, options: r.options.map(o => ({ group_id: o.group_id, option_id: o.option_id })), note: r.note })) });
        state.cart = []; renderCartBar(); closeSheet(); toast('ส่งออเดอร์แล้ว'); await load();
      } catch (err) { toast(err.message); $('submit-order').disabled = false; } finally { state.busy = false; }
      return;
    }
    if (e.target.closest('#call')) {
      if (state.busy) return;
      state.busy = true; $('call').disabled = true;
      try { await request('call', {}); toast('เรียกพนักงานแล้ว กรุณารอสักครู่'); await load(); } catch (err) { toast(err.message); } finally { state.busy = false; $('call').disabled = false; }
    }
  });
  function updateOptionTotal() { if (state.selected && $('option-total')) $('option-total').textContent = money((price(state.selected) + selectedOptions().reduce((n, o) => n + o.price, 0)) * state.quantity); }
  $('sheet-body').addEventListener('change', updateOptionTotal);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('overlay').hidden) closeSheet(); });
  if (!token) { $('menu').innerHTML = '<div class="empty">กรุณาสแกน QR code ที่โต๊ะเพื่อสั่งอาหาร</div>'; $('table-name').textContent = 'ยังไม่ได้เลือกโต๊ะ'; notice('ไม่พบรหัสโต๊ะ กรุณาสแกน QR code ใหม่'); }
  else { load(true); setInterval(() => { if (!document.hidden && !state.busy) load(); }, 15000); }
})();
