<?php
// One-time: move the single-shop data into shops/demo and register it in platform.sqlite.
require '/var/www/qr-order-data/lib/shop.php';
date_default_timezone_set('Asia/Bangkok');
$R = QR_ROOT; $dst = qr_shop_dir('demo');
if (!is_dir("$R/shops")) mkdir("$R/shops", 0750, true);
if (!is_dir($dst)) {
    mkdir($dst, 0750, true);
    foreach (['orders.sqlite', 'owner.hash', 'password.hash', 'uploads'] as $f) if (file_exists("$R/$f")) rename("$R/$f", "$dst/$f");
    if (!is_dir("$dst/uploads")) mkdir("$dst/uploads", 0750);
    echo "moved data to shops/demo\n";
}
$p = qr_platform();
$name = qr_shop_db('demo')->query("SELECT value FROM settings WHERE key='name'")->fetchColumn() ?: 'ร้านตัวอย่าง';
$p->prepare('INSERT OR IGNORE INTO shops(slug,name,plan,note,created_at) VALUES(?,?,?,?,?)')->execute(['demo', $name, 'ทดลอง', 'ร้านตัวอย่างเดิม', date('Y-m-d H:i:s')]);
echo "platform shops: ", $p->query('SELECT COUNT(*) FROM shops')->fetchColumn(), "\n";
