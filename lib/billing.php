<?php
// Platform fee: a flat charge per non-cancelled order, billed by calendar month.
// A finished month is due on the 5th of the following month and becomes "overdue" after that day.
// Shops pay by PromptPay and upload a slip; the amount is frozen when the slip is submitted,
// and confirming the payment keeps that frozen amount so later fee changes never rewrite history.
declare(strict_types=1);
require_once __DIR__ . '/shop.php';

if (!function_exists('promptpay_id')) {
    function promptpay_id($v){$d=preg_replace('/\D/','',(string)$v);if(strlen($d)===10&&$d[0]==='0')return ['01','0066'.substr($d,1)];if(strlen($d)===11&&substr($d,0,2)==='66')return ['01','0066'.substr($d,2)];if(strlen($d)===13)return ['02',$d];if(strlen($d)===15)return ['03',$d];return null;}
}
if (!function_exists('promptpay_payload')) {
    function promptpay_payload($id,$amount=null){$p=promptpay_id($id);if(!$p)return null;$f=fn($k,$v)=>$k.str_pad((string)strlen($v),2,'0',STR_PAD_LEFT).$v;
     $acc=$f('00','A000000677010111').$f($p[0],$p[1]);$s=$f('00','01').$f('01',$amount!==null?'12':'11').$f('29',$acc).$f('58','TH').$f('53','764');
     if($amount!==null)$s.=$f('54',number_format((float)$amount,2,'.',''));$s.='6304';
     $crc=0xFFFF;for($i=0,$n=strlen($s);$i<$n;$i++){$crc^=ord($s[$i])<<8;for($j=0;$j<8;$j++)$crc=($crc&0x8000)?(($crc<<1)^0x1021)&0xFFFF:($crc<<1)&0xFFFF;}
     return $s.strtoupper(str_pad(dechex($crc),4,'0',STR_PAD_LEFT));}
}

function qr_billing_schema(): void {
    static $done = false; if ($done) return; $done = true;
    $p = qr_platform();
    $p->exec('CREATE TABLE IF NOT EXISTS billing(slug TEXT NOT NULL, month TEXT NOT NULL,
        orders INTEGER NOT NULL, rate REAL NOT NULL, amount REAL NOT NULL, paid_at TEXT, PRIMARY KEY(slug, month))');
    $cols = array_column($p->query('PRAGMA table_info(billing)')->fetchAll(), 'name');
    foreach (['pay_status' => "TEXT DEFAULT ''", 'slip' => 'TEXT', 'slip_at' => 'TEXT'] as $c => $t)
        if (!in_array($c, $cols, true)) $p->exec("ALTER TABLE billing ADD COLUMN $c $t");
}
function qr_valid_month(string $m): bool { return (bool)preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $m); }
function qr_due_date(string $m): string { return date('Y-m-05', strtotime("$m-01 +1 month")); }
function qr_cfg(string $k, string $def = ''): string { $s = qr_platform()->prepare('SELECT value FROM config WHERE key=?'); $s->execute([$k]); $v = $s->fetchColumn(); return $v === false ? $def : (string)$v; }
function qr_set_cfg(string $k, string $v): void { qr_platform()->prepare('INSERT INTO config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')->execute([$k, $v]); }
function qr_fee_rate(): float { $v = qr_cfg('fee_per_order'); return ($v === '' || !is_numeric($v)) ? 1.0 : (float)$v; }
function qr_set_fee_rate(float $r): void { qr_set_cfg('fee_per_order', (string)$r); }
/** Where shops send the platform fee. */
function qr_platform_pp(): array { $id = qr_cfg('platform_pp_id'); return ['id' => promptpay_id($id) ? $id : '', 'name' => qr_cfg('platform_pp_name')]; }
function qr_slip_dir(): string { $d = QR_ROOT . '/billing-slips'; if (!is_dir($d)) mkdir($d, 0750, true); return $d; }
function qr_valid_slip_name(string $n): bool { return (bool)preg_match('/^[a-f0-9]{32}\.(jpg|png|webp)$/', $n); }

/** First day that is billed (YYYY-MM-DD) for shops on a free trial, else null. */
function qr_trial_ends(string $slug): ?string {
    $st = qr_platform()->prepare('SELECT trial_ends FROM shops WHERE slug=?'); $st->execute([$slug]);
    $v = (string)($st->fetchColumn() ?: ''); return preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : null;
}
/** ['YYYY-MM' => billable order count] for one shop. */
function qr_order_counts(string $slug): array {
    if (!is_file(qr_shop_dir($slug) . '/orders.sqlite')) return [];
    $out = []; $from = qr_trial_ends($slug) ?? '0000-00-00';   // orders during the free trial are not billed
    $st = qr_shop_db($slug)->prepare("SELECT substr(created_at,1,7) m, COUNT(*) c FROM orders WHERE status IS NOT 'cancelled' AND created_at IS NOT NULL AND created_at >= ? GROUP BY 1");
    $st->execute([$from]);
    foreach ($st as $r)
        if (qr_valid_month((string)$r['m'])) $out[$r['m']] = (int)$r['c'];
    return $out;
}
function qr_bill_rows(string $slug): array {
    qr_billing_schema();
    $st = qr_platform()->prepare('SELECT * FROM billing WHERE slug=?'); $st->execute([$slug]);
    $out = []; foreach ($st as $r) $out[$r['month']] = $r; return $out;
}
/** Statement for one shop: newest month first, current month always present. */
function qr_billing(string $slug, ?string $today = null): array {
    $today = $today ?? date('Y-m-d'); $cur = substr($today, 0, 7);
    $rate = qr_fee_rate(); $counts = qr_order_counts($slug); $recs = qr_bill_rows($slug);
    $months = array_values(array_unique(array_merge(array_keys($counts), array_keys($recs), [$cur]))); rsort($months);
    $rows = []; $due = 0.0; $dueMonths = 0; $over = 0.0; $overMonths = 0; $pending = 0;
    foreach ($months as $m) {
        $r = $recs[$m] ?? null; $dd = qr_due_date($m);
        $base = ['month' => $m, 'due_date' => $dd, 'paid_at' => null, 'slip' => false, 'rejected' => false];
        if ($r && $r['paid_at']) { $rows[] = ['orders' => (int)$r['orders'], 'rate' => (float)$r['rate'], 'amount' => (float)$r['amount'], 'status' => 'paid', 'paid_at' => $r['paid_at'], 'slip' => (bool)$r['slip']] + $base; continue; }
        if ($m >= $cur) { $n = $counts[$m] ?? 0; $rows[] = ['orders' => $n, 'rate' => $rate, 'amount' => round($n * $rate, 2), 'status' => 'current'] + $base; continue; }
        if ($r && $r['pay_status'] === 'submitted') {
            $rows[] = ['orders' => (int)$r['orders'], 'rate' => (float)$r['rate'], 'amount' => (float)$r['amount'], 'status' => 'submitted', 'slip' => true, 'slip_at' => $r['slip_at']] + $base;
            $due += (float)$r['amount']; $dueMonths++; $pending++; continue;
        }
        $n = $counts[$m] ?? 0; $amt = round($n * $rate, 2);
        $status = $n ? ($today > $dd ? 'overdue' : 'due') : 'none';
        if ($n) { $due += $amt; $dueMonths++; } if ($status === 'overdue') { $over += $amt; $overMonths++; }
        $rows[] = ['orders' => $n, 'rate' => $rate, 'amount' => $amt, 'status' => $status, 'rejected' => ($r['pay_status'] ?? '') === 'rejected'] + $base;
    }
    $now = $rows[array_search($cur, array_column($rows, 'month'), true)];
    $te = qr_trial_ends($slug); $left = $te && $te > $today ? (int)round((strtotime($te) - strtotime($today)) / 86400) : 0;
    return ['trial_ends' => $te, 'in_trial' => $left > 0, 'trial_days_left' => $left, 'rate' => $rate, 'month' => $cur, 'today' => $today, 'current' => $now, 'due' => round($due, 2), 'due_months' => $dueMonths,
            'overdue' => round($over, 2), 'overdue_months' => $overMonths, 'pending_slips' => $pending, 'months' => $rows];
}
/** Record a shop's transfer slip for a finished, unpaid month; freezes the amount being paid. */
function qr_submit_slip(string $slug, string $month, string $file, ?string $today = null): bool {
    $cur = substr($today ?? date('Y-m-d'), 0, 7);
    if (!qr_valid_month($month) || $month >= $cur || !qr_valid_slip_name($file)) return false;
    $r = qr_bill_rows($slug)[$month] ?? null; if ($r && $r['paid_at']) return false;
    $n = qr_order_counts($slug)[$month] ?? 0; if (!$n) return false; $rate = qr_fee_rate();
    qr_platform()->prepare("INSERT INTO billing(slug,month,orders,rate,amount,paid_at,pay_status,slip,slip_at) VALUES(?,?,?,?,?,NULL,'submitted',?,?)
        ON CONFLICT(slug,month) DO UPDATE SET orders=excluded.orders,rate=excluded.rate,amount=excluded.amount,pay_status='submitted',slip=excluded.slip,slip_at=excluded.slip_at")
        ->execute([$slug, $month, $n, $rate, round($n * $rate, 2), $file, date('Y-m-d H:i:s')]);
    return true;
}
function qr_slip_file(string $slug, string $month): string {
    $r = qr_bill_rows($slug)[$month] ?? null; $f = (string)($r['slip'] ?? '');
    return qr_valid_slip_name($f) && is_file(qr_slip_dir() . '/' . $f) ? $f : '';
}
/** Mark a finished month paid. Uses the slip snapshot when one was submitted, otherwise the live count. */
function qr_mark_paid(string $slug, string $month): bool {
    if (!qr_valid_month($month) || $month >= date('Y-m')) return false;
    $r = qr_bill_rows($slug)[$month] ?? null;
    if ($r && $r['pay_status'] === 'submitted') {
        qr_platform()->prepare("UPDATE billing SET paid_at=?, pay_status='paid' WHERE slug=? AND month=?")->execute([date('Y-m-d H:i:s'), $slug, $month]);
        return true;
    }
    $n = qr_order_counts($slug)[$month] ?? 0; $rate = qr_fee_rate();
    qr_platform()->prepare("INSERT INTO billing(slug,month,orders,rate,amount,paid_at,pay_status) VALUES(?,?,?,?,?,?,'paid')
        ON CONFLICT(slug,month) DO UPDATE SET orders=excluded.orders,rate=excluded.rate,amount=excluded.amount,paid_at=excluded.paid_at,pay_status='paid'")
        ->execute([$slug, $month, $n, $rate, round($n * $rate, 2), date('Y-m-d H:i:s')]);
    return true;
}
function qr_reject_slip(string $slug, string $month): bool {
    $r = qr_bill_rows($slug)[$month] ?? null; if (!$r || $r['pay_status'] !== 'submitted') return false;
    $f = qr_slip_file($slug, $month); if ($f) @unlink(qr_slip_dir() . '/' . $f);
    qr_platform()->prepare("UPDATE billing SET pay_status='rejected', slip=NULL WHERE slug=? AND month=?")->execute([$slug, $month]);
    return true;
}
function qr_mark_unpaid(string $slug, string $month): void {
    $f = qr_slip_file($slug, $month); if ($f) @unlink(qr_slip_dir() . '/' . $f);
    qr_platform()->prepare('DELETE FROM billing WHERE slug=? AND month=?')->execute([$slug, $month]);
}
