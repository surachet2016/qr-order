<?php
// Public account endpoint: self-service shop signup, owner login by e-mail, and public platform info for the home page.
declare(strict_types=1);
date_default_timezone_set('Asia/Bangkok');
require '/var/www/qr-order-data/lib/shop.php';
require '/var/www/qr-order-data/lib/billing.php';
// Same session as api.php so a new owner lands in the back office already signed in.
session_name('qrsess');
session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax', 'secure' => true, 'path' => '/qr-order/']);
session_start();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function reply($x, int $c = 200) { http_response_code($c); echo json_encode($x, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE); exit; }
function err(string $m, int $c = 400, array $extra = []) { reply(['success' => false, 'error' => $m] + $extra, $c); }
function body(): array { return json_decode(file_get_contents('php://input'), true) ?: []; }
function post(): void {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') err('POST required', 405);
    if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest') err('Invalid request', 403);
    $o = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($o && parse_url($o, PHP_URL_HOST) !== ($_SERVER['HTTP_HOST'] ?? '')) err('Origin denied', 403);
}
function text($v, int $n): string { $s = trim(preg_replace('/\s+/u', ' ', (string)$v)); if (mb_strlen($s) > $n) err('ข้อความยาวเกินไป'); return $s; }
function ip(): string { return (string)($_SERVER['REMOTE_ADDR'] ?? ''); }
/** Why a slug cannot be used, or '' when it is free. */
function slug_problem(string $s): string {
    if (!qr_valid_slug($s)) return 'ใช้ได้เฉพาะ a-z 0-9 และ - ยาว 2–31 ตัว และขึ้นต้นด้วยตัวอักษรหรือตัวเลข';
    if (qr_reserved_slug($s)) return 'รหัสนี้สงวนไว้สำหรับระบบ กรุณาเลือกรหัสอื่น';
    $st = qr_platform()->prepare('SELECT 1 FROM shops WHERE slug=?'); $st->execute([$s]);
    if ($st->fetch() || is_dir(qr_shop_dir($s))) return 'รหัสร้านนี้มีคนใช้แล้ว';
    return '';
}
function cfg(string $k): string { $st = qr_platform()->prepare('SELECT value FROM config WHERE key=?'); $st->execute([$k]); return (string)($st->fetchColumn() ?: ''); }

$a = $_GET['action'] ?? '';
try {
    if ($a === 'public') {
        reply(['fee_rate' => qr_fee_rate(), 'trial' => '1 เดือน', 'types' => array_map(fn($t) => $t[0], qr_shop_types()),
               'contact' => ['line' => cfg('contact_line'), 'phone' => cfg('contact_phone'), 'email' => cfg('contact_email')]]);
    }
    if ($a === 'check_slug') {
        if (!qr_throttle('slug:' . ip(), 60, 60)) err('โปรดรอสักครู่แล้วลองใหม่', 429);
        $s = strtolower(trim((string)($_GET['slug'] ?? '')));
        $p = slug_problem($s); reply(['ok' => $p === '', 'error' => $p]);
    }
    if ($a === 'signup') {
        post(); $b = body();
        if (trim((string)($b['website'] ?? '')) !== '') err('ไม่สามารถสมัครได้', 400);            // honeypot: humans never see this field
        if (!qr_throttle('signup-try:' . ip(), 10, 3600)) err('ลองสมัครหลายครั้งเกินไป กรุณาลองใหม่ภายหลัง', 429);
        $name = text($b['name'] ?? '', 100); if (mb_strlen($name) < 2) err('กรุณาใส่ชื่อร้าน', 400, ['field' => 'name']);
        $slug = strtolower(trim((string)($b['slug'] ?? '')));
        if ($p = slug_problem($slug)) err($p, 400, ['field' => 'slug']);
        $owner = text($b['owner_name'] ?? '', 100); if (mb_strlen($owner) < 2) err('กรุณาใส่ชื่อเจ้าของร้าน', 400, ['field' => 'owner_name']);
        $phone = preg_replace('/\D/', '', (string)($b['phone'] ?? ''));
        if (!preg_match('/^0\d{8,9}$/', $phone)) err('เบอร์โทรไม่ถูกต้อง (ตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0)', 400, ['field' => 'phone']);
        $email = strtolower(trim((string)($b['email'] ?? '')));
        if (strlen($email) > 120 || !filter_var($email, FILTER_VALIDATE_EMAIL)) err('อีเมลไม่ถูกต้อง', 400, ['field' => 'email']);
        if (qr_shop_by_email($email)) err('อีเมลนี้สมัครร้านไว้แล้ว — เข้าสู่ระบบด้วยอีเมลนี้ได้เลย', 400, ['field' => 'email']);
        $pw = (string)($b['password'] ?? '');
        if (strlen($pw) < 8 || strlen($pw) > 200) err('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร', 400, ['field' => 'password']);
        if (strcasecmp($pw, $email) === 0 || strcasecmp($pw, $slug) === 0 || preg_match('/^(.)\1+$|^(12345678|password|qwertyui)/i', $pw)) err('รหัสผ่านเดาง่ายเกินไป', 400, ['field' => 'password']);
        $type = (string)($b['type'] ?? 'other'); if (!isset(qr_shop_types()[$type])) $type = 'other';
        if (empty($b['accept'])) err('กรุณายอมรับเงื่อนไขการใช้งานและนโยบายความเป็นส่วนตัว', 400, ['field' => 'accept']);
        // Only successful signups count toward the per-IP and platform-wide caps.
        if (!qr_throttle('signup-ip:' . ip(), 3, 86400)) err('สมัครจากเครือข่ายนี้ครบ 3 ร้านต่อวันแล้ว หากต้องการเปิดร้านเพิ่ม กรุณาติดต่อผู้ดูแลระบบ', 429);
        if (!qr_throttle('signup-all', 30, 3600)) err('ขณะนี้มีผู้สมัครจำนวนมาก กรุณาลองใหม่ในอีกสักครู่', 429);

        $p = qr_platform(); $p->beginTransaction();
        try {
            if (slug_problem($slug)) { $p->rollBack(); err('รหัสร้านนี้มีคนใช้แล้ว', 400, ['field' => 'slug']); }
            $trial = date('Y-m-d', strtotime('+1 month'));
            $p->prepare("INSERT INTO shops(slug,name,status,plan,contact,note,created_at,email,owner_name,phone,shop_type,trial_ends,source) VALUES(?,?,'active','',?,'',?,?,?,?,?,?,'signup')")
              ->execute([$slug, $name, "$owner · $phone", date('Y-m-d H:i:s'), $email, $owner, $phone, $type, $trial]);
            qr_init_shop($slug, $name, 1, $type);
            qr_set_password($slug, 'owner', $pw);
            qr_set_password($slug, 'staff', bin2hex(random_bytes(16)));          // unusable until the owner sets one
            $d = qr_shop_db($slug);
            $d->exec("INSERT OR REPLACE INTO settings(key,value) VALUES('onboarding','1'),('staff_pw_set','0')");
            $p->commit();
        } catch (Throwable $e) { if ($p->inTransaction()) $p->rollBack(); throw $e; }
        session_regenerate_id(true);
        $_SESSION['shops'][$slug] = 'owner';
        reply(['success' => true, 'slug' => $slug, 'trial_ends' => $trial, 'url' => 'admin.html?s=' . rawurlencode($slug) . '&welcome=1']);
    }
    if ($a === 'login') {
        post(); $b = body();
        if (!qr_throttle('login:' . ip(), 8, 60)) err('ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอ 1 นาที', 429);
        $email = strtolower(trim((string)($b['email'] ?? '')));
        if (!qr_throttle('login-mail:' . md5($email), 10, 900)) err('ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่', 429);
        $shop = qr_shop_by_email($email); $pw = (string)($b['password'] ?? '');
        $h = $shop ? @file_get_contents(qr_shop_dir($shop['slug']) . '/owner.hash') : false;
        if (!$shop || !$h || !password_verify($pw, trim($h))) err('อีเมลหรือรหัสผ่านไม่ถูกต้อง', 401);
        if ($shop['status'] !== 'active' || ($shop['expires_at'] && $shop['expires_at'] < date('Y-m-d'))) err('ร้านนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ', 403);
        session_regenerate_id(true);
        $_SESSION['shops'][$shop['slug']] = 'owner';
        reply(['success' => true, 'slug' => $shop['slug'], 'url' => 'admin.html?s=' . rawurlencode($shop['slug'])]);
    }
    err('ไม่พบคำสั่ง', 404);
} catch (Throwable $e) {
    error_log('qr-account: ' . $e->getMessage());
    err('ระบบขัดข้อง กรุณาลองใหม่', 500);
}
