<?php
declare(strict_types=1);
date_default_timezone_set('Asia/Bangkok');
const ROOT='/var/www/qr-order-data';
session_name('qrsess'); session_set_cookie_params(['httponly'=>true,'samesite'=>'Lax','secure'=>true,'path'=>'/qr-order/']); session_start();
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
function reply($x,$c=200){http_response_code($c);echo json_encode($x,JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);exit;}
function err($s,$c=400){reply(['success'=>false,'error'=>$s],$c);}
function db(){static $d;if(!$d){$d=new PDO('sqlite:'.DATA.'/orders.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);$d->exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');}return $d;}
function rows($sql,$args=[]){$s=db()->prepare($sql);$s->execute($args);return $s->fetchAll();}
function one($sql,$args=[]){return rows($sql,$args)[0]??null;}
function run($sql,$args=[]){$s=db()->prepare($sql);$s->execute($args);return $s;}
function body(){return json_decode(file_get_contents('php://input'),true)?:[];}
function post(){if($_SERVER['REQUEST_METHOD']!=='POST')err('POST required',405);if(($_SERVER['HTTP_X_REQUESTED_WITH']??'')!=='XMLHttpRequest')err('Invalid request',403);$o=$_SERVER['HTTP_ORIGIN']??'';if($o&&parse_url($o,PHP_URL_HOST)!==($_SERVER['HTTP_HOST']??''))err('Origin denied',403);}
function role(){return $_SESSION['shops'][SLUG]??null;}
function auth(){if(!role())err('กรุณาเข้าสู่ระบบ',401);}
function owner(){auth();if(role()!=='owner')err('เฉพาะเจ้าของร้านเท่านั้น',403);}
function checkpw($file,$pw){$h=@file_get_contents(DATA.'/'.$file);return $h&&password_verify($pw,trim($h));}
function text($v,$n=100){$s=trim((string)$v);if(mb_strlen($s)>$n)err('ข้อความยาวเกินไป');return $s;}
function token(){return bin2hex(random_bytes(24));}
function table(){ $t=(string)($_GET['t']??body()['token']??'');if(!preg_match('/^[a-f0-9]{48}$/',$t))err('ไม่พบโต๊ะนี้',404);$v=one('SELECT * FROM tables WHERE token=?',[$t]);if(!$v)err('ไม่พบโต๊ะนี้',404);return $v;}
function ratelimit($key,$seconds){$now=time();$r=one('SELECT at FROM limits WHERE key=?',[$key]);if($r&&$now-(int)$r['at']<$seconds)err('โปรดรอสักครู่ก่อนทำรายการอีกครั้ง',429);run('INSERT INTO limits(key,at) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET at=excluded.at',[$key,$now]);}
function orders($session){$out=rows('SELECT * FROM orders WHERE table_session=? ORDER BY id DESC',[$session]);foreach($out as &$o){$o['items']=rows('SELECT item_name AS name,quantity,price,total,note,options_text FROM order_lines WHERE order_id=?',[$o['id']]);$o['table_number']=$o['table_number']??null;}return $out;}
$a=$_GET['action']??'';
try{
$slug=strtolower((string)($_GET['s']??'demo'));if(!preg_match('/^[a-z0-9][a-z0-9-]{1,30}$/',$slug))err('ไม่พบร้านนี้',404);
$pf=new PDO('sqlite:'.ROOT.'/platform.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$st=$pf->prepare('SELECT * FROM shops WHERE slug=?');$st->execute([$slug]);$shop=$st->fetch();
if(!$shop||!is_dir(ROOT.'/shops/'.$slug))err('ไม่พบร้านนี้',404);
if($shop['status']!=='active'||($shop['expires_at']&&$shop['expires_at']<date('Y-m-d')))err('ร้านนี้ปิดให้บริการชั่วคราว กรุณาติดต่อผู้ดูแลระบบ',403);
define('SLUG',$slug);define('DATA',ROOT.'/shops/'.$slug);unset($pf,$st);
if($a==='login'){post();ratelimit('login:'.($_SERVER['REMOTE_ADDR']??''),2);$pw=(string)(body()['password']??'');$r=checkpw('owner.hash',$pw)?'owner':(checkpw('password.hash',$pw)?'staff':null);if(!$r)err('รหัสผ่านไม่ถูกต้อง',401);session_regenerate_id(true);$_SESSION['shops'][SLUG]=$r;reply(['success'=>true,'role'=>$r]);}
if($a==='me'){auth();reply(['role'=>role(),'shop'=>$shop['name'],'slug'=>SLUG]);}
if($a==='logout'){post();auth();unset($_SESSION['shops'][SLUG]);reply(['success'=>true]);}
if($a==='image'){ $id=(int)($_GET['id']??0);$r=one('SELECT image FROM items WHERE id=?',[$id]);if(!$r||!$r['image']){http_response_code(404);exit;} $file=DATA.'/uploads/'.$r['image'];if(!is_file($file)){http_response_code(404);exit;} $mime=(new finfo(FILEINFO_MIME_TYPE))->file($file);if(!in_array($mime,['image/jpeg','image/png','image/webp'],true)){http_response_code(404);exit;}header('Content-Type: '.$mime);header('Cache-Control: public,max-age=3600');readfile($file);exit;}
if($a==='upload'){post();owner();$id=(int)($_POST['id']??0);if(!$id||!one('SELECT id FROM items WHERE id=?',[$id]))err('ไม่พบเมนู');$f=$_FILES['image']??null;if(!$f||$f['error']!==UPLOAD_ERR_OK||$f['size']>2097152||$f['size']<1)err('ไฟล์ต้องไม่เกิน 2MB');$mime=(new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);$ext=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'][$mime]??null;if(!$ext||!getimagesize($f['tmp_name']))err('ต้องเป็นภาพ JPG PNG หรือ WebP');$name=bin2hex(random_bytes(16)).'.'.$ext;if(!move_uploaded_file($f['tmp_name'],DATA.'/uploads/'.$name))err('บันทึกภาพไม่สำเร็จ');$old=one('SELECT image FROM items WHERE id=?',[$id])['image'];run('UPDATE items SET image=? WHERE id=?',[$name,$id]);if($old)@unlink(DATA.'/uploads/'.$old);reply(['success'=>true,'url'=>'api.php?s='.SLUG.'&action=image&id='.$id]);}
if($a==='menu'&&isset($_GET['t'])){$t=table();$sid=(int)$t['session_id'];$items=rows('SELECT * FROM items WHERE active=1 ORDER BY category_id,id');foreach($items as &$i){$i['option_groups']=json_decode($i['options'],true)?:[];$i['image_url']=$i['image']?'api.php?s='.SLUG.'&action=image&id='.$i['id']:null;}reply(['shop'=>['name'=>one("SELECT value FROM settings WHERE key='name'")['value']??'ร้านตัวอย่าง นราคาเฟ่','banner'=>one("SELECT value FROM settings WHERE key='banner'")['value']??'อาหารเช้าอร่อยทุกวัน'],'table'=>$t,'categories'=>rows('SELECT * FROM categories ORDER BY sort,id'),'items'=>$items,'orders'=>$sid?orders($sid):[],'session'=>$sid]);}
if($a==='order'){post();$t=table();ratelimit('order:'.$t['id'],3);$b=body();$lines=$b['items']??[];if(!is_array($lines)||count($lines)<1||count($lines)>30)err('รายการไม่ถูกต้อง');$d=db();$d->beginTransaction();try{$sid=(int)$t['session_id'];if(!$sid){run('INSERT INTO table_sessions(table_id) VALUES(?)',[$t['id']]);$sid=(int)$d->lastInsertId();run('UPDATE tables SET session_id=? WHERE id=?',[$sid,$t['id']]);} $total=0;$clean=[];foreach($lines as $l){$i=one('SELECT * FROM items WHERE id=? AND active=1 AND sold_out=0',[(int)($l['item_id']??0)]);if(!$i)err('เมนูไม่พร้อมจำหน่าย');$q=(int)($l['quantity']??0);if($q<1||$q>30)err('จำนวนไม่ถูกต้อง');$extra=0;$names=[];$groups=json_decode($i['options'],true)?:[];$selected=$l['options']??[];if(!is_array($selected)||count($selected)>20)err('ตัวเลือกไม่ถูกต้อง');foreach($selected as $sel){$found=false;foreach($groups as $g){if((string)$g['id']!==(string)($sel['group_id']??''))continue;foreach(($g['choices']??[]) as $c)if((string)$c['id']===(string)($sel['option_id']??'')){$extra+=(int)$c['price'];$names[]=$c['name'];$found=true;break 2;}}if(!$found)err('ตัวเลือกไม่ถูกต้อง');}$pick=[];foreach($selected as $sel)$pick[(string)($sel['group_id']??'')][]=1;foreach($groups as $g){$n=count($pick[(string)$g['id']]??[]);if(!empty($g['required'])&&$n<1)err('กรุณาเลือก'.($g['name']??'ตัวเลือก'));if(empty($g['multiple'])&&$n>1)err('เลือก'.($g['name']??'ตัวเลือก').'ได้ข้อเดียว');}$unit=(int)$i['price']+$extra;$sum=$unit*$q;$total+=$sum;$clean[]=[$i['name'],$q,$unit,$sum,text($l['note']??'',200),implode(', ',$names)];}if($total>100000)err('ยอดเกินกำหนด');run('INSERT INTO orders(table_session,table_id,table_number,status,total,created_at) VALUES(?,?,?,"new",?,datetime("now","+7 hours"))',[$sid,$t['id'],$t['number'],$total]);$oid=$d->lastInsertId();foreach($clean as $l)run('INSERT INTO order_lines(order_id,item_name,quantity,price,total,note,options_text) VALUES(?,?,?,?,?,?,?)',array_merge([$oid],$l));$d->commit();reply(['success'=>true,'id'=>$oid,'total'=>$total]);}catch(Throwable $e){$d->rollBack();throw $e;}}
if($a==='call'){post();$t=table();ratelimit('call:'.$t['id'],15);$b=body();$reason=text($b['reason']??'เรียกพนักงาน',30);if(!in_array($reason,['เรียกพนักงาน','ขอน้ำ','เช็คบิล'],true))err('เหตุผลไม่ถูกต้อง');run('INSERT INTO calls(table_id,table_number,reason,created_at) VALUES(?,?,?,datetime("now","+7 hours"))',[$t['id'],$t['number'],$reason]);reply(['success'=>true]);}
auth();
if(!in_array($a,['orders','update_order','done_call','close_table'],true))owner();
if($a==='orders'){ $o=rows('SELECT * FROM orders ORDER BY id DESC LIMIT 150');foreach($o as &$v)$v['items']=rows('SELECT item_name AS name,quantity,price,total,note,options_text FROM order_lines WHERE order_id=?',[$v['id']]);reply(['orders'=>$o,'calls'=>rows('SELECT * FROM calls WHERE done=0 ORDER BY id DESC'),'tables'=>rows('SELECT id,number,session_id FROM tables ORDER BY id')]);}
if($a==='report'){owner();
 $from=(string)($_GET['from']??'');$to=(string)($_GET['to']??'');$re='/^\d{4}-\d{2}-\d{2}$/';
 if(!preg_match($re,$from)||!preg_match($re,$to)||$from>$to)err('ช่วงวันที่ไม่ถูกต้อง');
 $ok="status!='cancelled'";$today=date('Y-m-d');
 $k=function($w,$p)use($ok){return one("SELECT COUNT(*) orders,COALESCE(SUM(total),0) sales FROM orders WHERE $ok AND $w",$p);};
 $kpi=['today'=>$k('substr(created_at,1,10)=?',[$today]),'yesterday'=>$k('substr(created_at,1,10)=?',[date('Y-m-d',strtotime('-1 day'))]),
   'month'=>$k('substr(created_at,1,7)=?',[date('Y-m')]),'last_month'=>$k('substr(created_at,1,7)=?',[date('Y-m',strtotime('first day of last month'))]),
   'year'=>$k('substr(created_at,1,4)=?',[date('Y')]),'range'=>$k('substr(created_at,1,10) BETWEEN ? AND ?',[$from,$to]),
   'cancelled_range'=>one("SELECT COUNT(*) orders,COALESCE(SUM(total),0) sales FROM orders WHERE status='cancelled' AND substr(created_at,1,10) BETWEEN ? AND ?",[$from,$to])];
 $daily=rows("SELECT substr(created_at,1,10) d,COUNT(*) orders,SUM(total) sales FROM orders WHERE $ok AND substr(created_at,1,10) BETWEEN ? AND ? GROUP BY d ORDER BY d",[$from,$to]);
 $monthly=rows("SELECT substr(created_at,1,7) m,COUNT(*) orders,SUM(total) sales FROM orders WHERE $ok AND created_at>=? GROUP BY m ORDER BY m",[date('Y-m-01',strtotime('first day of -11 months'))]);
 $yearly=rows("SELECT substr(created_at,1,4) y,COUNT(*) orders,SUM(total) sales FROM orders WHERE $ok GROUP BY y ORDER BY y");
 $items=rows("SELECT l.item_name name,SUM(l.quantity) qty,SUM(l.total) sales,COUNT(DISTINCT o.id) orders FROM order_lines l JOIN orders o ON o.id=l.order_id WHERE o.$ok AND substr(o.created_at,1,10) BETWEEN ? AND ? GROUP BY l.item_name ORDER BY qty DESC,sales DESC",[$from,$to]);
 $hours=rows("SELECT CAST(substr(created_at,12,2) AS INTEGER) h,COUNT(*) orders,SUM(total) sales FROM orders WHERE $ok AND substr(created_at,1,10) BETWEEN ? AND ? GROUP BY h ORDER BY h",[$from,$to]);
 $all=array_column(rows('SELECT name FROM items WHERE active=1'),'name');$sold=array_column($items,'name');
 reply(['kpi'=>$kpi,'daily'=>$daily,'monthly'=>$monthly,'yearly'=>$yearly,'items'=>$items,'hours'=>$hours,'unsold'=>array_values(array_diff($all,$sold)),'from'=>$from,'to'=>$to,'today'=>$today]);}
if($a==='tables')reply(['tables'=>rows('SELECT * FROM tables ORDER BY id')]);
if($a==='menu')reply(['items'=>rows('SELECT * FROM items ORDER BY id'),'categories'=>rows('SELECT * FROM categories ORDER BY sort,id'),'settings'=>rows('SELECT * FROM settings')]);
post();$b=body();$id=(int)($b['id']??0);
switch($a){
case 'update_order':$s=(string)($b['status']??'');$o=one('SELECT status FROM orders WHERE id=?',[$id]);if(!$o||!(in_array($s,['preparing','ready','served','cancelled'],true))||!in_array($s,match($o['status']){'new'=>['preparing','cancelled'],'preparing'=>['ready','cancelled'],'ready'=>['served','cancelled'],default=>[]},true))err('สถานะไม่ถูกต้อง');run('UPDATE orders SET status=? WHERE id=?',[$s,$id]);break;
case 'done_call':run('UPDATE calls SET done=1 WHERE id=?',[$id]);break;
case 'close_table':$t=one('SELECT * FROM tables WHERE id=?',[$id]);if(!$t)err('ไม่พบโต๊ะ');run('UPDATE tables SET session_id=NULL WHERE id=?',[$id]);run('UPDATE table_sessions SET closed_at=datetime("now","+7 hours") WHERE id=?',[$t['session_id']]);break;
case 'save_table':$n=text($b['number']??'',30);if(!$n)err('กรุณาระบุโต๊ะ');if($id)run('UPDATE tables SET number=? WHERE id=?',[$n,$id]);else run('INSERT INTO tables(number,token) VALUES(?,?)',[$n,token()]);break;
case 'regenerate_token':run('UPDATE tables SET token=? WHERE id=?',[token(),$id]);break;
case 'delete_table':run('DELETE FROM tables WHERE id=?',[$id]);break;
case 'save_menu':$n=text($b['name']??'',100);$p=filter_var($b['price']??null,FILTER_VALIDATE_INT);if(!$n||$p===false||$p<0||$p>10000)err('เมนูหรือราคาไม่ถูกต้อง');$cat=(int)($b['category_id']??1);if(!one('SELECT id FROM categories WHERE id=?',[$cat]))err('หมวดไม่ถูกต้อง');$opt=$b['options']??'[]';if(is_array($opt))$opt=json_encode($opt,JSON_UNESCAPED_UNICODE);$og=json_decode($opt,true);if(strlen($opt)>5000||!is_array($og))err('ตัวเลือกไม่ถูกต้อง');foreach($og as $g){if(!is_array($g)||!isset($g['id'],$g['name'])||!is_array($g['choices']??null))err('ตัวเลือกไม่ถูกต้อง');foreach($g['choices'] as $c){if(!isset($c['id'],$c['name'])||!is_int($c['price']??null)||$c['price']<0||$c['price']>5000)err('ราคาตัวเลือกไม่ถูกต้อง');}}$vals=[$n,$p,text($b['description']??'',500),$cat,(int)($b['recommended']??0)?1:0,(int)($b['sold_out']??0)?1:0,$opt,text($b['emoji']??'🍽️',8)];if($id)run('UPDATE items SET name=?,price=?,description=?,category_id=?,recommended=?,sold_out=?,options=?,emoji=? WHERE id=?',array_merge($vals,[$id]));else run('INSERT INTO items(name,price,description,category_id,recommended,sold_out,options,emoji) VALUES(?,?,?,?,?,?,?,?)',$vals);break;
case 'delete_menu':run('DELETE FROM items WHERE id=?',[$id]);break;
case 'save_category':$n=text($b['name']??'',60);if(!$n)err('ชื่อหมวดว่าง');if($id)run('UPDATE categories SET name=? WHERE id=?',[$n,$id]);else run('INSERT INTO categories(name) VALUES(?)',[$n]);break;
case 'delete_category':run('DELETE FROM categories WHERE id=?',[$id]);break;
case 'save_settings':foreach(['name','banner'] as $k)if(isset($b[$k]))run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[$k,text($b[$k],100)]);break;
default:err('ไม่พบคำสั่ง',404);
}reply(['success'=>true]);
}catch(Throwable $e){error_log('qr-order: '.$e->getMessage());err('ระบบขัดข้อง กรุณาลองใหม่',500);}
