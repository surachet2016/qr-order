# QR Order demo

Customer: https://fms.pnu.ac.th/qr-order/?t=<48-character-table-token>
Staff: https://fms.pnu.ac.th/qr-order/staff.html
Admin: https://fms.pnu.ac.th/qr-order/admin.html
Login: https://fms.pnu.ac.th/qr-order/login.html

Set staff password interactively: `sudo -u www-data php /var/www/qr-order-data/set-password.php` (minimum 12 characters). Orders auto-open a table session on first order; staff closes it after payment, immediately hiding the prior bill from customers. Staff and admin share one password. Database and uploaded images live here outside the public web root; images are served through the validated PHP endpoint. QR codes use the bundled MIT qrcode-generator library. Demo items and table tokens were seeded once by init.php.

Code: /var/www/html/qr-order/ ; editable local copy: /home/hermes/projects/qr-order/. This is a demonstration system, not integrated with payment processing. Back up orders.sqlite and uploads together before upgrades. Never expose this directory through Apache.

## Roles / passwords
Two passwords, set on the server (input is hidden, min 12 chars, must differ):
```
sudo -u www-data php /var/www/qr-order-data/set-password.php staff   # พนักงาน: ดู/เปลี่ยนสถานะออเดอร์, รับเรียก, ปิดโต๊ะ
sudo -u www-data php /var/www/qr-order-data/set-password.php owner   # เจ้าของร้าน: ทุกอย่าง + แก้เมนู/ราคา/โต๊ะ/QR/ตั้งค่า
```
Staff are blocked server-side (HTTP 403) from all menu/table/settings/upload actions.

## Multi-shop platform
- Super admin: `super.html` — create/renew/suspend/delete shops, reset shop passwords, open any shop back office, sales overview.
- Set super password: `sudo -u www-data php /var/www/qr-order-data/set-password.php super`
- Shop passwords: `sudo -u www-data php /var/www/qr-order-data/set-password.php <shop> owner|staff`
- Shop URLs carry `?s=<shop>`; requests without `s` default to `demo` (old QR codes keep working).
- Data: `/var/www/qr-order-data/platform.sqlite` (shop registry) and `shops/<shop>/` (orders.sqlite, hashes, uploads). Deleted shops move to `trash/`.
- Shared server code: `lib/shop.php` → deploy to `/var/www/qr-order-data/lib/shop.php`.
