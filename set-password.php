<?php
// Usage: sudo -u www-data php /var/www/qr-order-data/set-password.php staff|owner
$role = $argv[1] ?? '';
$files = ['staff' => 'password.hash', 'owner' => 'owner.hash'];
if (!isset($files[$role])) { fwrite(STDERR, "Usage: php set-password.php staff|owner\n  staff = พนักงาน (ดูและจัดการออเดอร์)\n  owner = เจ้าของร้าน (ทุกอย่าง รวมแก้เมนู)\n"); exit(1); }
$dir = '/var/www/qr-order-data/';
function ask($prompt) { fwrite(STDOUT, $prompt); @shell_exec('stty -echo'); $v = trim((string)fgets(STDIN)); @shell_exec('stty echo'); fwrite(STDOUT, "\n"); return $v; }
$label = $role === 'owner' ? 'เจ้าของร้าน' : 'พนักงาน';
$p1 = ask("รหัสผ่านใหม่ ($label): ");
if (mb_strlen($p1) < 12) { fwrite(STDERR, "ต้องยาวอย่างน้อย 12 ตัวอักษร\n"); exit(1); }
if (ask('พิมพ์ซ้ำอีกครั้ง: ') !== $p1) { fwrite(STDERR, "รหัสผ่านไม่ตรงกัน\n"); exit(1); }
$other = $dir . $files[$role === 'owner' ? 'staff' : 'owner'];
if (is_file($other) && password_verify($p1, trim(file_get_contents($other)))) { fwrite(STDERR, "ห้ามใช้รหัสเดียวกับอีกบทบาท\n"); exit(1); }
file_put_contents($dir . $files[$role], password_hash($p1, PASSWORD_DEFAULT), LOCK_EX);
chmod($dir . $files[$role], 0640);
echo "ตั้งรหัส$label เรียบร้อย\n";
