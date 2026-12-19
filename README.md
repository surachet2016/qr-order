# QR Order demo

Customer: https://fms.pnu.ac.th/qr-order/?t=<48-character-table-token>
Staff: https://fms.pnu.ac.th/qr-order/staff.html
Admin: https://fms.pnu.ac.th/qr-order/admin.html
Login: https://fms.pnu.ac.th/qr-order/login.html

Set staff password interactively: `sudo -u www-data php /var/www/qr-order-data/set-password.php` (minimum 12 characters). Orders auto-open a table session on first order; staff closes it after payment, immediately hiding the prior bill from customers. Staff and admin share one password. Database and uploaded images live here outside the public web root; images are served through the validated PHP endpoint. QR codes use the bundled MIT qrcode-generator library. Demo items and table tokens were seeded once by init.php.

Code: /var/www/html/qr-order/ ; editable local copy: /home/hermes/projects/qr-order/. This is a demonstration system, not integrated with payment processing. Back up orders.sqlite and uploads together before upgrades. Never expose this directory through Apache.
