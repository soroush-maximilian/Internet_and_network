/**
 * Cloudflare WARP -> WireGuard config generator (Cloudflare Worker, ES module)
 *
 * Changes vs. the original:
 *  - ES Modules syntax (`export default { fetch }`) instead of the legacy
 *    service-worker `addEventListener('fetch')`.
 *  - tweetnacl (~18 KB) removed: X25519 keys come from the native WebCrypto API.
 *  - Unknown routes / methods are rejected BEFORE any upstream call is made.
 *  - Device registration and endpoint-list lookup run in parallel.
 *  - Endpoint list is cached at the edge (cf.cacheTtl) and has a timeout.
 *  - No stack traces leaked to clients; responses are `no-store`.
 */

// Single-page UI (English primary / Persian secondary, complete-language switch). Served at "/".
const UI_HTML = `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f6821f">
<title>WARP WireGuard / AmneziaWG Config Generator</title>
<style>
:root{--bg:#f5f6f8;--card:#fff;--fg:#1c2230;--mut:#667085;--bd:#dfe3ea;--ac:#f6821f;--ac2:#d96a0b}
@media(prefers-color-scheme:dark){:root{--bg:#10141b;--card:#181e28;--fg:#e8ecf3;--mut:#93a0b4;--bd:#2a3342}}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.7 system-ui,Tahoma,sans-serif}
main{max-width:640px;margin:0 auto;padding:12px 14px calc(16px + env(safe-area-inset-bottom))}
h1{font-size:19px;margin:6px 0 2px}
.sub{color:var(--mut);margin:0 0 12px;font-size:13px}
.tabs{display:flex;gap:6px;background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:4px;margin:6px 0 8px}
.tabs a{flex:1;text-align:center;padding:10px 4px;border-radius:9px;color:var(--fg);text-decoration:none;font-weight:600;font-size:15px}
.tabs a.on{background:var(--ac);color:#fff}
.tip{font-size:13px;color:var(--mut);margin:0 2px 12px}.tip a{color:var(--ac)}
.card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:14px;margin-bottom:12px}
h2{font-size:15px;margin:0 0 6px}
label{display:block;margin:10px 0 4px;color:var(--mut);font-size:13px}
select,textarea,input{width:100%;min-height:46px;padding:10px;border:1px solid var(--bd);border-radius:10px;background:var(--bg);color:var(--fg);font:inherit;font-size:16px}
input{direction:ltr;text-align:left}
textarea{direction:ltr;text-align:left;font-family:ui-monospace,Consolas,monospace;font-size:14px;line-height:1.5;min-height:130px;resize:vertical}
.hint{font-size:13px;color:var(--mut);margin-top:6px}
.row{display:flex;gap:8px;margin-top:10px}
button{flex:1;min-height:48px;padding:10px;border:0;border-radius:10px;background:var(--ac);color:#fff;font:inherit;font-weight:700;cursor:pointer;touch-action:manipulation}
button:active{background:var(--ac2)}button.sec{background:transparent;color:var(--fg);border:1px solid var(--bd)}
button.big{width:100%;min-height:52px;font-size:17px}
button:disabled{opacity:.5;cursor:wait}
.st{font-size:13px;color:var(--mut);margin-top:6px;min-height:20px}.err{color:#d92d20}
details.card summary{cursor:pointer;font-weight:600;font-size:15px;min-height:30px;list-style-position:inside}
details[open] summary{margin-bottom:6px}
footer{text-align:center;color:var(--mut);font-size:12px;padding:8px}footer a{color:var(--ac)}
.seg{display:flex;gap:4px;border:1px solid var(--bd);border-radius:10px;padding:3px;background:var(--card)}
.seg button{min-height:34px;padding:6px 12px;border:0;border-radius:7px;background:transparent;color:var(--mut);font-weight:700}
.seg button.on{background:var(--ac);color:#fff}
.tr{display:inline}
.tr .en{display:inline}
.tr .fa{display:none}
body.lang-fa .tr .en{display:none}
body.lang-fa .tr .fa{display:inline}
</style>
</head>
<body><main>
<div class="row" style="justify-content:space-between;align-items:center;margin:6px 0 8px">
  <h1 style="margin:0"><span class="tr"><span class="en">Free Cloudflare WARP Config</span><span class="fa" lang="fa" dir="rtl">کانفیگ رایگان Cloudflare WARP</span></span></h1>
  <div class="seg" role="group" aria-label="Language">
    <button id="lang-en" class="on" type="button" aria-pressed="true">EN</button>
    <button id="lang-fa" type="button" aria-pressed="false">FA</button>
  </div>
</div>
<nav class="tabs"><a class="on" href="/">WireGuard</a><a href="/amnezia">AmneziaWG</a></nav>
<p class="tip"><span class="tr"><span class="en">If your ISP blocks regular WireGuard, go to the <a href="/amnezia">AmneziaWG</a> tab; that config is obfuscated and only works with Amnezia clients.</span><span class="fa" lang="fa" dir="rtl">اگر اپراتور شما اتصال WireGuard معمولی را مسدود میکند، به تب <a href="/amnezia">AmneziaWG</a> بروید؛ آن کانفیگ مبهمسازی شده است و فقط با کلاینت Amnezia کار میکند.</span></span></p>
<p class="tip"><span class="tr"><span class="en">To find a good endpoint for your network, use the <a href="https://github.com/soroush-maximilian/warp-endpoint-scanner" target="_blank" rel="noopener noreferrer">WARP endpoint scanner</a>.</span><span class="fa" lang="fa" dir="rtl">برای پیدا کردن Endpoint مناسب اینترنت خودتان، از <a href="https://github.com/soroush-maximilian/warp-endpoint-scanner" target="_blank" rel="noopener noreferrer">اسکنر Endpoint وارپ</a> استفاده کنید.</span></span></p>

<section class="card">
<h2><span class="tr"><span class="en">1. Choose endpoint and client</span><span class="fa" lang="fa" dir="rtl">۱. اندپوینت و کلاینت را انتخاب کنید</span></span></h2>
<label for="src"><span class="tr"><span class="en">Endpoint source</span><span class="fa" lang="fa" dir="rtl">نوع Endpoint</span></span></label>
<select id="src">
<option value="public" data-en="Public list (one random config)" data-fa="لیست عمومی (یک کانفیگ با Endpoint تصادفی)">Public list (one random config)</option>
<option value="ipv4-recommended" data-en="Recommended IPv4 (one config per endpoint)" data-fa="IPv4 پیشنهادی (یک کانفیگ برای هر Endpoint)">Recommended IPv4 (one config per endpoint)</option>
<option value="ipv6-recommended" data-en="Recommended IPv6 (one config per endpoint)" data-fa="IPv6 پیشنهادی (یک کانفیگ برای هر Endpoint)">Recommended IPv6 (one config per endpoint)</option>
<option value="mine" data-en="My list (one config per saved endpoint)" data-fa="لیست من (یک کانفیگ برای هر Endpoint ذخیرهشده)">My list (one config per saved endpoint)</option>
</select>
<label for="fmt"><span class="tr"><span class="en">Client</span><span class="fa" lang="fa" dir="rtl">کلاینت</span></span></label>
<select id="fmt" aria-label="Client">
<option value="v2ray" data-en="v2rayNG / NekoBox / Hiddify (link)" data-fa="v2rayNG / NekoBox / Hiddify (لینک)">v2rayNG / NekoBox / Hiddify (link)</option>
<option value="conf" data-en="Official WireGuard (.conf file)" data-fa="WireGuard رسمی (فایل .conf)">Official WireGuard (.conf file)</option>
<option value="raw" data-en="Advanced: compact JSON" data-fa="پیشرفته: JSON خلاصه">Advanced: compact JSON</option>
<option value="full" data-en="Advanced: full Cloudflare JSON" data-fa="پیشرفته: JSON کامل کلودفلیر">Advanced: full Cloudflare JSON</option>
</select>
<div class="hint" id="hint"></div>
<div class="row"><button class="big" id="gen"><span class="tr"><span class="en">Generate new config</span><span class="fa" lang="fa" dir="rtl">ساخت کانفیگ جدید</span></span></button></div>
<div class="st" id="st1"></div>
<label for="out"><span class="tr"><span class="en">Output</span><span class="fa" lang="fa" dir="rtl">خروجی</span></span></label>
<textarea id="out" readonly data-ph-en="Result appears here" data-ph-fa="نتیجه اینجا نمایش داده میشود" placeholder="Result appears here"></textarea>
<div class="row">
<button class="sec" id="copy"><span class="tr"><span class="en">Copy</span><span class="fa" lang="fa" dir="rtl">کپی</span></span></button>
<button class="sec" id="dl"><span class="tr"><span class="en">Download</span><span class="fa" lang="fa" dir="rtl">دانلود</span></span></button>
</div>
</section>

<details class="card">
<summary><span class="tr"><span class="en">More settings (custom endpoints and name)</span><span class="fa" lang="fa" dir="rtl">تنظیمات بیشتر (Endpoint شخصی و نام)</span></span></summary>
<label for="name"><span class="tr"><span class="en">Config name</span><span class="fa" lang="fa" dir="rtl">نام کانفیگ</span></span></label>
<input id="name" value="sevo-wg" maxlength="32" spellcheck="false" autocapitalize="off" autocomplete="off">
<label for="eps"><span class="tr"><span class="en">My endpoints (scanner output, one <bdi dir="ltr">IP:PORT</bdi> per line)</span><span class="fa" lang="fa" dir="rtl">Endpointهای من (خروجی اسکنر؛ هر خط <bdi dir="ltr">IP:PORT</bdi>)</span></span></label>
<textarea id="eps" data-ph-en="162.159.192.1:2408&#10;188.114.97.5:864 ping 45ms&#10;[2606:4700:d0::1]:2408" data-ph-fa="162.159.192.1:2408&#10;188.114.97.5:864 ping 45ms&#10;[2606:4700:d0::1]:2408" placeholder="162.159.192.1:2408&#10;188.114.97.5:864 ping 45ms&#10;[2606:4700:d0::1]:2408" spellcheck="false"></textarea>
<div class="hint"><span class="tr"><span class="en">Extra text such as ping is ignored. The list is stored only in your browser.</span><span class="fa" lang="fa" dir="rtl">متن اضافه مثل پینگ نادیده گرفته میشود. ذخیرهسازی فقط در مرورگر شما انجام میشود.</span></span></div>
<div class="row">
<button id="save"><span class="tr"><span class="en">Add &amp; save</span><span class="fa" lang="fa" dir="rtl">افزودن و ذخیره</span></span></button>
<button class="sec" id="clear"><span class="tr"><span class="en">Clear</span><span class="fa" lang="fa" dir="rtl">پاک کردن</span></span></button>
</div>
<div class="st" id="st2"></div>
</details>

<footer>by&gt; <a href="https://github.com/soroush-maximilian">soroush-maximilian</a> · <a href="/help">/help</a></footer>
</main>
<script>
(function(){
var $=function(i){return document.getElementById(i)};
var lang='en';
var DICT={' Endpoint ذخیره شده است.': ' endpoint(s) saved.', 'هیچ Endpoint معتبری پیدا نشد.': 'No valid endpoint found.', 'ذخیره شد: ': 'Saved: ', ' Endpoint معتبر.': ' valid endpoint(s).', 'لیست شما خالی است. ابتدا Endpoint اضافه کنید.': 'Your list is empty. Add an endpoint first.', 'در حال ساخت...': 'Building...', ' کانفیگ ساخته شد (': ' config(s) built (', ' تا ': ' to ', 'آماده شد.': 'Ready.', 'خطا: ': 'Error: ', 'کپی شد.': 'Copied.', 'لینک را کپی کنید و در برنامه از مسیر «افزودن از کلیپ‌بورد» وارد کنید.': 'Copy the link and import it in the app via "Add from clipboard".', 'فایل را دانلود و در برنامه‌ی WireGuard با «Import from file» وارد کنید.': 'Download the file and import it in WireGuard via "Import from file".', 'فقط برای توسعه‌دهندگان و ابزارهای دیگر.': 'For developers and other tools only.', 'پاسخ خام کلودفلیر؛ برای استفاده‌ی عادی لازم نیست.': 'Raw Cloudflare response; not needed for normal use.'};
function T(s){return lang==='fa'?s:(DICT[s]!==undefined?DICT[s]:s)}
var KEY='warp_my_endpoints',NL=String.fromCharCode(10),files=[];
var IPV4_RECOMMENDED=['8.6.112.25:1701','8.6.112.25:891','8.6.112.172:1701','8.6.112.172:891'];
var IPV6_RECOMMENDED=['[2606:4700:d0::16f7:d0dd:8281:53b]:968','[2606:4700:d0::8b46:3a14:4fbf:5029]:968','[2606:4700:d1::c4d9:8f0a:e48b:e30b]:864','[2606:4700:d0::993f:bdac:1b5:c8db]:864','[2606:4700:d0::e87b:ff64:583a:9fa9]:864','[2606:4700:d1::9ea9:b1b8:2dbe:9f20]:864','[2606:4700:d0::18cf:fd24:173b:cfa8]:968','[2606:4700:d0::1ada:7cde:7e9c:3d1]:968','[2606:4700:d0::993f:bdac:1b5:c8db]:968','[2606:4700:d0::fb69:3fcb:e206:536c]:864','[2606:4700:d1::19f6:a965:61f3:d5db]:968','[2606:4700:d1::2800:5dd3:57d7:164d]:864','[2606:4700:d1::356:5fe1:68ff:a119]:968','[2606:4700:d1::4553:1aa8:92f6:474d]:968','[2606:4700:d1::4649:aa7a:ea12:cd24]:864','[2606:4700:d1::4649:aa7a:ea12:cd24]:968','[2606:4700:d1::5834:b99b:7572:3479]:864','[2606:4700:d1::a385:14f:35e2:ba7f]:968','[2606:4700:d1::bea9:c03:9233:41af]:968','[2606:4700:d1::f781:bbbe:5c06:d311]:864','[2606:4700:d1::f781:bbbe:5c06:d311]:968','[2606:4700:d0::11a8:8330:b3e3:1ab3]:864','[2606:4700:d0::42d9:f53a:714c:6c11]:968','[2606:4700:d0::5a1a:c2cb:d29d:3e6b]:968','[2606:4700:d0::8ad9:3336:7c62:3a7f]:968'];
var V4=/(\\b(?:\\d{1,3}\\.){3}\\d{1,3}):(\\d{1,5})\\b/g;
var V6=/\\[([0-9a-fA-F:]+)\\]:(\\d{1,5})\\b/g;
function load(){try{return JSON.parse(localStorage.getItem(KEY))||[]}catch(e){return[]}}
function store(a){try{localStorage.setItem(KEY,JSON.stringify(a))}catch(e){}}
function okV4(ip){return ip.split('.').every(function(o){return +o<=255})}
function parse(t){
  var r=[],m;V4.lastIndex=0;V6.lastIndex=0;
  while((m=V4.exec(t))){if(okV4(m[1])&&+m[2]>0&&+m[2]<65536)r.push(m[1]+':'+m[2])}
  while((m=V6.exec(t))){if(+m[2]>0&&+m[2]<65536)r.push('['+m[1]+']:'+m[2])}
  return r;
}
function show(){var a=load();$('eps').value=a.join(NL);$('st2').className='st';$('st2').textContent=a.length+T(' Endpoint ذخیره شده است.')}
$('save').onclick=function(){
  var seen={},all=[];
  parse($('eps').value).forEach(function(e){if(!seen[e]){seen[e]=1;all.push(e)}});
  if(!all.length){$('st2').className='st err';$('st2').textContent=T('هیچ Endpoint معتبری پیدا نشد.');return}
  store(all);show();$('st2').textContent=T('ذخیره شد: ')+all.length+T(' Endpoint معتبر.');
};
$('clear').onclick=function(){store([]);show()};

var ext={v2ray:'txt',conf:'conf',raw:'json',full:'json'};
$('gen').onclick=async function(){
  var st=$('st1'),btn=$('gen'),fmt=$('fmt').value,mode=$('src').value;
  var name=$('name').value.trim()||'sevo-wg',nq='name='+encodeURIComponent(name);
  st.className='st';files=[];
  var mine=load();
  var recommended=mode==='ipv4-recommended'?IPV4_RECOMMENDED:mode==='ipv6-recommended'?IPV6_RECOMMENDED:[];
  if((mode==='mine'||recommended.length)&&!mine.length&&mode==='mine'){st.className='st err';st.textContent=T('لیست شما خالی است. ابتدا Endpoint اضافه کنید.');return}
  btn.disabled=true;st.textContent=T('در حال ساخت...');
  try{
    var batch=(mode==='mine'||recommended.length>0)&&(fmt==='v2ray'||fmt==='conf'),r,t;
    if(batch){
      var batchEndpoints=recommended.length?recommended:mine;
      r=await fetch('/batch?'+nq,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoints:batchEndpoints,name:name}),cache:'no-store'});
      t=await r.text();if(!r.ok)throw new Error(t);
      var j=JSON.parse(t);
      if(fmt==='v2ray')t=j.configs.map(function(c){return c.link}).join(NL);
      else{files=j.configs.map(function(c){return{name:c.name+'.conf',data:c.conf}});
        t=j.configs.map(function(c){return '# ===== '+c.name+'.conf ====='+NL+c.conf}).join(NL)}
      st.textContent=j.configs.length+T(' کانفیگ ساخته شد (')+j.configs[0].name+T(' تا ')+j.configs[j.configs.length-1].name+').';
    }else{
      var q='?'+nq;
      if(mode==='mine')q+='&endpoint='+encodeURIComponent(mine[0]);
      if(mode==='ipv4-recommended')q+='&endpoint='+encodeURIComponent(IPV4_RECOMMENDED[Math.floor(Math.random()*IPV4_RECOMMENDED.length)]);
      if(mode==='ipv6-recommended')q+='&endpoint='+encodeURIComponent(IPV6_RECOMMENDED[Math.floor(Math.random()*IPV6_RECOMMENDED.length)]);
      r=await fetch('/'+fmt+q,{cache:'no-store'});t=await r.text();if(!r.ok)throw new Error(t);
      st.textContent=T('آماده شد.');
    }
    $('out').value=t;
  }catch(e){st.className='st err';st.textContent=T('خطا: ')+e.message}
  btn.disabled=false;
};
$('copy').onclick=function(){
  var v=$('out').value;if(!v)return;
  (navigator.clipboard?navigator.clipboard.writeText(v):Promise.reject()).then(function(){$('st1').textContent=T('کپی شد.')},function(){$('out').select();document.execCommand('copy')});
};
function crc(b){var t=crc.t,c,i,k,r=-1;if(!t){t=crc.t=[];for(i=0;i<256;i++){c=i;for(k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[i]=c>>>0}}
  for(i=0;i<b.length;i++)r=t[(r^b[i])&255]^(r>>>8);return(r^-1)>>>0}
function zip(list){ // store-only ZIP, no compression
  var enc=new TextEncoder(),parts=[],cd=[],off=0,size=0;
  list.forEach(function(f){
    var n=enc.encode(f.name),d=enc.encode(f.data),c=crc(d),h=new DataView(new ArrayBuffer(30)),e=new DataView(new ArrayBuffer(46));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(12,0x21,true);
    h.setUint32(14,c,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,n.length,true);
    e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);e.setUint16(6,20,true);e.setUint16(8,0x800,true);e.setUint16(14,0x21,true);
    e.setUint32(16,c,true);e.setUint32(20,d.length,true);e.setUint32(24,d.length,true);e.setUint16(28,n.length,true);e.setUint32(42,off,true);
    parts.push(h.buffer,n,d);cd.push(e.buffer,n);off+=30+n.length+d.length;
  });
  cd.forEach(function(p){size+=p.byteLength});
  var end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);end.setUint16(8,list.length,true);end.setUint16(10,list.length,true);end.setUint32(12,size,true);end.setUint32(16,off,true);
  return new Blob(parts.concat(cd,[end.buffer]),{type:'application/zip'});
}
function save(blob,fn){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=fn;a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},1000)}
$('dl').onclick=function(){
  var v=$('out').value;if(!v)return;
  var nm=$('name').value.trim()||'sevo-wg';
  if(files.length>1)save(zip(files),nm+'.zip');
  else save(new Blob([v],{type:'text/plain'}),(files.length?files[0].name:nm+'.'+ext[$('fmt').value]));
};
var H={v2ray:['Copy the link and import it in the app via "Add from clipboard".',"لینک را کپی کنید و در برنامه از مسیر «افزودن از کلیپ‌بورد» وارد کنید."],conf:['Download the file and import it in WireGuard via "Import from file".',"فایل را دانلود و در برنامه‌ی WireGuard با «Import from file» وارد کنید."],raw:['For developers and other tools only.',"فقط برای توسعه‌دهندگان و ابزارهای دیگر."],full:['Raw Cloudflare response; not needed for normal use.',"پاسخ خام کلودفلیر؛ برای استفاده‌ی عادی لازم نیست."]};
function hint(){var v=H[$('fmt').value];$('hint').textContent=lang==='fa'?v[1]:v[0]}
$('fmt').onchange=hint;
function setLang(next){
  lang=next==='fa'?'fa':'en';
  document.body.classList.toggle('lang-fa',lang==='fa');
  document.documentElement.lang=lang;
  document.documentElement.dir=lang==='fa'?'rtl':'ltr';
  $('lang-en').classList.toggle('on',lang==='en');
  $('lang-fa').classList.toggle('on',lang==='fa');
  $('lang-en').setAttribute('aria-pressed',String(lang==='en'));
  $('lang-fa').setAttribute('aria-pressed',String(lang==='fa'));
  Array.prototype.forEach.call(document.querySelectorAll('option[data-en]'),function(o){
    o.textContent=lang==='fa'?o.getAttribute('data-fa'):o.getAttribute('data-en');
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-ph-en]'),function(el){
    el.placeholder=lang==='fa'?el.getAttribute('data-ph-fa'):el.getAttribute('data-ph-en');
  });
  try{localStorage.setItem('awg-lang',lang)}catch(e){}
  hint();show();$('st1').textContent=T('آماده شد.');
}
$('lang-en').onclick=function(){setLang('en')};
$('lang-fa').onclick=function(){setLang('fa')};
hint();show();
var savedLang='en';try{savedLang=localStorage.getItem('awg-lang')||'en'}catch(e){}
setLang(savedLang);
})();
</script>
</body></html>
`;

// Generated from src/amnezia.html — do not edit by hand.
// Run `npm run build:ui` after changing the HTML source.
const AMNEZIA_HTML = "<!doctype html>\r\n<html lang=\"en\" dir=\"ltr\">\r\n<head>\r\n<meta charset=\"utf-8\">\r\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\r\n<meta name=\"theme-color\" content=\"#f28c28\">\r\n<title>AmneziaWG Config Builder / سازنده کانفیگ AmneziaWG | WARP</title>\r\n<style>\r\n  :root{\r\n    --bg:#0b1118;--panel:#131d28;--panel-2:#0f1822;--field:#0a121b;\r\n    --border:#243141;--border-strong:#35475c;--text:#e8eef6;--muted:#96a6b9;\r\n    --faint:#6d7d91;--accent:#f28c28;--ok:#4bd39a;--warn:#f3c468;--bad:#e06565;\r\n    --radius:14px;--mono:ui-monospace,SFMono-Regular,Consolas,\"Liberation Mono\",monospace;\r\n    --sans:\"Segoe UI\",Tahoma,system-ui,-apple-system,sans-serif;\r\n  }\r\n  *{box-sizing:border-box}\r\n  html{scroll-behavior:smooth}\r\n  body{margin:0;background:var(--bg);color:var(--text);font-family:var(--sans);font-size:14px;line-height:1.6;-webkit-font-smoothing:antialiased}\r\n  button,input,select,textarea{font:inherit}\r\n  button{cursor:pointer}\r\n  a{color:var(--accent)}\r\n  .app{max-width:1240px;margin:0 auto;padding:28px 22px 56px}\r\n  .masthead{border-bottom:1px solid var(--border);padding-bottom:20px;margin-bottom:24px}\r\n  .topline{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}\r\n  .wordmark{font-family:var(--mono);font-size:13px;letter-spacing:.14em;color:var(--muted)}\r\n  .wordmark b{color:var(--accent);font-weight:700}\r\n  .tabs{display:flex;gap:6px;background:var(--panel-2);border:1px solid var(--border);border-radius:10px;padding:4px}\r\n  .tabs a{padding:6px 14px;border-radius:7px;color:var(--muted);text-decoration:none;font-size:13px;font-weight:600}\r\n  .tabs a.on{background:var(--accent);color:#201304}\r\n  h1{font-size:26px;line-height:1.35;margin:16px 0 4px;letter-spacing:-.01em}\r\n  .lede{margin:0;color:var(--muted);max-width:78ch}\r\n  .notice{margin-top:14px;display:flex;align-items:flex-start;gap:10px;color:var(--warn);font-size:13px}\r\n  .notice .dot{width:7px;height:7px;border-radius:50%;background:var(--warn);flex:0 0 auto;margin-top:8px}\r\n  .workspace{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);gap:22px;align-items:start}\r\n  .panel{background:var(--panel);border:1px solid var(--border);border-radius:var(--radius)}\r\n  .panel-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;border-bottom:1px solid var(--border)}\r\n  .panel-head h2{margin:0;font-size:16px;font-weight:650}\r\n  .panel-head .step{font-family:var(--mono);font-size:11px;color:var(--faint);letter-spacing:.1em}\r\n  .panel-body{padding:20px}\r\n  .block+.block{margin-top:26px;padding-top:24px;border-top:1px solid var(--border)}\r\n  .block-title{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 4px;font-size:15px;font-weight:650}\r\n  .block-title small{font-size:12px;font-weight:400;color:var(--faint)}\r\n  .block-hint{margin:0 0 14px;color:var(--muted);font-size:13px}\r\n  .field{margin-bottom:14px}\r\n  .field label{display:block;font-size:13px;color:var(--muted);margin-bottom:6px}\r\n  .field label small{color:var(--faint);font-weight:400}\r\n  .control{width:100%;min-height:44px;background:var(--field);color:var(--text);border:1px solid var(--border);border-radius:9px;padding:10px 12px;outline:none;transition:border-color .15s,box-shadow .15s}\r\n  .control::placeholder{color:#5e6d80}\r\n  .control:focus{border-color:var(--accent);box-shadow:0 0 0 3px rgba(242,140,40,.14)}\r\n  .control[dir=ltr]{text-align:left;font-family:var(--mono);font-size:13px}\r\n  textarea.control{min-height:118px;resize:vertical;line-height:1.6}\r\n  select.control{appearance:none;background-image:linear-gradient(45deg,transparent 50%,var(--muted) 50%),linear-gradient(135deg,var(--muted) 50%,transparent 50%);background-position:calc(100% - 18px) 50%,calc(100% - 13px) 50%;background-size:5px 5px,5px 5px;background-repeat:no-repeat;padding-inline-end:34px}\r\n  .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 14px}\r\n  .grid-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 12px}\r\n  .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}\r\n  .row .control{flex:1 1 200px}\r\n  .hint{font-size:12px;color:var(--faint);margin-top:5px}\r\n  .seg{display:flex;background:var(--panel-2);border:1px solid var(--border);border-radius:10px;padding:3px;gap:3px;margin-bottom:16px}\r\n  .seg button{flex:1;border:0;background:transparent;color:var(--muted);border-radius:7px;padding:9px 10px;font-size:12.5px;min-height:38px}\r\n  .seg button.on,.seg button[aria-selected=true]{background:var(--accent);color:#201304;font-weight:650}\r\n  .btn{min-height:42px;border-radius:9px;border:1px solid var(--border-strong);background:transparent;color:var(--text);padding:9px 15px;font-size:13px;transition:background .15s,border-color .15s,transform .1s}\r\n  .btn:hover{background:rgba(255,255,255,.05);border-color:var(--muted)}\r\n  .btn:active{transform:translateY(1px)}\r\n  .btn:disabled{opacity:.55;cursor:wait}\r\n  .btn-primary{background:var(--accent);border-color:var(--accent);color:#201304;font-weight:650}\r\n  .btn-primary:hover{background:#ff9d3d;border-color:#ff9d3d}\r\n  .btn-sm{min-height:38px;padding:7px 12px;font-size:12px}\r\n  .btn-quiet{border-color:transparent;color:var(--muted)}\r\n  .btn-quiet:hover{color:var(--text)}\r\n  .hidden{display:none!important}\r\n  details.advanced{border:1px solid var(--border);border-radius:10px;background:var(--panel-2);margin-top:16px}\r\n  details.advanced>summary{cursor:pointer;padding:12px 14px;font-size:13px;color:var(--muted);list-style:none;display:flex;align-items:center;justify-content:space-between;gap:10px}\r\n  details.advanced>summary::-webkit-details-marker{display:none}\r\n  details.advanced>summary::after{content:\"＋\";color:var(--accent);font-family:var(--mono)}\r\n  details.advanced[open]>summary::after{content:\"－\"}\r\n  .advanced-body{padding:4px 14px 16px;border-top:1px solid var(--border)}\r\n  .switch{display:flex;align-items:center;gap:9px;margin:12px 0 4px;font-size:13px;color:var(--muted);cursor:pointer}\r\n  .switch input{accent-color:var(--accent);width:17px;height:17px}\r\n  .warning{color:var(--warn);font-size:12px;margin:6px 0 10px}\r\n  .output-panel{position:sticky;top:20px}\r\n  .output-meta{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 20px 0;font-size:12px;color:var(--faint)}\r\n  .output-meta b{color:var(--muted);font-family:var(--mono);font-weight:500}\r\n  pre.config{margin:12px 20px 0;padding:16px;background:var(--field);border:1px solid var(--border);border-radius:10px;min-height:330px;max-height:56vh;overflow:auto;direction:ltr;text-align:left;font-family:var(--mono);font-size:12.5px;line-height:1.75;color:var(--text);white-space:pre-wrap;word-break:break-all;tab-size:2}\r\n  .c-key{color:var(--accent)}.c-comment{color:var(--faint)}.c-val{color:#dbe6f3}\r\n  .output-actions{display:flex;gap:10px;flex-wrap:wrap;padding:16px 20px 20px}\r\n  .status{display:flex;align-items:flex-start;gap:8px;margin:0 20px 14px;padding:10px 12px;border-radius:9px;font-size:12.5px;background:rgba(75,211,154,.08);color:var(--ok);border:1px solid rgba(75,211,154,.25)}\r\n  .status.bad{background:rgba(243,196,104,.08);border-color:rgba(243,196,104,.28);color:var(--warn)}\r\n  .footer{margin-top:26px;color:var(--faint);font-size:12px;text-align:center}\r\n  .footer a{color:var(--muted)}\r\n  .toast{position:fixed;inset-inline-end:22px;bottom:22px;z-index:10;background:var(--panel);border:1px solid var(--border-strong);border-radius:10px;padding:11px 16px;font-size:13px;color:var(--text);box-shadow:0 12px 30px rgba(0,0,0,.4);opacity:0;transform:translateY(8px);pointer-events:none;transition:opacity .2s,transform .2s}\r\n  .toast.show{opacity:1;transform:none}\r\n  /* bilingual primary/secondary strings */\r\n  /* one complete language at a time: EN by default, FA when toggled */\r\n  .tr{display:inline}\r\n  .tr .en{display:inline;font-size:1em;color:inherit}\r\n  .tr .fa{display:none;font-size:1em;color:inherit;font-style:normal}\r\n  body.lang-fa .tr .en{display:none}\r\n  body.lang-fa .tr .fa{display:inline}\r\n  .btn .tr{flex-direction:row;gap:6px;flex-wrap:wrap;justify-content:center;align-items:center}\r\n  @media(max-width:920px){.workspace{grid-template-columns:1fr}.output-panel{position:static}pre.config{max-height:none;min-height:260px}h1{font-size:22px}}\r\n  @media(max-width:560px){.app{padding:20px 14px 40px}.grid,.grid-3{grid-template-columns:1fr}.panel-body{padding:16px}.output-actions{flex-direction:column}.output-actions .btn{width:100%}}\r\n  @media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}\r\n</style>\r\n</head>\r\n<body>\r\n<div class=\"app\">\r\n  <header class=\"masthead\">\r\n    <div class=\"topline\">\r\n      <div class=\"wordmark\">AMNEZIA<b>·</b>WG / CONFIG BUILDER</div>\r\n      <div class=\"row\" style=\"justify-content:flex-end;gap:8px\">\r\n        <div class=\"seg\" style=\"margin:0\" role=\"group\" aria-label=\"Language\">\r\n          <button id=\"lang-en\" class=\"on\" type=\"button\" aria-pressed=\"true\">EN</button>\r\n          <button id=\"lang-fa\" type=\"button\" aria-pressed=\"false\">FA</button>\r\n        </div>\r\n        <nav class=\"tabs\"><a href=\"/\">WireGuard</a><a class=\"on\" href=\"/amnezia\">AmneziaWG</a></nav>\r\n      </div>\r\n    </div>\r\n    <h1><span class=\"tr\"><span class=\"en\">AmneziaWG Config Builder</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">سازنده کانفیگ AmneziaWG</span></span></h1>\r\n    <p class=\"lede\"><span class=\"tr\"><span class=\"en\">Paste your own WireGuard config, or generate a fresh one with a WARP key. AmneziaWG obfuscation parameters are added right in your browser.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">کانفیگ وایرگارد خودتان را بچسبانید یا یک کانفیگ تازه با کلید WARP بسازید؛ پارامترهای مبهمسازی AmneziaWG در مرورگر شما اضافه میشود.</span></span></p>\r\n    <div class=\"notice\"><span class=\"dot\"></span><span class=\"tr\"><span class=\"en\">The AmneziaWG output only works with an AmneziaWG client, not the regular WireGuard app.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">خروجی AmneziaWG فقط با کلاینت AmneziaWG کار میکند، نه برنامه WireGuard معمولی.</span></span></div>\r\n  </header>\r\n\r\n  <main class=\"workspace\">\r\n    <section class=\"panel\">\r\n      <div class=\"panel-head\"><h2><span class=\"tr\"><span class=\"en\">Config input</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">ورودی کانفیگ</span></span></h2><span class=\"step\">01 / SOURCE</span></div>\r\n      <div class=\"panel-body\">\r\n\r\n        <div class=\"block\">\r\n          <h3 class=\"block-title\"><span class=\"tr\"><span class=\"en\">Config source</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">منبع کانفیگ</span></span> <small><span class=\"tr\"><span class=\"en\">two modes</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">دو حالت</span></span></small></h3>\r\n          <p class=\"block-hint\"><span class=\"tr\"><span class=\"en\">Choose one of the two sources below.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">یکی از دو منابع زیر را انتخاب کنید.</span></span></p>\r\n          <div class=\"seg\" role=\"tablist\" aria-label=\"Config source\">\r\n            <button id=\"src-user\" role=\"tab\" tabindex=\"0\" type=\"button\" aria-selected=\"true\"><span class=\"tr\"><span class=\"en\">My WireGuard</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">وایرگارد من</span></span></button>\r\n            <button id=\"src-warp\" role=\"tab\" tabindex=\"-1\" type=\"button\" aria-selected=\"false\"><span class=\"tr\"><span class=\"en\">WARP-generated WireGuard</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">وایرگارد ساختهشده با WARP</span></span></button>\r\n          </div>\r\n\r\n          <div id=\"userBox\">\r\n            <div class=\"field\">\r\n              <label for=\"userConf\"><span class=\"tr\"><span class=\"en\">WireGuard config(s)</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">کانفیگ(های) WireGuard</span></span></label>\r\n              <textarea id=\"userConf\" class=\"control\" dir=\"ltr\" spellcheck=\"false\" autocomplete=\"off\" placeholder=\"[Interface]&#10;PrivateKey = ...&#10;Address = 10.0.0.2/32&#10;[Peer]&#10;PublicKey = ...&#10;Endpoint = 162.159.192.1:2408\"></textarea>\r\n              <div class=\"hint\"><span class=\"tr\"><span class=\"en\">Paste several configs back to back; each becomes a separate file. Lines like <span dir=\"ltr\"># ===== name.conf =====</span> act as separators and file names. Existing Amnezia parameters are extracted too.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">چند کانفیگ را پشت سر هم بچسبانید؛ هر کانفیگ جداگانه ساخته میشود. خطوطی مانند <span dir=\"ltr\"># ===== name.conf =====</span> جداکننده و نام فایلاند. پارامترهای Amnezia موجود هم استخراج میشوند.</span></span></div>\r\n            </div>\r\n            <div class=\"row\">\r\n              <button id=\"parseUser\" class=\"btn btn-sm\" type=\"button\"><span class=\"tr\"><span class=\"en\">Extract fields</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">استخراج فیلدها از کانفیگ</span></span></button>\r\n              <button id=\"buildUser\" class=\"btn btn-primary\" type=\"button\"><span class=\"tr\"><span class=\"en\">Build from my config</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">ساخت از کانفیگ من</span></span></button>\r\n            </div>\r\n          </div>\r\n\r\n          <div id=\"warpBox\" class=\"hidden\">\r\n            <div class=\"field\">\r\n              <label for=\"epSource\"><span class=\"tr\"><span class=\"en\">Endpoint source</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">منبع Endpoint</span></span></label>\r\n              <select id=\"epSource\" class=\"control\" dir=\"ltr\">\r\n                <option value=\"public\" data-en=\"Public list (random)\" data-fa=\"لیست عمومی (تصادفی)\">Public list (random)</option>\r\n                <option value=\"ipv4\" data-en=\"Recommended IPv4\" data-fa=\"IPv4 پیشنهادی\">Recommended IPv4</option>\r\n                <option value=\"ipv6\" data-en=\"Recommended IPv6\" data-fa=\"IPv6 پیشنهادی\">Recommended IPv6</option>\r\n                <option value=\"mine\" data-en=\"My saved list\" data-fa=\"لیست من\">My saved list</option>\r\n              </select>\r\n            </div>\r\n            <div class=\"field\">\r\n              <label for=\"ep\"><span class=\"tr\"><span class=\"en\">Custom endpoint <small>(optional)</small></span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">Endpoint دلخواه (اختیاری)</span></span></label>\r\n              <input id=\"ep\" class=\"control\" dir=\"ltr\" spellcheck=\"false\" autocomplete=\"off\" placeholder=\"162.159.192.1:2408\">\r\n              <div class=\"hint\"><span class=\"tr\"><span class=\"en\">If set, it is used with the \"Public list\" source.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">اگر پر باشد، روی منبع «لیست عمومی» استفاده میشود.</span></span></div>\r\n            </div>\r\n            <details class=\"advanced\">\r\n              <summary><span class=\"tr\"><span class=\"en\">My endpoints (scanner output)</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">Endpointهای من (خروجی اسکنر)</span></span></summary>\r\n              <div class=\"advanced-body\">\r\n                <textarea id=\"eps\" class=\"control\" dir=\"ltr\" spellcheck=\"false\" placeholder=\"162.159.192.1:2408&#10;188.114.97.5:864 ping 45ms&#10;[2606:4700:d0::1]:2408\" style=\"min-height:100px\"></textarea>\r\n                <div class=\"row\" style=\"margin-top:10px\">\r\n                  <button id=\"saveEps\" class=\"btn btn-sm\" type=\"button\"><span class=\"tr\"><span class=\"en\">Add &amp; save</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">افزودن و ذخیره</span></span></button>\r\n                  <button id=\"clearEps\" class=\"btn btn-sm btn-quiet\" type=\"button\"><span class=\"tr\"><span class=\"en\">Clear</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">پاک کردن</span></span></button>\r\n                </div>\r\n                <div class=\"hint\" id=\"epsStatus\"></div>\r\n              </div>\r\n            </details>\r\n            <div class=\"field\" style=\"margin-top:14px\">\r\n              <label for=\"warpName\"><span class=\"tr\"><span class=\"en\">Config name</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">نام کانفیگ</span></span></label>\r\n              <input id=\"warpName\" class=\"control\" dir=\"ltr\" spellcheck=\"false\" maxlength=\"32\" value=\"sevo-awg\">\r\n            </div>\r\n            <button id=\"buildWarp\" class=\"btn btn-primary\" type=\"button\"><span class=\"tr\"><span class=\"en\">Generate fresh WARP config</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">ساخت کانفیگ WARP تازه</span></span></button>\r\n          </div>\r\n        </div>\r\n\r\n        <div class=\"block\">\r\n          <h3 class=\"block-title\"><span class=\"tr\"><span class=\"en\">AmneziaWG parameters</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">پارامترهای AmneziaWG</span></span></h3>\r\n          <p class=\"block-hint\"><span class=\"tr\"><span class=\"en\">Jc is the packet count (1–128); Jmin/Jmax are packet sizes in bytes, with Jmin ≤ Jmax. Defaults are realistic.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">Jc تعداد پکتهاست (۱–۱۲۸)؛ Jmin و Jmax اندازهٔ پکت به بایت است و باید Jmin ≤ Jmax باشد. پیشفرضها واقعیتر شدهاند.</span></span></p>\r\n\r\n          <div class=\"grid-3\">\r\n            <div class=\"field\">\r\n              <label for=\"preset\"><span class=\"tr\"><span class=\"en\">Preset</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">پریست</span></span></label>\r\n              <select id=\"preset\" class=\"control\" dir=\"ltr\">\r\n                <option value=\"light\" data-en=\"Light (3 / 40 / 70)\" data-fa=\"سبک (3 / 40 / 70)\">Light (3 / 40 / 70)</option>\r\n                <option value=\"medium\" data-en=\"Medium (5 / 65 / 220)\" data-fa=\"متوسط (5 / 65 / 220)\">Medium (5 / 65 / 220)</option>\r\n                <option value=\"heavy\" data-en=\"Heavy (10 / 80 / 1000)\" data-fa=\"سنگین (10 / 80 / 1000)\">Heavy (10 / 80 / 1000)</option>\r\n                <option value=\"custom\" data-en=\"Custom\" data-fa=\"دلخواه\">Custom</option>\r\n              </select>\r\n            </div>\r\n            <div class=\"field\">\r\n              <label for=\"mtu\"><span class=\"tr\"><span class=\"en\">MTU</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">MTU</span></span></label>\r\n              <input id=\"mtu\" class=\"control\" dir=\"ltr\" inputmode=\"numeric\" value=\"1380\">\r\n              <div class=\"hint\"><span class=\"tr\"><span class=\"en\">Default 1380; you can increase it up to 1420.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">پیشفرض ۱۳۸۰؛ تا ۱۴۲۰ قابل افزایش است.</span></span></div>\r\n            </div>\r\n            <div class=\"field\">\r\n              <label>&nbsp;</label>\r\n              <button id=\"randomize\" class=\"btn btn-sm\" type=\"button\" style=\"width:100%\"><span class=\"tr\"><span class=\"en\">Randomize</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">مقادیر تصادفی</span></span></button>\r\n            </div>\r\n          </div>\r\n\r\n          <div class=\"grid-3\">\r\n            <div class=\"field\"><label for=\"jc\">Jc</label><input id=\"jc\" class=\"control\" dir=\"ltr\" inputmode=\"numeric\" value=\"3\"></div>\r\n            <div class=\"field\"><label for=\"jmin\">Jmin</label><input id=\"jmin\" class=\"control\" dir=\"ltr\" inputmode=\"numeric\" value=\"40\"></div>\r\n            <div class=\"field\"><label for=\"jmax\">Jmax</label><input id=\"jmax\" class=\"control\" dir=\"ltr\" inputmode=\"numeric\" value=\"70\"></div>\r\n          </div>\r\n\r\n          <details class=\"advanced\">\r\n            <summary><span class=\"tr\"><span class=\"en\">Advanced (I / S / H / 3.x)</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">پارامترهای پیشرفته (I / S / H / 3.x)</span></span></summary>\r\n            <div class=\"advanced-body\">\r\n              <label class=\"switch\"><input id=\"enableI\" type=\"checkbox\"><span class=\"tr\"><span class=\"en\">Enable Amnezia 1.5 (I1–I5)</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">فعال سازی Amnezia 1.5 (I1–I5)</span></span></label>\r\n              <p class=\"hint\"><span class=\"tr\"><span class=\"en\">Each field is a CPS pattern, e.g. <span dir=\"ltr\">&lt;r 20&gt;</span>. Tags: <span dir=\"ltr\">&lt;b 0x...&gt; &lt;r N&gt; &lt;t&gt; &lt;c&gt; &lt;wt N&gt;</span>.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">هر فیلد الگوی CPS است، مثل <span dir=\"ltr\">&lt;r 20&gt;</span>. برچسبها: <span dir=\"ltr\">&lt;b 0x...&gt; &lt;r N&gt; &lt;t&gt; &lt;c&gt; &lt;wt N&gt;</span>.</span></span></p>\r\n              <div class=\"grid-3\" id=\"i-fields\"></div>\r\n              <label class=\"switch\"><input id=\"enableSH\" type=\"checkbox\"><span class=\"tr\"><span class=\"en\">Enable Amnezia 2.0 (S1–S4 / H1–H4)</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">فعال سازی Amnezia 2.0 (S1–S4 / H1–H4)</span></span></label>\r\n              <p class=\"hint\"><span class=\"tr\"><span class=\"en\">S and H values must match the server exactly.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">مقادیر S و H حتماً باید با سرور یکسان باشند.</span></span></p>\r\n              <p class=\"warning\" id=\"shNote\"></p>\r\n              <div class=\"grid-3\" id=\"sh-fields\"></div>\r\n              <label class=\"switch\"><input id=\"enableV3\" type=\"checkbox\"><span class=\"tr\"><span class=\"en\">Enable Amnezia 3.0 / 3.1</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">فعال سازی Amnezia 3.0 / 3.1</span></span></label>\r\n              <p class=\"warning\" id=\"v3Note\"></p>\r\n              <div id=\"v3-fields\">\r\n                <div class=\"field\"><label for=\"adv-HeaderProtectionKey\">HeaderProtectionKey</label><input id=\"adv-HeaderProtectionKey\" class=\"control\" dir=\"ltr\" spellcheck=\"false\" placeholder=\"base64 32-byte key\"></div>\r\n                <div class=\"grid-3\">\r\n                  <div class=\"field\"><label for=\"adv-ContentPaddingAddition\">ContentPaddingAddition</label><input id=\"adv-ContentPaddingAddition\" class=\"control\" dir=\"ltr\" placeholder=\"17-49\"></div>\r\n                  <div class=\"field\"><label for=\"adv-RekeyAfterTime\">RekeyAfterTime</label><input id=\"adv-RekeyAfterTime\" class=\"control\" dir=\"ltr\" placeholder=\"111-139\"></div>\r\n                  <div class=\"field\"><label for=\"adv-RekeyTimeout\">RekeyTimeout</label><input id=\"adv-RekeyTimeout\" class=\"control\" dir=\"ltr\" placeholder=\"5-15\"></div>\r\n                  <div class=\"field\"><label for=\"adv-RejectAfterTime\">RejectAfterTime</label><input id=\"adv-RejectAfterTime\" class=\"control\" dir=\"ltr\" placeholder=\"300-400\"></div>\r\n                  <div class=\"field\"><label for=\"adv-KeepaliveTimeout\">KeepaliveTimeout</label><input id=\"adv-KeepaliveTimeout\" class=\"control\" dir=\"ltr\" placeholder=\"20-30\"></div>\r\n                  <div class=\"field\"><label for=\"adv-MaxHandshakeAttempts\">MaxHandshakeAttempts</label><input id=\"adv-MaxHandshakeAttempts\" class=\"control\" dir=\"ltr\" placeholder=\"3-6\"></div>\r\n                </div>\r\n                <label class=\"switch\"><input id=\"adv-RandomTrailers\" type=\"checkbox\">RandomTrailers</label>\r\n                <label class=\"switch\"><input id=\"adv-DisableCookies\" type=\"checkbox\">DisableCookies</label>\r\n              </div>\r\n            </div>\r\n          </details>\r\n        </div>\r\n      </div>\r\n    </section>\r\n\r\n    <aside class=\"panel output-panel\">\r\n      <div class=\"panel-head\">\r\n        <h2><span class=\"tr\"><span class=\"en\">Output</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">خروجی</span></span></h2>\r\n        <div class=\"seg\" style=\"margin:0\" role=\"tablist\" aria-label=\"Output format\">\r\n          <button id=\"tab-amnezia\" role=\"tab\" tabindex=\"0\" aria-selected=\"true\" type=\"button\"><span class=\"tr\"><span class=\"en\">AmneziaWG</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">AmneziaWG</span></span></button>\r\n          <button id=\"tab-wg\" role=\"tab\" tabindex=\"-1\" aria-selected=\"false\" type=\"button\"><span class=\"tr\"><span class=\"en\">WireGuard</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">WireGuard</span></span></button>\r\n        </div>\r\n      </div>\r\n      <div class=\"output-meta\">\r\n        <span><span class=\"tr\"><span class=\"en\">File:</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">فایل:</span></span> <b id=\"fileName\">amnezia.conf</b></span>\r\n        <span id=\"modeLabel\">AmneziaWG</span>\r\n      </div>\r\n      <div id=\"status\" class=\"status\" role=\"status\" aria-live=\"polite\">Ready.</div>\r\n      <pre class=\"config\" id=\"output\" dir=\"ltr\" tabindex=\"0\"></pre>\r\n      <div class=\"output-actions\">\r\n        <button id=\"copy\" class=\"btn btn-primary\" type=\"button\"><span class=\"tr\"><span class=\"en\">Copy config</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">کپی کانفیگ</span></span></button>\r\n        <button id=\"download\" class=\"btn\" type=\"button\"><span class=\"tr\"><span class=\"en\">Download .conf / .zip</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">دانلود .conf / .zip</span></span></button>\r\n        <button id=\"reset\" class=\"btn btn-quiet\" type=\"button\"><span class=\"tr\"><span class=\"en\">Reset</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">پاک کردن</span></span></button>\r\n      </div>\r\n    </aside>\r\n  </main>\r\n\r\n  <p class=\"footer\"><span class=\"tr\"><span class=\"en\">All processing happens in your browser. Only form settings (no private keys or config text) are stored in localStorage.</span><span class=\"fa\" lang=\"fa\" dir=\"rtl\">همهٔ پردازشها در مرورگر انجام میشود · فقط تنظیمات فرم (بدون کلید خصوصی و متن کانفیگ) در localStorage ذخیره میشود.</span></span> · <a href=\"https://github.com/soroush-maximilian\" target=\"_blank\" rel=\"noopener noreferrer\">soroush-maximilian</a> · <a href=\"/help\">/help</a></p>\r\n</div>\r\n<div id=\"toast\" class=\"toast\" role=\"status\" aria-live=\"polite\"></div>\r\n\r\n<script>\r\n(function(){\r\n  'use strict';\r\n  var $ = function(id){ return document.getElementById(id); };\r\n  var lang = 'en';\r\n  var DICT = {' Endpoint ذخیره شده است (با صفحهٔ WireGuard مشترک).': ' endpoint(s) saved (shared with the WireGuard page).', 'هیچ Endpoint ذخیرهای وجود ندارد.': 'No saved endpoints.', ' باید عدد صحیح باشد.': ' must be an integer.', ' باید بین ': ' must be between ', ' و ': ' and ', ' باشد.': '.', 'Jmax باید بزرگتر از Jmin باشد.': 'Jmax must be greater than Jmin.', 'الگوی CPS نامعتبر است. برچسبهای مجاز: <b 0x...>، <r N>، <t>، <c>، <wt N>.': 'Invalid CPS pattern. Allowed tags: <b 0x...>, <r N>, <t>, <c>, <wt N>.', 'S1+56 نباید برابر S2 باشد (دو handshake هماندازه میشوند).': 'S1+56 must not equal S2 (both handshakes would have the same size).', 'مقدار ': 'Value ', ' باید عدد یا بازهای معتبر (1-65535) باشد.': ' must be a number or a valid range (1-65535).', 'بازههای H نباید همپوشانی داشته باشند (': 'H ranges must not overlap (', 'HeaderProtectionKey باید کلید base64 طول ۳۲ بایت باشد.': 'HeaderProtectionKey must be a 32-byte base64 key.', 'HeaderProtectionKey باید دقیقاً ۳۲ بایت باشد.': 'HeaderProtectionKey must be exactly 32 bytes.', 'HeaderProtectionKey معتبر نیست.': 'HeaderProtectionKey is invalid.', 'ContentPaddingAddition باید 0-64 یا بازهای در این محدوده باشد.': 'ContentPaddingAddition must be 0-64 or a range within it.', ' باید عدد یا بازه باشد.': ' must be a number or range.', 'هر RekeyAfterTime باید کوچکتر از هر RejectAfterTime باشد.': 'Every RekeyAfterTime must be smaller than every RejectAfterTime.', 'WireGuard (بدون پارامترهای اضافی)': 'WireGuard (no extra parameters)', 'خطا: ': 'Error: ', ' کانفیگ ساخته شد.': ' config(s) built.', ' (برای دانلود همه، ZIP را بگیرید.)': ' (Use Download to get them all as a ZIP.)', 'هیچ کانفیگ معتبری پیدا نشد.': 'No valid config found.', ' فیلد از کانفیگ استخراج شد.': ' fields extracted from the config.', 'پارامتر اضافهای در کانفیگ نبود.': 'No extra parameters found in the config.', 'کانفیگ شمارهٔ ': 'Config #', ' فاقد PrivateKey یا PublicKey است.': ' is missing PrivateKey or PublicKey.', 'در حال ساخت...': 'Building...', 'هیچ کانفیگی ساخته نشد.': 'No configs were generated.', 'کانفیگ پایه نامعتبر است.': 'Base config is invalid.', 'برای کانفیگ WARP، مقادیر S/H نادیده گرفته میشوند و همان مقادیر استاندارد WireGuard (0 / 1-4) استفاده میشود.': 'For WARP configs, S/H are ignored; standard WireGuard values (0 / 1-4) are used.', 'سرور WARP از 3.x پشتیبانی نمیکند؛ این پارامترها هم نادیده گرفته میشوند.': 'WARP servers do not support 3.x; these parameters are ignored too.', 'فقط در صورتی فعال کنید که سرور شما AmneziaWG باشد؛ در غیر این صورت اتصال برقرار نمیشود.': 'Enable only if your server is AmneziaWG; otherwise the connection will fail.', 'برای AmneziaWG 3.0/3.1 است؛ مقدارها باید با سرور مطابقت داشته باشند.': 'For AmneziaWG 3.0/3.1; values must match the server.', 'آماده است.': 'Ready.', 'مقادیر تصادفی اعمال شدند.': 'Random values applied.', 'خروجی خالی است.': 'Output is empty.', 'کپی نبود؛ متن را دستی انتخاب کنید.': 'Could not copy; select the text manually.', 'کانفیگ کپی شد.': 'Config copied.', 'فایل دانلود شد.': 'File downloaded.', 'فیلدها پاک شدند.': 'Fields cleared.', 'هیچ Endpoint معتبری پیدا نشد.': 'No valid endpoint found.', ' Endpoint ذخیره شد.': ' endpoints saved.', 'لیست Endpoint پاک شد.': 'Endpoint list cleared.'};\r\n  function T(s){ return lang==='fa' ? s : (DICT[s]!==undefined ? DICT[s] : s); }\r\n  var NL = '\\n';\r\n  var EP_KEY = 'warp_my_endpoints';\r\n  var STORE = 'amnezia-wg-builder-v1';\r\n  var DEF_I1 = '<b 0xc70000000108ce1bf31eec7d93360000449e227e4596ed7f75c4d35ce31880b4133107c822c6355b51f0d7c1bba96d5c210a48aca01885fed0871cfc37d59137d73b506dc013bb4a13c060ca5b04b7ae215af71e37d6e8ff1db235f9fe0c25cb8b492471054a7c8d0d6077d430d07f6e87a8699287f6e69f54263c7334a8e144a29851429bf2e350e519445172d36953e96085110ce1fb641e5efad42c0feb4711ece959b72cc4d6f3c1e83251adb572b921534f6ac4b10927167f41fe50040a75acef62f45bded67c0b45b9d655ce374589cad6f568b8475b2e8921ff98628f86ff2eb5bcce6f3ddb7dc89e37c5b5e78ddc8d93a58896e530b5f9f1448ab3b7a1d1f24a63bf981634f6183a21af310ffa52e9ddf5521561760288669de01a5f2f1a4f922e68d0592026bbe4329b654d4f5d6ace4f6a23b8560b720a5350691c0037b10acfac9726add44e7d3e880ee6f3b0d6429ff33655c297fee786bb5ac032e48d2062cd45e305e6d8d8b82bfbf0fdbc5ec09943d1ad02b0b5868ac4b24bb10255196be883562c35a713002014016b8cc5224768b3d330016cf8ed9300fe6bf39b4b19b3667cddc6e7c7ebe4437a58862606a2a66bd4184b09ab9d2cd3d3faed4d2ab71dd821422a9540c4c5fa2a9b2e6693d411a22854a8e541ed930796521f03a54254074bc4c5bca152a1723260e7d70a24d49720acc544b41359cfc252385bda7de7d05878ac0ea0343c77715e145160e6562161dfe2024846dfda3ce99068817a2418e66e4f37dea40a21251c8a034f83145071d93baadf050ca0f95dc9ce2338fb082d64fbc8faba905cec66e65c0e1f9b003c32c943381282d4ab09bef9b6813ff3ff5118623d2617867e25f0601df583c3ac51bc6303f79e68d8f8de4b8363ec9c7728b3ec5fcd5274edfca2a42f2727aa223c557afb33f5bea4f64aeb252c0150ed734d4d8eccb257824e8e090f65029a3a042a51e5cc8767408ae07d55da8507e4d009ae72c47ddb138df3cab6cc023df2532f88fb5a4c4bd917fafde0f3134be09231c389c70bc55cb95a779615e8e0a76a2b4d943aabfde0e394c985c0cb0376930f92c5b6998ef49ff4a13652b787503f55c4e3d8eebd6e1bc6db3a6d405d8405bd7a8db7cefc64d16e0d105a468f3d33d29e5744a24c4ac43ce0eb1bf6b559aed520b91108cda2de6e2c4f14bc4f4dc58712580e07d217c8cca1aaf7ac04bab3e7b1008b966f1ed4fba3fd93a0a9d3a27127e7aa587fbcc60d548300146bdc126982a58ff5342fc41a43f83a3d2722a26645bc961894e339b953e78ab395ff2fb854247ad06d446cc2944a1aefb90573115dc198f5c1efbc22bc6d7a74e41e666a643d5f85f57fde81b87ceff95353d22ae8bab11684180dd142642894d8dc34e402f802c2fd4a73508ca99124e428d67437c871dd96e506ffc39c0fc401f666b437adca41fd563cbcfd0fa22fbbf8112979c4e677fb533d981745cceed0fe96da6cc0593c430bbb71bcbf924f70b4547b0bb4d41c94a09a9ef1147935a5c75bb2f721fbd24ea6a9f5c9331187490ffa6d4e34e6bb30c2c54a0344724f01088fb2751a486f425362741664efb287bce66c4a544c96fa8b124d3c6b9eaca170c0b530799a6e878a57f402eb0016cf2689d55c76b2a91285e2273763f3afc5bc9398273f5338a06d>';\r\n  var IPV4_RECOMMENDED = [\"8.6.112.25:1701\", \"8.6.112.25:891\", \"8.6.112.172:1701\", \"8.6.112.172:891\"];\r\n  var IPV6_RECOMMENDED = [\"[2606:4700:d0::16f7:d0dd:8281:53b]:968\", \"[2606:4700:d0::8b46:3a14:4fbf:5029]:968\", \"[2606:4700:d1::c4d9:8f0a:e48b:e30b]:864\", \"[2606:4700:d0::993f:bdac:1b5:c8db]:864\", \"[2606:4700:d0::e87b:ff64:583a:9fa9]:864\", \"[2606:4700:d1::9ea9:b1b8:2dbe:9f20]:864\", \"[2606:4700:d0::18cf:fd24:173b:cfa8]:968\", \"[2606:4700:d0::1ada:7cde:7e9c:3d1]:968\", \"[2606:4700:d0::993f:bdac:1b5:c8db]:968\", \"[2606:4700:d0::fb69:3fcb:e206:536c]:864\", \"[2606:4700:d1::19f6:a965:61f3:d5db]:968\", \"[2606:4700:d1::2800:5dd3:57d7:164d]:864\", \"[2606:4700:d1::356:5fe1:68ff:a119]:968\", \"[2606:4700:d1::4553:1aa8:92f6:474d]:968\", \"[2606:4700:d1::4649:aa7a:ea12:cd24]:864\", \"[2606:4700:d1::4649:aa7a:ea12:cd24]:968\", \"[2606:4700:d1::5834:b99b:7572:3479]:864\", \"[2606:4700:d1::a385:14f:35e2:ba7f]:968\", \"[2606:4700:d1::bea9:c03:9233:41af]:968\", \"[2606:4700:d1::f781:bbbe:5c06:d311]:864\", \"[2606:4700:d1::f781:bbbe:5c06:d311]:968\", \"[2606:4700:d0::11a8:8330:b3e3:1ab3]:864\", \"[2606:4700:d0::42d9:f53a:714c:6c11]:968\", \"[2606:4700:d0::5a1a:c2cb:d29d:3e6b]:968\", \"[2606:4700:d0::8ad9:3336:7c62:3a7f]:968\"];\r\n  var iKeys = ['I1','I2','I3','I4','I5'];\r\n  var shKeys = ['S1','S2','S3','S4','H1','H2','H3','H4'];\r\n  var v3TextKeys = ['HeaderProtectionKey','ContentPaddingAddition','RekeyAfterTime','RekeyTimeout','RejectAfterTime','KeepaliveTimeout','MaxHandshakeAttempts'];\r\n  var v3BoolKeys = ['RandomTrailers','DisableCookies'];\r\n  var extraKeys = ['jc','jmin','jmax'].concat(iKeys,shKeys,v3TextKeys,v3BoolKeys)\r\n    .map(function(k){ return k.toLowerCase(); });\r\n  var presets = {\r\n    light:{jc:3,jmin:40,jmax:70},\r\n    medium:{jc:5,jmin:65,jmax:220},\r\n    heavy:{jc:10,jmin:80,jmax:1000}\r\n  };\r\n  var source = 'user';\r\n  var mode = 'amnezia';\r\n  var bases = [];\r\n  var files = [];\r\n  var lastImportedText = '';\r\n  var toastTimer;\r\n\r\n  function buildAdvanced(host, keys){\r\n    keys.forEach(function(k){\r\n      var wrap = document.createElement('div'); wrap.className = 'field';\r\n      var label = document.createElement('label'); label.textContent = k; label.htmlFor = 'adv-'+k;\r\n      var input = document.createElement('input');\r\n      input.id = 'adv-'+k; input.className = 'control'; input.dir = 'ltr';\r\n      input.spellcheck = false; input.autocomplete = 'off';\r\n      if(iKeys.indexOf(k)>=0){ input.inputMode = 'text'; }\r\n      else { input.inputMode = 'numeric'; }\r\n      wrap.appendChild(label); wrap.appendChild(input); $(host).appendChild(wrap);\r\n    });\r\n  }\r\n  buildAdvanced('i-fields', iKeys);\r\n  buildAdvanced('sh-fields', shKeys);\r\n\r\n  var allIds = ['userConf','ep','warpName','mtu','jc','jmin','jmax']\r\n    .concat(iKeys.map(function(k){ return 'adv-'+k; }))\r\n    .concat(shKeys.map(function(k){ return 'adv-'+k; }))\r\n    .concat(v3TextKeys.map(function(k){ return 'adv-'+k; }));\r\n  var sensitiveIds = ['userConf'];\r\n  var defaults = { userConf:'', ep:'', warpName:'sevo-awg', mtu:'1380', jc:'3', jmin:'40', jmax:'70' };\r\n  iKeys.forEach(function(k){ defaults['adv-'+k] = (k==='I1' ? DEF_I1 : ''); });\r\n  shKeys.forEach(function(k){ defaults['adv-'+k] = (k.charAt(0)==='S' ? '0' : String(shKeys.indexOf(k)-3)); });\r\n  v3TextKeys.forEach(function(k){ defaults['adv-'+k] = ''; });\r\n  allIds.forEach(function(id){ if(defaults[id]==null) defaults[id]=''; });\r\n\r\n  var val = function(id){ var e=$(id); return e ? String(e.value).trim() : ''; };\r\n\r\n  function escapeHtml(s){\r\n    return String(s).replace(/[&<>\"']/g, function(c){\r\n      return {'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[c];\r\n    });\r\n  }\r\n  function highlight(text){\r\n    return String(text).split('\\n').map(function(line){\r\n      if(line.charAt(0)==='#') return '<span class=\"c-comment\">'+escapeHtml(line)+'</span>';\r\n      var m = line.match(/^([A-Za-z0-9]+)\\s*=\\s*(.*)$/);\r\n      if(m) return '<span class=\"c-key\">'+m[1]+'</span><span> = </span><span class=\"c-val\">'+escapeHtml(m[2])+'</span>';\r\n      return escapeHtml(line);\r\n    }).join('\\n');\r\n  }\r\n  function toast(msg){\r\n    var t=$('toast'); t.textContent=msg; t.classList.add('show');\r\n    clearTimeout(toastTimer); toastTimer=setTimeout(function(){ t.classList.remove('show'); },2400);\r\n  }\r\n  function setStatus(msg, bad){\r\n    var s=$('status'); s.className = bad ? 'status bad' : 'status'; s.textContent = msg;\r\n  }\r\n\r\n  /* ---------- shared endpoint list (same key as the main page) ---------- */\r\n  function loadEndpoints(){\r\n    try{ var a=JSON.parse(localStorage.getItem(EP_KEY)||'[]'); return Array.isArray(a)?a:[]; }catch(e){ return []; }\r\n  }\r\n  function storeEndpoints(a){ try{ localStorage.setItem(EP_KEY,JSON.stringify(a)); }catch(e){} }\r\n  var V4 = /(\\b(?:\\d{1,3}\\.){3}\\d{1,3}):(\\d{1,5})\\b/g;\r\n  var V6 = /\\[([0-9a-fA-F:]+)\\]:(\\d{1,5})\\b/g;\r\n  function okV4(ip){ return ip.split('.').every(function(o){ return +o<=255; }); }\r\n  function parseEps(t){\r\n    var r=[],m; V4.lastIndex=0; V6.lastIndex=0;\r\n    while((m=V4.exec(t))){ if(okV4(m[1]) && +m[2]>0 && +m[2]<65536) r.push(m[1]+':'+m[2]); }\r\n    while((m=V6.exec(t))){ if(+m[2]>0 && +m[2]<65536) r.push('['+m[1]+']:'+m[2]); }\r\n    return r;\r\n  }\r\n  function refreshEps(){\r\n    var a=loadEndpoints();\r\n    $('eps').value = a.join(NL);\r\n    $('epsStatus').textContent = a.length ? (a.length+T(' Endpoint ذخیره شده است (با صفحهٔ WireGuard مشترک).')) : T('هیچ Endpoint ذخیرهای وجود ندارد.');\r\n  }\r\n\r\n  /* ---------- config parsing / building ---------- */\r\n  function splitConfigs(text){\r\n    var lines = String(text||'').replace(/\\r/g,'').split(NL), out=[], cur=[], name='';\r\n    lines.forEach(function(line){\r\n      var m = line.match(/^\\s*#\\s*=+\\s*(.*?)\\s*=+\\s*$/);\r\n      if(m){\r\n        if(cur.some(function(l){ return /\\S/.test(l); })) out.push({name:name, text:cur.join(NL)});\r\n        cur=[]; name=m[1].replace(/\\.conf$/i,'').trim(); return;\r\n      }\r\n      if(/^\\s*\\[Interface\\]\\s*$/i.test(line) && cur.some(function(l){ return /^\\s*\\[Interface\\]/i.test(l); })){\r\n        out.push({name:name, text:cur.join(NL)}); cur=[]; name='';\r\n      }\r\n      cur.push(line);\r\n    });\r\n    if(cur.some(function(l){ return /\\S/.test(l); })) out.push({name:name, text:cur.join(NL)});\r\n    return out.filter(function(x){ return /\\[Interface\\]/i.test(x.text) && /\\[Peer\\]/i.test(x.text); });\r\n  }\r\n\r\n  function parseConf(text){\r\n    var c={iface:{},peer:{},note:[],name:'',extra:{}}, sec='';\r\n    String(text||'').replace(/\\r/g,'').split(NL).forEach(function(line){\r\n      var t=line.trim();\r\n      if(!t) return;\r\n      if(t.charAt(0)==='#' || t.charAt(0)===';'){\r\n        if(t.charAt(0)==='#' && !c.name && t.indexOf('=')<0 && !/^#\\s*=+/.test(t)) c.name=t.slice(1).trim();\r\n        else if(/reserved/i.test(t)) c.note.push(t);\r\n        return;\r\n      }\r\n      if(t.charAt(0)==='['){ sec=t.slice(1,-1).trim().toLowerCase(); return; }\r\n      var i=t.indexOf('='); if(i<0) return;\r\n      var k=t.slice(0,i).trim().toLowerCase(), v=t.slice(i+1).trim();\r\n      // AmneziaWG keys are accepted in any section (WireGuard exporters move them around).\r\n      if(extraKeys.indexOf(k)>=0) c.extra[k]=v;\r\n      else if(sec==='interface') c.iface[k]=v;\r\n      else if(sec==='peer') c.peer[k]=v;\r\n    });\r\n    return c;\r\n  }\r\n\r\n  function intIn(name, v, lo, hi){\r\n    if(!/^\\d+$/.test(String(v))) return name+T(' باید عدد صحیح باشد.');\r\n    var n=Number(v);\r\n    return (n<lo || n>hi) ? name+T(' باید بین ')+lo+T(' و ')+hi+T(' باشد.') : null;\r\n  }\r\n  function rangeOf(v){\r\n    if(/^\\d+$/.test(String(v))){ var n=Number(v); return [n,n]; }\r\n    var m=/^(\\d+)-(\\d+)$/.exec(String(v));\r\n    return (m && Number(m[1])<=Number(m[2])) ? [Number(m[1]),Number(m[2])] : null;\r\n  }\r\n  function validCps(v){\r\n    if(!v) return true;\r\n    var re=/<b\\s+0x[0-9a-fA-F]+>|<r\\s+\\d{1,4}>|<t>|<c>|<wt\\s+\\d{1,4}>/g, m, count=0;\r\n    while((m=re.exec(v))){\r\n      count++;\r\n      if(/^<r\\s/.test(m[0]) && Number(m[0].replace(/\\D/g,''))>1000) return false;\r\n      if(/^<wt\\s/.test(m[0]) && Number(m[0].replace(/\\D/g,''))>5000) return false;\r\n    }\r\n    return count>0 && v.replace(re,'').trim()==='';\r\n  }\r\n  function validateParams(p){\r\n    var e=null;\r\n    e=intIn('Jc',p.jc,1,128); if(e) return e;\r\n    e=intIn('Jmin',p.jmin,1,1279); if(e) return e;\r\n    e=intIn('Jmax',p.jmax,1,1280); if(e) return e;\r\n    if(Number(p.jmax)<=Number(p.jmin)) return T('Jmax باید بزرگتر از Jmin باشد.');\r\n    e=intIn('MTU',val('mtu'),576,1420); if(e) return e;\r\n    if(p._i.some(function(v){ return !validCps(v); }))\r\n      return T('الگوی CPS نامعتبر است. برچسبهای مجاز: <b 0x...>، <r N>، <t>، <c>، <wt N>.');\r\n    var sLimits={S1:[0,1552],S2:[0,1608],S3:[0,1636],S4:[0,32]};\r\n    Object.keys(p._sh).forEach(function(k){\r\n      var lim=sLimits[k];\r\n      if(lim){ var err=intIn(k,p._sh[k],lim[0],lim[1]); if(err && !e) e=err; }\r\n    });\r\n    if(e) return e;\r\n    if(p._sh.S1!==undefined && p._sh.S2!==undefined && Number(p._sh.S1)+56===Number(p._sh.S2))\r\n      return T('S1+56 نباید برابر S2 باشد (دو handshake هماندازه میشوند).');\r\n    var hs=[];\r\n    Object.keys(p._sh).forEach(function(k){\r\n      if(k.charAt(0)!=='H') return;\r\n      var r=rangeOf(p._sh[k]);\r\n      if(!r || r[0]<1 || r[1]>65535){ if(!e) e=T('مقدار ')+k+T(' باید عدد یا بازهای معتبر (1-65535) باشد.'); return; }\r\n      hs.push({k:k,a:r[0],b:r[1]});\r\n    });\r\n    if(e) return e;\r\n    for(var i=0;i<hs.length;i++) for(var j=i+1;j<hs.length;j++)\r\n      if(hs[i].a<=hs[j].b && hs[j].a<=hs[i].b)\r\n        return T('بازههای H نباید همپوشانی داشته باشند (')+hs[i].k+T(' و ')+hs[j].k+').';\r\n    if(p._v3.HeaderProtectionKey){\r\n      var key=p._v3.HeaderProtectionKey;\r\n      if(!/^[A-Za-z0-9+/]{43}=$/.test(key)) return T('HeaderProtectionKey باید کلید base64 طول ۳۲ بایت باشد.');\r\n      try{ if(atob(key).length!==32) return T('HeaderProtectionKey باید دقیقاً ۳۲ بایت باشد.'); }\r\n      catch(err){ return T('HeaderProtectionKey معتبر نیست.'); }\r\n    }\r\n    if(p._v3.ContentPaddingAddition){\r\n      var cp=rangeOf(p._v3.ContentPaddingAddition);\r\n      if(!cp || cp[0]<0 || cp[1]>64) return T('ContentPaddingAddition باید 0-64 یا بازهای در این محدوده باشد.');\r\n    }\r\n    var ranges={};\r\n    ['RekeyAfterTime','RekeyTimeout','RejectAfterTime','KeepaliveTimeout','MaxHandshakeAttempts'].forEach(function(k){\r\n      if(!p._v3[k]) return;\r\n      var r=rangeOf(p._v3[k]);\r\n      if(!r){ if(!e) e=k+T(' باید عدد یا بازه باشد.'); }\r\n      else ranges[k]=r;\r\n    });\r\n    if(e) return e;\r\n    if(ranges.RekeyAfterTime && ranges.RejectAfterTime && ranges.RekeyAfterTime[1]>=ranges.RejectAfterTime[0])\r\n      return T('هر RekeyAfterTime باید کوچکتر از هر RejectAfterTime باشد.');\r\n    return null;\r\n  }\r\n\r\n  function params(){\r\n    var p={}, presetVals=presets[$('preset').value];\r\n    if(presetVals){ p.jc=presetVals.jc; p.jmin=presetVals.jmin; p.jmax=presetVals.jmax; }\r\n    else { p.jc=$('jc').value; p.jmin=$('jmin').value; p.jmax=$('jmax').value; }\r\n    p.s1=0; p.s2=0; p.h1=1; p.h2=2; p.h3=3; p.h4=4;\r\n    p._i=[];\r\n    if($('enableI').checked) iKeys.forEach(function(k){\r\n      var v=val('adv-'+k); if(v){ p[k]=v; p._i.push(v); }\r\n    });\r\n    // S/H and 3.x change the wire format and must match the server. Cloudflare WARP\r\n    // is plain WireGuard, so they are ignored in WARP mode.\r\n    p._sh={};\r\n    if(source!=='warp' && $('enableSH').checked) shKeys.forEach(function(k){\r\n      var v=val('adv-'+k); if(v!==''){ p[k]=v; p._sh[k]=v; }\r\n    });\r\n    p._v3={};\r\n    if(source!=='warp' && $('enableV3').checked){\r\n      v3TextKeys.forEach(function(k){ var v=val('adv-'+k); if(v){ p[k]=v; p._v3[k]=v; } });\r\n      v3BoolKeys.forEach(function(k){ if($('adv-'+k).checked){ p[k]='1'; p._v3[k]='1'; } });\r\n    }\r\n    return p;\r\n  }\r\n\r\n  function buildConf(c, p, opts){\r\n    opts=opts||{};\r\n    var name=opts.name || c.name || 'amnezia';\r\n    var L=['# '+name+(mode==='amnezia' ? ' (AmneziaWG)' : '')];\r\n    c.note.forEach(function(n){ if(/reserved/i.test(n)) L.push(n); });\r\n    L.push('[Interface]');\r\n    L.push('PrivateKey = '+(c.iface.privatekey||''));\r\n    if(c.iface.address) L.push('Address = '+c.iface.address);\r\n    if(c.iface.dns) L.push('DNS = '+c.iface.dns);\r\n    var mtu=parseInt(val('mtu'),10)||1380;\r\n    L.push('MTU = '+mtu);\r\n    if(mode==='amnezia'){\r\n      ['jc','jmin','jmax'].forEach(function(k){ L.push(k.charAt(0).toUpperCase()+k.slice(1)+' = '+p[k]); });\r\n      iKeys.forEach(function(k){ if(p[k]) L.push(k+' = '+p[k]); });\r\n      shKeys.forEach(function(k){ if(p[k]!==undefined && p[k]!=='') L.push(k+' = '+p[k]); });\r\n      if(source!=='warp'){\r\n        v3TextKeys.forEach(function(k){ if(p[k]) L.push(k+' = '+p[k]); });\r\n        v3BoolKeys.forEach(function(k){ if(p[k]) L.push(k+' = 1'); });\r\n      }\r\n    }\r\n    L.push('', '[Peer]');\r\n    L.push('PublicKey = '+(c.peer.publickey||''));\r\n    if(c.peer.presharedkey) L.push('PresharedKey = '+c.peer.presharedkey);\r\n    if(c.peer.allowedips) L.push('AllowedIPs = '+c.peer.allowedips);\r\n    if(c.peer.endpoint) L.push('Endpoint = '+c.peer.endpoint);\r\n    return L.join(NL);\r\n  }\r\n\r\n  function render(){\r\n    var text=files.map(function(f){\r\n      return (files.length>1 ? '# ===== '+f.name+' ====='+NL : '') + f.data;\r\n    }).join(NL+NL);\r\n    $('output').innerHTML = highlight(text.replace(/\\n$/,''));\r\n    var baseName = source==='warp' ? (val('warpName')||'sevo-awg') : 'amnezia';\r\n    $('fileName').textContent = files.length>1 ? baseName+'.zip' : (files.length ? files[0].name : baseName+'.conf');\r\n    $('modeLabel').textContent = mode==='amnezia' ? 'AmneziaWG' : T('WireGuard (بدون پارامترهای اضافی)');\r\n    saveState();\r\n  }\r\n\r\n  function rebuild(){\r\n    if(!bases.length){ files=[]; render(); return; }\r\n    try{\r\n      var p=params(), err=(mode==='wg' ? null : validateParams(p));\r\n      if(err){ files=[]; setStatus(T('خطا: ')+err,true); render(); return; }\r\n      files=bases.map(function(b){ return { name:b.name+'.conf', data:buildConf(parseConf(b.text),p,{name:b.name}) }; });\r\n      setStatus(files.length+T(' کانفیگ ساخته شد.')+(files.length>1?T(' (برای دانلود همه، ZIP را بگیرید.)'):''));\r\n      render();\r\n    }catch(e){ files=[]; setStatus(T('خطا: ')+e.message,true); render(); }\r\n  }\r\n\r\n  // Pull every known AmneziaWG key out of the pasted config. All param fields are\r\n  // cleared first so values from a previous import can never linger.\r\n  function applyImported(silent){\r\n    var list=splitConfigs(val('userConf'));\r\n    if(!list.length){ if(!silent) toast(T('هیچ کانفیگ معتبری پیدا نشد.')); return 0; }\r\n    var ex=parseConf(list[0].text).extra || {}, n=0;\r\n    $('jc').value=presets.light.jc; $('jmin').value=presets.light.jmin; $('jmax').value=presets.light.jmax;\r\n    iKeys.concat(shKeys).concat(v3TextKeys).forEach(function(k){ $('adv-'+k).value=''; });\r\n    $('enableI').checked=false; $('enableSH').checked=false; $('enableV3').checked=false;\r\n    v3BoolKeys.forEach(function(k){ $('adv-'+k).checked=false; });\r\n    ['jc','jmin','jmax'].forEach(function(k){ if(ex[k]!==undefined){ $(k).value=ex[k]; n++; } });\r\n    iKeys.forEach(function(k){ var v=ex[k.toLowerCase()]; if(v!==undefined){ $('adv-'+k).value=v; n++; $('enableI').checked=true; } });\r\n    shKeys.forEach(function(k){ var v=ex[k.toLowerCase()]; if(v!==undefined){ $('adv-'+k).value=v; n++; $('enableSH').checked=true; } });\r\n    v3TextKeys.forEach(function(k){ var v=ex[k.toLowerCase()]; if(v!==undefined){ $('adv-'+k).value=v; n++; $('enableV3').checked=true; } });\r\n    v3BoolKeys.forEach(function(k){ var v=ex[k.toLowerCase()]; if(v!==undefined){ $('adv-'+k).checked=(v==='1'||v==='true'); n++; $('enableV3').checked=true; } });\r\n    if(n) $('preset').value='custom';\r\n    if(!silent){ if(bases.length) rebuild(); else saveState(); toast(n ? n+T(' فیلد از کانفیگ استخراج شد.') : T('پارامتر اضافهای در کانفیگ نبود.')); }\r\n    return n;\r\n  }\r\n\r\n  function buildUser(){\r\n    var list=splitConfigs(val('userConf'));\r\n    bases=list.map(function(x,i){\r\n      var c=parseConf(x.text);\r\n      if(!c.iface.privatekey || !c.peer.publickey) throw new Error(T('کانفیگ شمارهٔ ')+(i+1)+T(' فاقد PrivateKey یا PublicKey است.'));\r\n      return { name:x.name || c.name || ('amnezia-'+(i+1)), text:x.text };\r\n    });\r\n    if(val('userConf')!==lastImportedText){ applyImported(true); lastImportedText=val('userConf'); }\r\n    rebuild();\r\n  }\r\n\r\n  async function fetchText(url,opt){\r\n    var r=await fetch(url,opt), t=await r.text();\r\n    if(!r.ok) throw new Error(t);\r\n    return t;\r\n  }\r\n  async function buildWarp(){\r\n    var btn=$('buildWarp'); btn.disabled=true; setStatus(T('در حال ساخت...'));\r\n    try{\r\n      var name=(val('warpName')||'sevo-awg').replace(/[^A-Za-z0-9_-]/g,'').slice(0,32) || 'sevo-awg';\r\n      var src=$('epSource').value, q='?name='+encodeURIComponent(name), list=[];\r\n      if(src==='ipv4') list=IPV4_RECOMMENDED;\r\n      else if(src==='ipv6') list=IPV6_RECOMMENDED;\r\n      else if(src==='mine') list=loadEndpoints();\r\n      if(list.length){\r\n        var j=JSON.parse(await fetchText('/batch'+q,{\r\n          method:'POST', headers:{'Content-Type':'application/json'},\r\n          body:JSON.stringify({endpoints:list.slice(0,200),name:name}), cache:'no-store'\r\n        }));\r\n        if(!j.configs || !j.configs.length) throw new Error(T('هیچ کانفیگی ساخته نشد.'));\r\n        bases=j.configs.map(function(c){ return {name:c.name, text:c.conf}; });\r\n      }else{\r\n        var custom=val('ep');\r\n        if(custom) q+='&endpoint='+encodeURIComponent(custom);\r\n        var conf=await fetchText('/conf'+q,{cache:'no-store'});\r\n        var c=parseConf(conf);\r\n        if(!c.iface.privatekey || !c.peer.publickey) throw new Error(T('کانفیگ پایه نامعتبر است.'));\r\n        bases=[{name:name, text:conf}];\r\n      }\r\n      rebuild();\r\n    }catch(e){ bases=[]; files=[]; setStatus(T('خطا: ')+e.message,true); render(); }\r\n    btn.disabled=false;\r\n  }\r\n\r\n  /* ---------- state ---------- */\r\n  function saveState(){\r\n    var state={};\r\n    allIds.forEach(function(id){ if(sensitiveIds.indexOf(id)<0) state[id]=val(id); });\r\n    state.source=source; state.mode=mode; state.preset=$('preset').value;\r\n    state.enableI=$('enableI').checked; state.enableSH=$('enableSH').checked;\r\n    state.enableV3=$('enableV3').checked;\r\n    v3BoolKeys.forEach(function(k){ state['bool-'+k]=$('adv-'+k).checked; });\r\n    try{ localStorage.setItem(STORE,JSON.stringify(state)); }catch(e){}\r\n  }\r\n  function setMode(next){\r\n    mode = next==='wg' ? 'wg' : 'amnezia';\r\n    $('tab-amnezia').setAttribute('aria-selected', String(mode==='amnezia'));\r\n    $('tab-wg').setAttribute('aria-selected', String(mode==='wg'));\r\n    $('tab-amnezia').classList.toggle('on', mode==='amnezia');\r\n    $('tab-wg').classList.toggle('on', mode==='wg');\r\n    $('tab-amnezia').tabIndex = mode==='amnezia' ? 0 : -1;\r\n    $('tab-wg').tabIndex = mode==='wg' ? 0 : -1;\r\n    rebuild();\r\n  }\r\n  function updateShNote(){\r\n    if(source==='warp'){\r\n      $('shNote').textContent=T('برای کانفیگ WARP، مقادیر S/H نادیده گرفته میشوند و همان مقادیر استاندارد WireGuard (0 / 1-4) استفاده میشود.');\r\n      $('v3Note').textContent=T('سرور WARP از 3.x پشتیبانی نمیکند؛ این پارامترها هم نادیده گرفته میشوند.');\r\n      $('enableSH').disabled=true; $('enableV3').disabled=true;\r\n      $('enableSH').checked=false; $('enableV3').checked=false;\r\n    }else{\r\n      $('shNote').textContent=T('فقط در صورتی فعال کنید که سرور شما AmneziaWG باشد؛ در غیر این صورت اتصال برقرار نمیشود.');\r\n      $('v3Note').textContent=T('برای AmneziaWG 3.0/3.1 است؛ مقدارها باید با سرور مطابقت داشته باشند.');\r\n      $('enableSH').disabled=false; $('enableV3').disabled=false;\r\n    }\r\n  }\r\n  function setSource(next){\r\n    source = next==='warp' ? 'warp' : 'user';\r\n    $('src-user').setAttribute('aria-selected', String(source==='user'));\r\n    $('src-warp').setAttribute('aria-selected', String(source==='warp'));\r\n    $('src-user').classList.toggle('on', source==='user');\r\n    $('src-warp').classList.toggle('on', source==='warp');\r\n    $('userBox').classList.toggle('hidden', source!=='user');\r\n    $('warpBox').classList.toggle('hidden', source!=='warp');\r\n    $('src-user').tabIndex = source==='user' ? 0 : -1;\r\n    $('src-warp').tabIndex = source==='warp' ? 0 : -1;\r\n    updateShNote();\r\n    if(bases.length) rebuild(); else saveState();\r\n  }\r\n  function load(){\r\n    var saved={}; try{ saved=JSON.parse(localStorage.getItem(STORE)||'{}')||{}; }catch(e){}\r\n    allIds.forEach(function(id){\r\n      var el=$(id); if(!el) return;\r\n      var v = saved[id]!=null ? String(saved[id]) : (defaults[id]!=null ? String(defaults[id]) : '');\r\n      if(id==='mtu' && v==='1280') v='1380'; // migrate the old default\r\n      el.value=v;\r\n    });\r\n    $('preset').value = saved.preset || 'light';\r\n    $('enableI').checked=!!saved.enableI;\r\n    $('enableSH').checked=!!saved.enableSH;\r\n    $('enableV3').checked=!!saved.enableV3;\r\n    v3BoolKeys.forEach(function(k){ $('adv-'+k).checked=!!saved['bool-'+k]; });\r\n    setSource(saved.source);\r\n    setMode(saved.mode);\r\n    refreshEps();\r\n    if(!bases.length) setStatus(T('آماده است.'));\r\n  }\r\n\r\n  /* ---------- actions ---------- */\r\n  function randomize(){\r\n    function ri(a,b){ return Math.floor(Math.random()*(b-a+1))+a; }\r\n    var jc=ri(3,10), jmin=ri(40,80);\r\n    $('jc').value=jc; $('jmin').value=jmin; $('jmax').value=ri(jmin+20,Math.min(jmin+300,1280));\r\n    $('preset').value='custom';\r\n    ['<r 32>','<t><r 12>','<c><r 8>','<r 64>','<wt 5><r 20>'].forEach(function(p,i){ $('adv-'+iKeys[i]).value=p; });\r\n    $('enableI').checked=true;\r\n    shKeys.forEach(function(k){ $('adv-'+k).value = (k.charAt(0)==='S' ? '0' : String(shKeys.indexOf(k)-3)); });\r\n    v3TextKeys.forEach(function(k){ $('adv-'+k).value=''; });\r\n    v3BoolKeys.forEach(function(k){ $('adv-'+k).checked=false; });\r\n    rebuild();\r\n    toast(T('مقادیر تصادفی اعمال شدند.'));\r\n  }\r\n  function crc(b){\r\n    var t=crc.t,c,i,k,r=-1;\r\n    if(!t){ t=crc.t=[]; for(i=0;i<256;i++){ c=i; for(k=0;k<8;k++) c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1); t[i]=c>>>0; } }\r\n    for(i=0;i<b.length;i++) r=t[(r^b[i])&255]^(r>>>8);\r\n    return (r^-1)>>>0;\r\n  }\r\n  function zip(list){\r\n    var enc=new TextEncoder(),parts=[],cd=[],off=0,size=0;\r\n    list.forEach(function(f){\r\n      var n=enc.encode(f.name),d=enc.encode(f.data),c=crc(d);\r\n      var h=new DataView(new ArrayBuffer(30)),e=new DataView(new ArrayBuffer(46));\r\n      h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(6,0x800,true); h.setUint16(12,0x21,true);\r\n      h.setUint32(14,c,true); h.setUint32(18,d.length,true); h.setUint32(22,d.length,true); h.setUint16(26,n.length,true);\r\n      e.setUint32(0,0x02014b50,true); e.setUint16(4,20,true); e.setUint16(6,20,true); e.setUint16(8,0x800,true); e.setUint16(14,0x21,true);\r\n      e.setUint32(16,c,true); e.setUint32(20,d.length,true); e.setUint32(24,d.length,true); e.setUint16(28,n.length,true); e.setUint32(42,off,true);\r\n      parts.push(h.buffer,n,d); cd.push(e.buffer,n); off+=30+n.length+d.length;\r\n    });\r\n    cd.forEach(function(p){ size+=p.byteLength; });\r\n    var end=new DataView(new ArrayBuffer(22));\r\n    end.setUint32(0,0x06054b50,true); end.setUint16(8,list.length,true); end.setUint16(10,list.length,true);\r\n    end.setUint32(12,size,true); end.setUint32(16,off,true);\r\n    return new Blob(parts.concat(cd,[end.buffer]),{type:'application/zip'});\r\n  }\r\n  function saveBlob(blob,fn){\r\n    var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=fn;\r\n    document.body.appendChild(a); a.click(); a.remove();\r\n    setTimeout(function(){ URL.revokeObjectURL(a.href); },1000);\r\n  }\r\n  async function copyText(){\r\n    var text=$('output').textContent;\r\n    if(!text){ toast(T('خروجی خالی است.')); return; }\r\n    try{ await navigator.clipboard.writeText(text); }\r\n    catch(e){\r\n      var ta=document.createElement('textarea'); ta.value=text; ta.style.position='fixed'; ta.style.opacity='0';\r\n      document.body.appendChild(ta); ta.select();\r\n      var ok=false; try{ ok=document.execCommand('copy'); }catch(err){}\r\n      document.body.removeChild(ta);\r\n      if(!ok){ toast(T('کپی نبود؛ متن را دستی انتخاب کنید.')); return; }\r\n    }\r\n    toast(T('کانفیگ کپی شد.'));\r\n  }\r\n  function download(){\r\n    if(!files.length){ toast(T('خروجی خالی است.')); return; }\r\n    if(files.length>1) saveBlob(zip(files), $('fileName').textContent);\r\n    else saveBlob(new Blob([files[0].data],{type:'text/plain;charset=utf-8'}), files[0].name);\r\n    toast(T('فایل دانلود شد.'));\r\n  }\r\n  function reset(){\r\n    allIds.forEach(function(id){ var el=$(id); if(el) el.value = defaults[id]!=null ? String(defaults[id]) : ''; });\r\n    $('enableI').checked=false; $('enableSH').checked=false; $('enableV3').checked=false;\r\n    v3BoolKeys.forEach(function(k){ $('adv-'+k).checked=false; });\r\n    $('preset').value='light'; $('ep').value='';\r\n    lastImportedText='';\r\n    try{ localStorage.removeItem(STORE); }catch(e){}\r\n    setSource('user'); setMode('amnezia');\r\n    bases=[]; files=[]; render(); setStatus(T('فیلدها پاک شدند.'));\r\n    toast(T('فیلدها پاک شدند.'));\r\n  }\r\n\r\n  /* ---------- language ---------- */\r\n  function setLang(next){\r\n    lang = next==='fa' ? 'fa' : 'en';\r\n    document.body.classList.toggle('lang-fa', lang==='fa');\r\n    document.documentElement.lang = lang;\r\n    document.documentElement.dir = lang==='fa' ? 'rtl' : 'ltr';\r\n    $('lang-en').classList.toggle('on', lang==='en');\r\n    $('lang-fa').classList.toggle('on', lang==='fa');\r\n    $('lang-en').setAttribute('aria-pressed', String(lang==='en'));\r\n    $('lang-fa').setAttribute('aria-pressed', String(lang==='fa'));\r\n    Array.prototype.forEach.call(document.querySelectorAll('option[data-en]'), function(o){\r\n      o.textContent = lang==='fa' ? o.getAttribute('data-fa') : o.getAttribute('data-en');\r\n    });\r\n    try{ localStorage.setItem('awg-lang', lang); }catch(e){}\r\n    updateShNote();\r\n    if(bases.length) rebuild(); else setStatus(T('آماده است.'));\r\n  }\r\n\r\n  /* ---------- events ---------- */\r\n  allIds.concat(['enableI','enableSH','enableV3'],v3BoolKeys.map(function(k){ return 'adv-'+k; })).forEach(function(id){\r\n    var el=$(id); if(!el) return;\r\n    el.addEventListener('input',function(){\r\n      if(id==='jc'||id==='jmin'||id==='jmax') $('preset').value='custom';\r\n      if(bases.length) rebuild(); else saveState();\r\n    });\r\n    el.addEventListener('change',function(){ if(bases.length) rebuild(); else saveState(); });\r\n  });\r\n  $('preset').addEventListener('change',function(){\r\n    if(presets[this.value]){\r\n      $('jc').value=presets[this.value].jc; $('jmin').value=presets[this.value].jmin; $('jmax').value=presets[this.value].jmax;\r\n    }\r\n    if(bases.length) rebuild(); else saveState();\r\n  });\r\n  $('src-user').addEventListener('click',function(){ setSource('user'); });\r\n  $('src-warp').addEventListener('click',function(){ setSource('warp'); });\r\n  $('buildUser').addEventListener('click',function(){\r\n    try{ buildUser(); }catch(e){ bases=[]; files=[]; setStatus(T('خطا: ')+e.message,true); render(); }\r\n  });\r\n  $('parseUser').addEventListener('click',function(){\r\n    try{ applyImported(false); lastImportedText=val('userConf'); }catch(e){ setStatus(T('خطا: ')+e.message,true); }\r\n  });\r\n  $('buildWarp').addEventListener('click',buildWarp);\r\n  $('saveEps').addEventListener('click',function(){\r\n    var seen={},all=[];\r\n    parseEps($('eps').value).forEach(function(e){ if(!seen[e]){ seen[e]=1; all.push(e); } });\r\n    if(!all.length){ $('epsStatus').className='hint warning'; $('epsStatus').textContent=T('هیچ Endpoint معتبری پیدا نشد.'); return; }\r\n    storeEndpoints(all); refreshEps(); $('epsStatus').className='hint'; toast(all.length+T(' Endpoint ذخیره شد.'));\r\n  });\r\n  $('clearEps').addEventListener('click',function(){ storeEndpoints([]); refreshEps(); toast(T('لیست Endpoint پاک شد.')); });\r\n  $('randomize').addEventListener('click',randomize);\r\n  $('copy').addEventListener('click',copyText);\r\n  $('download').addEventListener('click',download);\r\n  $('reset').addEventListener('click',reset);\r\n  $('tab-amnezia').addEventListener('click',function(){ setMode('amnezia'); });\r\n  $('tab-wg').addEventListener('click',function(){ setMode('wg'); });\r\n\r\n  function wireTabs(ids, select){\r\n    ids.forEach(function(id,idx){\r\n      $(id).addEventListener('keydown',function(e){\r\n        var next=null;\r\n        if(e.key==='ArrowRight'||e.key==='ArrowDown') next=ids[(idx+1)%ids.length];\r\n        else if(e.key==='ArrowLeft'||e.key==='ArrowUp') next=ids[(idx-1+ids.length)%ids.length];\r\n        else if(e.key==='Home') next=ids[0];\r\n        else if(e.key==='End') next=ids[ids.length-1];\r\n        if(next){ e.preventDefault(); select(next); $(next).focus(); }\r\n      });\r\n    });\r\n  }\r\n  wireTabs(['src-user','src-warp'],function(id){ setSource(id==='src-warp'?'warp':'user'); });\r\n  wireTabs(['tab-amnezia','tab-wg'],function(id){ setMode(id==='tab-wg'?'wg':'amnezia'); });\r\n\r\n  $('lang-en').addEventListener('click',function(){ setLang('en'); });\r\n  $('lang-fa').addEventListener('click',function(){ setLang('fa'); });\r\n\r\n  load();\r\n  render();\r\n  var savedLang='en'; try{ savedLang=localStorage.getItem('awg-lang')||'en'; }catch(e){}\r\n  setLang(savedLang);\r\n})();\r\n</script>\r\n</body>\r\n</html>\r\n";


const WARP_REG_URL = 'https://api.cloudflareclient.com/v0a4005/reg';
const ENDPOINTS_URL =
  'https://raw.githubusercontent.com/ircfspace/endpoint/refs/heads/main/ip.json';

const FALLBACK_ENDPOINT = { ip: '8.39.204.72', port: 7156 };
const LOCAL_IPV4 = '172.16.0.2/32';
const MTU = 1380;
const DEFAULT_NAME = 'sevo-wg';
const MAX_BATCH = 200;
const NAME_RE = /^[A-Za-z0-9_-]{1,32}$/;
const UPSTREAM_TIMEOUT_MS = 5000;

const HELP_TEXT = `Cloudflare WARP WireGuard API Worker
-------------------------------------
by> soroush-maximilian

https://github.com/soroush-maximilian
-------------------------------------

Available endpoints:

/v2ray   →  Generate WireGuard URL format (wireguard://...)
/conf    →  WireGuard .conf file format
/full    →  Return full Cloudflare JSON response
/raw     →  Return compact config (PrivateKey, PublicKey, Reserved, IPv6)
/batch   →  POST {"endpoints":["ip:port",...]} : one config per endpoint (sevo-wg-1, sevo-wg-2, ...)
/amnezia →  AmneziaWG builder (own WG config or fresh WARP config)
/help    →  Show this help message

Optional: ?endpoint=IP:PORT (your own endpoint) and ?name=NAME (default: sevo-wg)

All keys are generated dynamically on each request.

=====================================
راهنمای فارسی
=====================================

این ورکر با هر بار فراخوانی، یک کانفیگ جدید WireGuard برای Cloudflare WARP می‌سازد.

مسیرهای موجود:

/v2ray   →  ساخت لینک WireGuard به‌صورت wireguard://... (برای وارد کردن مستقیم در کلاینت)
/conf    →  فایل کانفیگ استاندارد WireGuard (.conf)
/full    →  نمایش پاسخ کامل و خام کلودفلیر (JSON)
/raw     →  نمایش کانفیگ خلاصه (کلید خصوصی، کلید عمومی، Reserved و IPv6)
/batch   →  (POST) ساخت یک کانفیگ برای هر Endpoint با نام‌های sevo-wg-1 ، sevo-wg-2 ، ...
/help    →  نمایش همین راهنما

اختیاری: با ?endpoint=IP:PORT می‌توانید Endpoint دلخواه بدهید و با ?name=NAME نام کانفیگ را تعیین کنید (پیش‌فرض: sevo-wg).

نکته‌ها:
- کلیدها در هر درخواست به‌صورت تصادفی و جدید ساخته می‌شوند.
- آدرس و پورت سرور (Endpoint) به‌صورت تصادفی از یک لیست انتخاب می‌شود.
- اگر خطای 502 دیدید، چند لحظه بعد دوباره امتحان کنید.`;

/* ---------- helpers ---------- */

const toBase64 = (u8) => btoa(String.fromCharCode(...u8));
const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

const text = (body, status = 200) =>
  new Response(body, {
    status,
    headers: { ...BASE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
  });

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
  });

/** X25519 key pair via native WebCrypto (no external library). */
async function generateKeys() {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(
    { name: 'X25519' },
    true,
    ['deriveBits'],
  );
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
  // Raw export of private keys isn't defined for X25519; PKCS#8 = 16-byte header + 32-byte key.
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', privateKey));
  return { publicKey: toBase64(pub), privateKey: toBase64(pkcs8.slice(-32)) };
}

async function registerDevice(publicKey) {
  const resp = await fetch(WARP_REG_URL, {
    method: 'POST',
    headers: { 'User-Agent': 'okhttp/4.9.0', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      install_id: '',
      fcm_token: '',
      tos: new Date().toISOString(),
      type: 'Android',
      model: 'PC',
      locale: 'en_US',
      warp_enabled: true,
      key: publicKey,
    }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!resp.ok) throw new Error(`WARP registration failed: HTTP ${resp.status}`);
  return resp.json();
}

/** Random endpoint from the community list; falls back to a fixed one on any error. */
async function pickEndpoint() {
  try {
    const resp = await fetch(ENDPOINTS_URL, {
      cf: { cacheTtl: 300, cacheEverything: true },
      signal: AbortSignal.timeout(3000),
    });
    if (!resp.ok) return FALLBACK_ENDPOINT;
    const { ipv4 } = await resp.json();
    if (!Array.isArray(ipv4) || ipv4.length === 0) return FALLBACK_ENDPOINT;
    const [ip, portStr] = ipv4[Math.floor(Math.random() * ipv4.length)].split(':');
    const port = Number.parseInt(portStr, 10);
    return ip && port > 0 && port < 65536 ? { ip, port } : FALLBACK_ENDPOINT;
  } catch {
    return FALLBACK_ENDPOINT;
  }
}

/** Validates a user-supplied "ip:port" or "[ipv6]:port". Returns {ip, port} or null. */
function parseEndpoint(value) {
  const m = /^(?:(\d{1,3}(?:\.\d{1,3}){3})|\[([0-9a-fA-F:]+)\]):(\d{1,5})$/.exec(value ?? '');
  if (!m) return null;
  const port = Number(m[3]);
  if (port < 1 || port > 65535) return null;
  if (m[1]) {
    if (m[1].split('.').some((o) => Number(o) > 255)) return null;
    return { ip: m[1], port };
  }
  return { ip: `[${m[2]}]`, port };
}

function wireGuardConf({ privateKey, peerPublicKey, reserved, ipv6, endpoint, name }) {
  return `# ${name}
[Interface]
PrivateKey = ${privateKey}
Address = ${LOCAL_IPV4}, ${ipv6}
DNS = 1.1.1.1, 1.0.0.1
MTU = ${MTU}
# Reserved = ${reserved.join(',')}

[Peer]
PublicKey = ${peerPublicKey}
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = ${endpoint.ip}:${endpoint.port}
`;
}

function wireGuardURL({ privateKey, peerPublicKey, reserved, ipv6, endpoint, name }) {
  const e = encodeURIComponent;
  return (
    `wireguard://${e(privateKey)}@${endpoint.ip}:${endpoint.port}` +
    `?address=${e(LOCAL_IPV4)},${e(ipv6)}` +
    `&presharedkey=&reserved=${e(reserved.join(','))}` +
    `&publickey=${e(peerPublicKey)}&mtu=${MTU}#${e(name)}`
  );
}

/* ---------- routes ---------- */

const SINGLE_ROUTES = {
  '/v2ray': (ctx) => text(wireGuardURL(ctx)),
  '/conf': (ctx) => text(wireGuardConf(ctx)),
  '/full': (ctx) => json(ctx.data),
  '/raw': (ctx) =>
    json({
      IPv6: ctx.ipv6,
      ClientID: ctx.clientId,
      Reserved: ctx.reserved,
      PeerPublicKey: ctx.peerPublicKey,
      PrivateKey: ctx.privateKey,
    }),
};

/** Generates keys, registers one WARP device, returns everything except the endpoint. */
async function createAccount() {
  let keys;
  try {
    keys = await generateKeys();
  } catch (e) {
    throw new Error(`Key generation failed: ${e.message}`);
  }
  const data = await registerDevice(keys.publicKey);
  const clientId = data.config.client_id;
  return {
    data,
    privateKey: keys.privateKey,
    clientId,
    reserved: Array.from(fromBase64(clientId).slice(0, 3)),
    peerPublicKey: data.config.peers[0].public_key,
    ipv6: `${data.config.interface.addresses.v6}/128`,
  };
}

const UI_HEADERS = {
  ...BASE_HEADERS,
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'",
};

/**
 * POST /batch  { "endpoints": ["ip:port", ...], "name": "sevo-wg" }
 * One WARP account, one config per endpoint, named <name>-1, <name>-2, ...
 */
async function handleBatch(request, name) {
  let body;
  try {
    body = await request.json();
  } catch {
    return text('400 Bad Request: body must be JSON', 400);
  }
  const list = Array.isArray(body?.endpoints) ? body.endpoints : [];
  const endpoints = [];
  const seen = new Set();
  for (const raw of list) {
    const ep = parseEndpoint(String(raw).trim());
    if (!ep) return text(`400 Bad Request: invalid endpoint "${String(raw).slice(0, 60)}"`, 400);
    const key = `${ep.ip}:${ep.port}`;
    if (!seen.has(key)) {
      seen.add(key);
      endpoints.push(ep);
    }
  }
  if (endpoints.length === 0) return text('400 Bad Request: no endpoints provided', 400);
  if (endpoints.length > MAX_BATCH) {
    return text(`400 Bad Request: at most ${MAX_BATCH} endpoints per request`, 400);
  }

  const account = await createAccount();
  const configs = endpoints.map((endpoint, i) => {
    const ctx = { ...account, endpoint, name: `${name}-${i + 1}` };
    return {
      name: ctx.name,
      endpoint: `${endpoint.ip}:${endpoint.port}`,
      link: wireGuardURL(ctx),
      conf: wireGuardConf(ctx),
    };
  });
  const { data: _data, ...info } = account;
  return json({ account: info, configs });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/batch') {
      if (request.method !== 'POST') return text('405 Method Not Allowed (use POST)', 405);
    } else if (request.method !== 'GET' && request.method !== 'HEAD') {
      return text('405 Method Not Allowed', 405);
    }

    if (pathname === '/') return new Response(UI_HTML, { headers: UI_HEADERS });
    if (pathname === '/amnezia') return new Response(AMNEZIA_HTML, { headers: UI_HEADERS });
    if (pathname === '/help') return text(HELP_TEXT);

    const single = SINGLE_ROUTES[pathname];
    if (pathname !== '/batch' && !single) {
      return text('404 Not Found\n\nUse /help for usage info.', 404);
    }

    const name = url.searchParams.get('name') ?? DEFAULT_NAME;
    if (!NAME_RE.test(name)) {
      return text('400 Bad Request: name must be 1-32 chars of A-Z a-z 0-9 _ -', 400);
    }

    try {
      if (pathname === '/batch') return await handleBatch(request, name);

      // Optional user-supplied endpoint (e.g. from their own scanner).
      const epParam = url.searchParams.get('endpoint');
      const customEndpoint = epParam ? parseEndpoint(epParam) : null;
      if (epParam && !customEndpoint) {
        return text('400 Bad Request: endpoint must look like 1.2.3.4:2408 or [ipv6]:2408', 400);
      }

      // Independent upstream calls -> run concurrently.
      const [account, endpoint] = await Promise.all([
        createAccount(),
        customEndpoint ?? pickEndpoint(),
      ]);
      return single({ ...account, endpoint, name });
    } catch (err) {
      console.error(err instanceof Error ? (err.stack ?? err.message) : err);
      // Only the message is returned (no stack trace) so failures are diagnosable.
      return text(`502 Bad Gateway: ${err instanceof Error ? err.message : err}`, 502);
    }
  },
};
