<?php
// Usage (run as www-data):
//   php set-password.php super                 รหัสผู้ดูแลระบบสูงสุด (หน้า super.html)
//   php set-password.php <shop> owner|staff    รหัสเจ้าของร้าน / พนักงาน ของร้านนั้น
//   php set-password.php owner|staff           (ร้าน demo — แบบเดิม)
require '/var/www/qr-order-data/lib/shop.php';
$a = $argv[1] ?? ''; $b = $argv[2] ?? '';
if (in_array($a, ['owner', 'staff'], true)) { $b = $a; $a = 'demo'; }
if ($a === 'super') { $file = QR_ROOT . '/super.hash'; $label = 'ผู้ดูแลระบบสูงสุด'; $other = null; }
elseif (qr_valid_slug($a) && in_array($b, ['owner', 'staff'], true)) {
    if (!is_dir(qr_shop_dir($a))) { fwrite(STDERR, "ไม่พบร้าน: $a\n"); exit(1); }
    $file = qr_shop_dir($a) . '/' . ($b === 'owner' ? 'owner.hash' : 'password.hash');
    $other = qr_shop_dir($a) . '/' . ($b === 'owner' ? 'password.hash' : 'owner.hash');
    $label = ($b === 'owner' ? 'เจ้าของร้าน' : 'พนักงาน') . " ($a)";
} else { fwrite(STDERR, "Usage: php set-password.php super | <shop> owner|staff\n"); exit(1); }
function ask($p) { fwrite(STDOUT, $p); @shell_exec('stty -echo'); $v = trim((string)fgets(STDIN)); @shell_exec('stty echo'); fwrite(STDOUT, "\n"); return $v; }
$p1 = ask("รหัสผ่านใหม่ ($label): ");
if (mb_strlen($p1) < 12) { fwrite(STDERR, "ต้องยาวอย่างน้อย 12 ตัวอักษร\n"); exit(1); }
if (ask('พิมพ์ซ้ำอีกครั้ง: ') !== $p1) { fwrite(STDERR, "รหัสผ่านไม่ตรงกัน\n"); exit(1); }
if ($other && is_file($other) && password_verify($p1, trim(file_get_contents($other)))) { fwrite(STDERR, "ห้ามใช้รหัสเดียวกับอีกบทบาท\n"); exit(1); }
file_put_contents($file, password_hash($p1, PASSWORD_DEFAULT), LOCK_EX); chmod($file, 0640);
echo "ตั้งรหัส$label เรียบร้อย\n";
