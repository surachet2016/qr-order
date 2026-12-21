<?php
// Shared helpers for the multi-shop platform. Included by super-api.php and CLI scripts.
declare(strict_types=1);
if (!defined('QR_ROOT')) define('QR_ROOT', '/var/www/qr-order-data');

function qr_platform(): PDO {
    static $p;
    if (!$p) {
        $p = new PDO('sqlite:' . QR_ROOT . '/platform.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        $p->exec('PRAGMA busy_timeout=5000');
        $p->exec('CREATE TABLE IF NOT EXISTS shops(
            id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT "active", plan TEXT DEFAULT "", expires_at TEXT,
            contact TEXT DEFAULT "", note TEXT DEFAULT "", created_at TEXT)');
        $p->exec('CREATE TABLE IF NOT EXISTS config(key TEXT PRIMARY KEY, value TEXT)');
        // Self-service signup (added later; migrate older databases in place).
        $cols = array_column($p->query('PRAGMA table_info(shops)')->fetchAll(), 'name');
        foreach (['email' => "TEXT DEFAULT ''", 'owner_name' => "TEXT DEFAULT ''", 'phone' => "TEXT DEFAULT ''", 'shop_type' => "TEXT DEFAULT ''", 'trial_ends' => 'TEXT', 'source' => "TEXT DEFAULT 'admin'"] as $c => $t)
            if (!in_array($c, $cols, true)) $p->exec("ALTER TABLE shops ADD COLUMN $c $t");
        $p->exec("CREATE UNIQUE INDEX IF NOT EXISTS shops_email ON shops(email) WHERE email <> ''");
        $p->exec('CREATE TABLE IF NOT EXISTS throttle(key TEXT NOT NULL, at INTEGER NOT NULL)');
    }
    return $p;
}

function qr_valid_slug(string $s): bool { return (bool)preg_match('/^[a-z0-9][a-z0-9-]{1,30}$/', $s); }

/** Slugs a self-service signup may not take (system pages, brand words, look-alikes). */
function qr_reserved_slug(string $s): bool {
    static $r = ['admin','administrator','super','superadmin','root','api','www','web','app','mail','email','smtp','ftp','login','logout','signup','register','account','accounts',
        'help','support','manual','docs','doc','terms','privacy','policy','about','contact','pricing','billing','pay','payment','promptpay','static','assets','vendor','sounds',
        'qr','qrorder','qr-order','order','orders','staff','owner','report','test','demo','dlvtest','official','system','null','undefined','home','index','shop','shops','store'];
    return in_array($s, $r, true) || str_starts_with($s, 'qr-order') || str_starts_with($s, 'admin');
}
/** Sliding-window limiter shared by public endpoints. Returns false when $max hits in $window seconds already happened. */
function qr_throttle(string $key, int $max, int $window): bool {
    $p = qr_platform(); $now = time();
    $p->prepare('DELETE FROM throttle WHERE at < ?')->execute([$now - 86400 * 2]);
    $st = $p->prepare('SELECT COUNT(*) FROM throttle WHERE key=? AND at > ?'); $st->execute([$key, $now - $window]);
    if ((int)$st->fetchColumn() >= $max) return false;
    $p->prepare('INSERT INTO throttle(key,at) VALUES(?,?)')->execute([$key, $now]);
    return true;
}
function qr_shop_by_email(string $email): ?array {
    $st = qr_platform()->prepare("SELECT * FROM shops WHERE email=? AND email <> ''"); $st->execute([strtolower(trim($email))]);
    return $st->fetch() ?: null;
}
/** Starter categories for each shop type offered on the signup form. */
function qr_shop_types(): array {
    return ['cafe' => ['คาเฟ่ / ร้านกาแฟ', ['เมนูแนะนำ', 'กาแฟ', 'ชา / นม', 'เบเกอรี่']],
            'restaurant' => ['ร้านอาหาร', ['เมนูแนะนำ', 'อาหารจานเดียว', 'กับข้าว', 'เครื่องดื่ม']],
            'drinks' => ['ร้านเครื่องดื่ม / ชานม', ['เมนูแนะนำ', 'ชา', 'กาแฟ', 'น้ำผลไม้ / ปั่น']],
            'dessert' => ['ร้านขนม / ของหวาน', ['เมนูแนะนำ', 'ของหวาน', 'เบเกอรี่', 'เครื่องดื่ม']],
            'other' => ['อื่น ๆ', ['เมนูแนะนำ', 'อาหาร', 'เครื่องดื่ม']]];
}

function qr_shop_dir(string $slug): string { return QR_ROOT . '/shops/' . $slug; }

function qr_shop_db(string $slug): PDO {
    $d = new PDO('sqlite:' . qr_shop_dir($slug) . '/orders.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
    $d->exec('PRAGMA busy_timeout=5000');
    return $d;
}

/** Create schema (idempotent). $seed: 'demo' = sample breakfast menu, 'empty' = one category only. */
function qr_init_shop(string $slug, string $name, int $tables = 10, string $seed = 'empty'): void {
    $dir = qr_shop_dir($slug);
    if (!is_dir($dir)) mkdir($dir, 0750, true);
    if (!is_dir("$dir/uploads")) mkdir("$dir/uploads", 0750, true);
    $d = qr_shop_db($slug);
    $d->exec('CREATE TABLE IF NOT EXISTS tables(id INTEGER PRIMARY KEY,number TEXT NOT NULL,token TEXT NOT NULL UNIQUE,session_id INTEGER);
    CREATE TABLE IF NOT EXISTS table_sessions(id INTEGER PRIMARY KEY,table_id INTEGER NOT NULL,closed_at TEXT);
    CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY,name TEXT NOT NULL,sort INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY,name TEXT NOT NULL,price INTEGER NOT NULL,description TEXT DEFAULT "",category_id INTEGER NOT NULL,recommended INTEGER DEFAULT 0,sold_out INTEGER DEFAULT 0,active INTEGER DEFAULT 1,options TEXT DEFAULT "[]",emoji TEXT DEFAULT "🍽️",image TEXT);
    CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,table_session INTEGER,table_id INTEGER,table_number TEXT,status TEXT,total INTEGER,created_at TEXT);
    CREATE TABLE IF NOT EXISTS order_lines(id INTEGER PRIMARY KEY,order_id INTEGER,item_name TEXT,quantity INTEGER,price INTEGER,total INTEGER,note TEXT,options_text TEXT);
    CREATE TABLE IF NOT EXISTS calls(id INTEGER PRIMARY KEY,table_id INTEGER,table_number TEXT,reason TEXT,done INTEGER DEFAULT 0,created_at TEXT);
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY,at INTEGER)');
    if ($d->query('SELECT count(*) FROM tables')->fetchColumn()) return;
    $st = $d->prepare('INSERT INTO tables(number,token) VALUES(?,?)');
    for ($i = 1; $i <= max(1, min($tables, 200)); $i++) $st->execute([(string)$i, bin2hex(random_bytes(24))]);
    $d->prepare("INSERT INTO settings(key,value) VALUES('name',?),('banner',?)")->execute([$name, 'ยินดีต้อนรับ สแกนแล้วสั่งได้เลย']);
    $size = json_encode([['id' => 'size', 'name' => 'ขนาด', 'required' => true, 'choices' => [['id' => 'regular', 'name' => 'ธรรมดา', 'price' => 0], ['id' => 'large', 'name' => 'พิเศษ', 'price' => 10]]]], JSON_UNESCAPED_UNICODE);
    if ($seed !== 'demo') {
        $cats = qr_shop_types()[$seed][1] ?? ['เมนูแนะนำ', 'อาหาร', 'เครื่องดื่ม'];
        $st = $d->prepare('INSERT INTO categories(name,sort) VALUES(?,?)');
        foreach ($cats as $i => $c) $st->execute([$c, $i]);
        return;
    }
    foreach (['เมนูแนะนำ', 'อาหารเช้า', 'ของนึ่ง', 'เครื่องดื่ม'] as $i => $v) $d->prepare('INSERT INTO categories(name,sort) VALUES(?,?)')->execute([$v, $i]);
    $tea = json_encode([['id' => 'sweet', 'name' => 'ระดับความหวาน', 'required' => true, 'choices' => [['id' => 'normal', 'name' => 'หวานปกติ', 'price' => 0], ['id' => 'less', 'name' => 'หวานน้อย', 'price' => 0], ['id' => 'none', 'name' => 'ไม่หวาน', 'price' => 0]]], ['id' => 'size', 'name' => 'ขนาด', 'required' => true, 'choices' => [['id' => 'regular', 'name' => 'ปกติ', 'price' => 0], ['id' => 'large', 'name' => 'พิเศษ', 'price' => 10]]]], JSON_UNESCAPED_UNICODE);
    $items = [['ปาท่องโก๋ชุดเล็ก', 40, 1, '🥖'], ['ข้าวยำสมุนไพร', 55, 1, '🍚'], ['ขนมจีบไก่', 45, 1, '🥟'], ['โรตีกรอบ', 35, 2, '🫓'], ['ปาท่องโก๋สังขยา', 50, 2, '🥖'], ['ข้าวเหนียวไก่ทอด', 60, 2, '🍗'], ['ขนมจีบกุ้ง', 55, 3, '🥟'], ['ซาลาเปาไส้ไก่', 35, 3, '🥟'], ['ขนมถ้วย', 30, 3, '🍮'], ['ชาชัก', 35, 4, '🫖'], ['ชาเย็น', 40, 4, '🧋'], ['กาแฟโบราณ', 35, 4, '☕']];
    $st = $d->prepare('INSERT INTO items(name,price,category_id,emoji,recommended,options) VALUES(?,?,?,?,?,?)');
    foreach ($items as $i => $v) $st->execute([$v[0], $v[1], $v[2], $v[3], $i < 3 ? 1 : 0, $v[2] === 4 ? $tea : $size]);
}

/** Readable random password (no ambiguous chars). */
function qr_gen_password(int $len = 12): string {
    $a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
    $s = '';
    for ($i = 0; $i < $len; $i++) $s .= $a[random_int(0, strlen($a) - 1)];
    return $s;
}

function qr_set_password(string $slug, string $role, string $pw): void {
    $f = qr_shop_dir($slug) . '/' . ($role === 'owner' ? 'owner.hash' : 'password.hash');
    file_put_contents($f, password_hash($pw, PASSWORD_DEFAULT), LOCK_EX);
    chmod($f, 0640);
}
