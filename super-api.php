<?php
// Platform super-admin API: manage all shops.
declare(strict_types=1);
date_default_timezone_set('Asia/Bangkok');
require '/var/www/qr-order-data/lib/shop.php';
require '/var/www/qr-order-data/lib/billing.php';
session_name('qrsuper');
session_set_cookie_params(['httponly' => true, 'samesite' => 'Strict', 'secure' => true, 'path' => '/qr-order/']);
session_start();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function reply($x, int $c = 200) { http_response_code($c); echo json_encode($x, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); exit; }
function err(string $m, int $c = 400) { reply(['success' => false, 'error' => $m], $c); }
function body(): array { return json_decode(file_get_contents('php://input'), true) ?: []; }
function post(): void {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') err('POST required', 405);
    if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest') err('Invalid request', 403);
    $o = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($o && parse_url($o, PHP_URL_HOST) !== ($_SERVER['HTTP_HOST'] ?? '')) err('Origin denied', 403);
}
function text($v, int $n): string { $s = trim((string)$v); if (mb_strlen($s) > $n) err('ข้อความยาวเกินไป'); return $s; }
function auth(): void {
    if (empty($_SESSION['super']) || ($_SESSION['super_at'] ?? 0) < time() - 8 * 3600) err('กรุณาเข้าสู่ระบบ', 401);
}
function date_or_null($v): ?string {
    $v = trim((string)$v);
    if ($v === '') return null;
    $d = DateTime::createFromFormat('Y-m-d', $v);
    if (!$d || $d->format('Y-m-d') !== $v) err('วันหมดอายุไม่ถูกต้อง');
    return $v;
}
function shop_row(string $slug): array {
    $st = qr_platform()->prepare('SELECT * FROM shops WHERE slug=?'); $st->execute([$slug]);
    $r = $st->fetch(); if (!$r) err('ไม่พบร้าน', 404); return $r;
}
function stats(string $slug): array {
    $out = ['orders_today' => 0, 'sales_today' => 0, 'sales_month' => 0, 'last_order' => null, 'tables' => 0, 'items' => 0, 'open_tables' => 0];
    if (!is_file(qr_shop_dir($slug) . '/orders.sqlite')) return $out;
    try {
        $d = qr_shop_db($slug);
        $today = date('Y-m-d'); $month = date('Y-m');
        $r = $d->query("SELECT COUNT(*) c, COALESCE(SUM(total),0) s FROM orders WHERE status!='cancelled' AND substr(created_at,1,10)='$today'")->fetch();
        $out['orders_today'] = (int)$r['c']; $out['sales_today'] = (int)$r['s'];
        $out['sales_month'] = (int)$d->query("SELECT COALESCE(SUM(total),0) FROM orders WHERE status!='cancelled' AND substr(created_at,1,7)='$month'")->fetchColumn();
        $out['last_order'] = $d->query('SELECT MAX(created_at) FROM orders')->fetchColumn() ?: null;
        $out['tables'] = (int)$d->query('SELECT COUNT(*) FROM tables')->fetchColumn();
        $out['open_tables'] = (int)$d->query('SELECT COUNT(*) FROM tables WHERE session_id IS NOT NULL')->fetchColumn();
        $out['items'] = (int)$d->query('SELECT COUNT(*) FROM items')->fetchColumn();
    } catch (Throwable $e) { $out['error'] = 'อ่านข้อมูลไม่ได้'; }
    return $out;
}
function ratelimit_login(): void {
    $f = sys_get_temp_dir() . '/qrsuper_' . md5($_SERVER['REMOTE_ADDR'] ?? '');
    $t = (int)@file_get_contents($f);
    if (time() - $t < 3) err('โปรดรอสักครู่แล้วลองใหม่', 429);
    file_put_contents($f, (string)time());
}

$a = $_GET['action'] ?? '';
try {
    if ($a === 'login') {
        post(); ratelimit_login();
        $h = @file_get_contents(QR_ROOT . '/super.hash');
        if (!$h || !password_verify((string)(body()['password'] ?? ''), trim($h))) err('รหัสผ่านไม่ถูกต้อง', 401);
        session_regenerate_id(true);
        $_SESSION['super'] = true; $_SESSION['super_at'] = time();
        reply(['success' => true]);
    }
    if ($a === 'logout') { post(); $_SESSION = []; session_destroy(); reply(['success' => true]); }
    auth();
    if ($a === 'shops') {
        $rows = qr_platform()->query('SELECT * FROM shops ORDER BY created_at DESC, id DESC')->fetchAll();
        foreach ($rows as &$r) { $r['stats'] = stats($r['slug']); $bl = qr_billing($r['slug']); $r['billing'] = ['in_trial' => $bl['in_trial'], 'trial_days_left' => $bl['trial_days_left'], 'current' => $bl['current'], 'due' => $bl['due'], 'due_months' => $bl['due_months'], 'overdue' => $bl['overdue'], 'overdue_months' => $bl['overdue_months'], 'pending_slips' => $bl['pending_slips']]; }
        $cfg = qr_platform()->query("SELECT value FROM config WHERE key='google_client_id'")->fetchColumn() ?: '';
        $pp = qr_platform_pp();
        reply(['shops' => $rows, 'today' => date('Y-m-d'), 'google_client_id' => $cfg, 'fee_rate' => qr_fee_rate(), 'contact' => ['line' => qr_cfg('contact_line'), 'phone' => qr_cfg('contact_phone'), 'email' => qr_cfg('contact_email')], 'platform_pp' => $pp, 'pp_preview' => $pp['id'] ? promptpay_payload($pp['id'], 1) : null]);
    }
    if ($a === 'billing') {
        $slug = strtolower(trim((string)($_GET['slug'] ?? '')));
        if (!qr_valid_slug($slug)) err('ไม่พบร้าน', 404);
        $r = shop_row($slug);
        reply(['shop' => ['slug' => $r['slug'], 'name' => $r['name']]] + qr_billing($slug));
    }
    if ($a === 'bslip') {
        $slug = strtolower(trim((string)($_GET['slug'] ?? ''))); $m = (string)($_GET['month'] ?? '');
        if (!qr_valid_slug($slug) || !qr_valid_month($m)) { http_response_code(404); exit; }
        $f = qr_slip_file($slug, $m); if (!$f) { http_response_code(404); exit; }
        $file = qr_slip_dir() . '/' . $f; $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file);
        if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) { http_response_code(404); exit; }
        header('Content-Type: ' . $mime); header('Cache-Control: private, no-store'); header('Content-Disposition: inline'); readfile($file); exit;
    }
    post(); $b = body();
    if ($a === 'save_config') {
        $id = trim((string)($b['google_client_id'] ?? ''));
        if ($id !== '' && !preg_match('/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/', $id)) err('Client ID ไม่ถูกต้อง (ต้องลงท้ายด้วย .apps.googleusercontent.com)');
        qr_platform()->prepare("INSERT INTO config(key,value) VALUES('google_client_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")->execute([$id]);
        reply(['success' => true]);
    }
    if ($a === 'save_platform_pp') {
        $id = preg_replace('/\D/', '', (string)($b['id'] ?? ''));
        if ($id !== '' && promptpay_id($id) === null) err('หมายเลข PromptPay ไม่ถูกต้อง — ใช้เบอร์มือถือ 10 หลัก, เลขบัตรประชาชน/เลขผู้เสียภาษี 13 หลัก หรือ e-Wallet 15 หลัก');
        qr_set_cfg('platform_pp_id', $id); qr_set_cfg('platform_pp_name', text($b['name'] ?? '', 100));
        reply(['success' => true]);
    }
    if ($a === 'save_contact') {
        $mail = trim((string)($b['email'] ?? ''));
        if ($mail !== '' && !filter_var($mail, FILTER_VALIDATE_EMAIL)) err('อีเมลติดต่อไม่ถูกต้อง');
        qr_set_cfg('contact_line', text($b['line'] ?? '', 100)); qr_set_cfg('contact_phone', text($b['phone'] ?? '', 40)); qr_set_cfg('contact_email', $mail);
        reply(['success' => true]);
    }
    if ($a === 'save_fee') {
        $v = $b['rate'] ?? null;
        if (!is_numeric($v) || (float)$v < 0 || (float)$v > 1000) err('ค่าบริการต้องเป็นตัวเลข 0–1000 บาท');
        qr_set_fee_rate(round((float)$v, 2));
        reply(['success' => true, 'rate' => qr_fee_rate()]);
    }
    $slug = strtolower(trim((string)($b['slug'] ?? '')));
    if (!qr_valid_slug($slug)) err('รหัสร้านใช้ได้เฉพาะ a-z 0-9 และ - (2–31 ตัว)');
    switch ($a) {
        case 'create':
            $name = text($b['name'] ?? '', 100); if ($name === '') err('กรุณาใส่ชื่อร้าน');
            $st = qr_platform()->prepare('SELECT 1 FROM shops WHERE slug=?'); $st->execute([$slug]);
            if ($st->fetch() || is_dir(qr_shop_dir($slug))) err('รหัสร้านนี้ถูกใช้แล้ว');
            $tables = max(1, min(200, (int)($b['tables'] ?? 10)));
            qr_init_shop($slug, $name, $tables, ($b['seed'] ?? '') === 'demo' ? 'demo' : 'empty');
            $owner = qr_gen_password(); $staff = qr_gen_password();
            qr_set_password($slug, 'owner', $owner); qr_set_password($slug, 'staff', $staff);
            qr_platform()->prepare('INSERT INTO shops(slug,name,plan,expires_at,contact,note,created_at,trial_ends) VALUES(?,?,?,?,?,?,?,?)')
                ->execute([$slug, $name, text($b['plan'] ?? '', 40), date_or_null($b['expires_at'] ?? ''), text($b['contact'] ?? '', 200), text($b['note'] ?? '', 500), date('Y-m-d H:i:s'), date_or_null($b['trial_ends'] ?? '')]);
            reply(['success' => true, 'slug' => $slug, 'passwords' => ['owner' => $owner, 'staff' => $staff]]);
        case 'update':
            shop_row($slug);
            $status = in_array($b['status'] ?? 'active', ['active', 'suspended'], true) ? $b['status'] : 'active';
            $name = text($b['name'] ?? '', 100); if ($name === '') err('กรุณาใส่ชื่อร้าน');
            $email = strtolower(trim((string)($b['email'] ?? '')));
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) err('อีเมลไม่ถูกต้อง');
            if ($email !== '' && ($o = qr_shop_by_email($email)) && $o['slug'] !== $slug) err('อีเมลนี้ใช้กับร้าน ' . $o['slug'] . ' แล้ว');
            qr_platform()->prepare('UPDATE shops SET name=?,status=?,plan=?,expires_at=?,contact=?,note=?,email=?,owner_name=?,phone=?,trial_ends=? WHERE slug=?')
                ->execute([$name, $status, text($b['plan'] ?? '', 40), date_or_null($b['expires_at'] ?? ''), text($b['contact'] ?? '', 200), text($b['note'] ?? '', 500),
                           $email, text($b['owner_name'] ?? '', 100), preg_replace('/[^0-9+ -]/', '', text($b['phone'] ?? '', 30)), date_or_null($b['trial_ends'] ?? ''), $slug]);
            reply(['success' => true]);
        case 'reset_password':
            shop_row($slug);
            $role = ($b['role'] ?? '') === 'owner' ? 'owner' : 'staff';
            $pw = qr_gen_password(); qr_set_password($slug, $role, $pw);
            reply(['success' => true, 'role' => $role, 'password' => $pw]);
        case 'impersonate':
            shop_row($slug);
            // Log the super admin into the shop's back office (shop pages use the 'qrsess' session).
            session_write_close();
            session_name('qrsess');
            session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax', 'secure' => true, 'path' => '/qr-order/']);
            $sid = $_COOKIE['qrsess'] ?? '';
            // Never reuse the super session id (still set after write_close): pick the shop cookie or a fresh id.
            session_id(preg_match('/^[a-zA-Z0-9,-]{22,128}$/', $sid) ? $sid : session_create_id());
            session_start();
            session_regenerate_id(true);
            $_SESSION['shops'][$slug] = 'owner';
            reply(['success' => true, 'url' => 'admin.html?s=' . rawurlencode($slug)]);
        case 'mark_paid':
            shop_row($slug);
            if (!qr_mark_paid($slug, (string)($b['month'] ?? ''))) err('บันทึกการชำระได้เฉพาะเดือนที่จบรอบแล้ว');
            reply(['success' => true] + qr_billing($slug));
        case 'reject_slip':
            shop_row($slug);
            if (!qr_reject_slip($slug, (string)($b['month'] ?? ''))) err('ไม่มีสลิปรอตรวจของเดือนนี้');
            reply(['success' => true] + qr_billing($slug));
        case 'mark_unpaid':
            shop_row($slug);
            $m = (string)($b['month'] ?? ''); if (!qr_valid_month($m)) err('เดือนไม่ถูกต้อง');
            qr_mark_unpaid($slug, $m);
            reply(['success' => true] + qr_billing($slug));
        case 'delete':
            $r = shop_row($slug);
            if (($b['confirm'] ?? '') !== $slug) err('พิมพ์รหัสร้านให้ตรงเพื่อยืนยันการลบ');
            $trash = QR_ROOT . '/trash'; if (!is_dir($trash)) mkdir($trash, 0750, true);
            if (is_dir(qr_shop_dir($slug))) rename(qr_shop_dir($slug), $trash . '/' . $slug . '-' . date('Ymd-His'));
            qr_platform()->prepare('DELETE FROM shops WHERE id=?')->execute([$r['id']]);
            reply(['success' => true]);
    }
    err('ไม่พบคำสั่ง', 404);
} catch (Throwable $e) {
    error_log('qr-super: ' . $e->getMessage());
    err('ระบบขัดข้อง กรุณาลองใหม่', 500);
}
