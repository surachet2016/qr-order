<?php
// Google Identity Services redirect-mode endpoint. Google POSTs the ID token here
// cross-site, so no PHP session is started (it would overwrite the Lax session cookie).
// The page verifies the nonce in the browser, then hands the token to the existing
// same-origin dlogin action, which validates it with Google and opens the session.
declare(strict_types=1);
$nonce = base64_encode(random_bytes(16));
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header('X-Content-Type-Options: nosniff');
header("Content-Security-Policy: default-src 'none'; script-src 'nonce-$nonce'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
$cred = (string)($_POST['credential'] ?? '');
if (strlen($cred) < 20 || strlen($cred) > 4096 || !preg_match('/^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]*$/', $cred)) $cred = '';
$json = json_encode($cred, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);
?><!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>กำลังเข้าสู่ระบบ…</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#243e36;background:#faf7ef;text-align:center;padding:20px}a{color:#243e36}</style></head>
<body><p id="m">กำลังเข้าสู่ระบบ…</p>
<script nonce="<?= $nonce ?>">
(async () => {
  const cred = <?= $json ?>, m = document.getElementById('m');
  const shop = (sessionStorage.getItem('qrGsiShop') || 'demo').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const back = './?s=' + encodeURIComponent(shop) + '&delivery=1';
  const expected = sessionStorage.getItem('qrGsiNonce');
  sessionStorage.removeItem('qrGsiNonce');
  const fail = msg => { m.innerHTML = ''; m.append('เข้าสู่ระบบไม่สำเร็จ: ' + msg, document.createElement('br')); const a = document.createElement('a'); a.href = back; a.textContent = 'กลับไปหน้าสั่งอาหาร'; m.append(a); };
  try {
    if (!cred) return fail('ไม่ได้รับข้อมูลจาก Google');
    const payload = JSON.parse(decodeURIComponent(escape(atob(cred.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));
    if (!expected || payload.nonce !== expected) return fail('ลิงก์หมดอายุ กรุณากดเข้าสู่ระบบใหม่');
    const r = await fetch('api.php?s=' + encodeURIComponent(shop) + '&action=dlogin', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify({ credential: cred }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) return fail(j.error || 'ยืนยันตัวตนไม่สำเร็จ');
    sessionStorage.setItem('qrLoginDone', '1');
    location.replace(back);
  } catch (e) { fail('ข้อมูลไม่ถูกต้อง'); }
})();
</script></body></html>
