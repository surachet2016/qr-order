<?php
// Platform fee: a flat charge per non-cancelled order, billed by calendar month.
// Unpaid months are counted live from each shop's orders; marking a month paid
// freezes its order count and rate so later fee changes never rewrite history.
declare(strict_types=1);
require_once __DIR__ . '/shop.php';

function qr_billing_schema(): void {
    static $done = false; if ($done) return; $done = true;
    qr_platform()->exec('CREATE TABLE IF NOT EXISTS billing(slug TEXT NOT NULL, month TEXT NOT NULL,
        orders INTEGER NOT NULL, rate REAL NOT NULL, amount REAL NOT NULL, paid_at TEXT, PRIMARY KEY(slug, month))');
}
function qr_valid_month(string $m): bool { return (bool)preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $m); }
function qr_fee_rate(): float {
    $v = qr_platform()->query("SELECT value FROM config WHERE key='fee_per_order'")->fetchColumn();
    return ($v === false || $v === '' || !is_numeric($v)) ? 1.0 : (float)$v;
}
function qr_set_fee_rate(float $r): void {
    qr_platform()->prepare("INSERT INTO config(key,value) VALUES('fee_per_order',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")->execute([(string)$r]);
}
/** ['YYYY-MM' => billable order count] for one shop. */
function qr_order_counts(string $slug): array {
    if (!is_file(qr_shop_dir($slug) . '/orders.sqlite')) return [];
    $out = [];
    foreach (qr_shop_db($slug)->query("SELECT substr(created_at,1,7) m, COUNT(*) c FROM orders WHERE status IS NOT 'cancelled' AND created_at IS NOT NULL GROUP BY 1") as $r)
        if (qr_valid_month((string)$r['m'])) $out[$r['m']] = (int)$r['c'];
    return $out;
}
/** Statement for one shop: newest month first, current month always present. */
function qr_billing(string $slug): array {
    qr_billing_schema();
    $rate = qr_fee_rate(); $cur = date('Y-m'); $counts = qr_order_counts($slug);
    $st = qr_platform()->prepare('SELECT * FROM billing WHERE slug=? AND paid_at IS NOT NULL'); $st->execute([$slug]);
    $paid = []; foreach ($st as $r) $paid[$r['month']] = $r;
    $months = array_values(array_unique(array_merge(array_keys($counts), array_keys($paid), [$cur]))); rsort($months);
    $rows = []; $due = 0.0; $dueMonths = 0;
    foreach ($months as $m) {
        if (isset($paid[$m])) {
            $p = $paid[$m];
            $rows[] = ['month' => $m, 'orders' => (int)$p['orders'], 'rate' => (float)$p['rate'], 'amount' => (float)$p['amount'], 'status' => 'paid', 'paid_at' => $p['paid_at']];
            continue;
        }
        $n = $counts[$m] ?? 0; $amt = round($n * $rate, 2);
        $status = $m === $cur ? 'current' : ($m > $cur ? 'current' : ($n ? 'due' : 'none'));
        if ($status === 'due') { $due += $amt; $dueMonths++; }
        $rows[] = ['month' => $m, 'orders' => $n, 'rate' => $rate, 'amount' => $amt, 'status' => $status, 'paid_at' => null];
    }
    $now = $rows[array_search($cur, array_column($rows, 'month'), true)];
    return ['rate' => $rate, 'month' => $cur, 'current' => $now, 'due' => round($due, 2), 'due_months' => $dueMonths, 'months' => $rows];
}
/** Freeze a finished month as paid. Returns false for the running or a future month. */
function qr_mark_paid(string $slug, string $month): bool {
    if (!qr_valid_month($month) || $month >= date('Y-m')) return false;
    qr_billing_schema();
    $n = qr_order_counts($slug)[$month] ?? 0; $rate = qr_fee_rate();
    qr_platform()->prepare('INSERT INTO billing(slug,month,orders,rate,amount,paid_at) VALUES(?,?,?,?,?,?)
        ON CONFLICT(slug,month) DO UPDATE SET orders=excluded.orders,rate=excluded.rate,amount=excluded.amount,paid_at=excluded.paid_at')
        ->execute([$slug, $month, $n, $rate, round($n * $rate, 2), date('Y-m-d H:i:s')]);
    return true;
}
function qr_mark_unpaid(string $slug, string $month): void {
    qr_billing_schema();
    qr_platform()->prepare('DELETE FROM billing WHERE slug=? AND month=?')->execute([$slug, $month]);
}
