<?php
$password=readline('New staff password: ');if(strlen($password)<12){fwrite(STDERR,"Use at least 12 characters\n");exit(1);}file_put_contents('/var/www/qr-order-data/password.hash',password_hash($password,PASSWORD_DEFAULT),LOCK_EX);chmod('/var/www/qr-order-data/password.hash',0640);echo "Password updated.\n";
