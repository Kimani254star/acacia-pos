(function(){
"use strict";
var URL_="https://xglsampckermarjpczdf.supabase.co",KEY="sb_publishable_x-dPR7pzhvJgag9soW0I8w_yfKTmi6A";
var $=function(i){return document.getElementById(i)},S=null,D={},cart=[],tenders=[],lastSale=null,term="";
var METHODS=["Cash","M-Pesa","Credit Card","Debit Card","Bank Transfer","Airtel Money","Cheque"];
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function low(s){return String(s==null?"":s).trim().toLowerCase()}
function lsg(k,d){try{var v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}}
function lss(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function toast(m){var t=$("toast");t.textContent=m;t.style.display="block";clearTimeout(toast.t);toast.t=setTimeout(function(){t.style.display="none"},2600)}
function dp(){return Number(D.appDecimalPlaces)>=0&&D.appDecimalPlaces!==""&&D.appDecimalPlaces!=null?Number(D.appDecimalPlaces):2}
function cur(){return D.appBaseCurrency||"KES"}
function money(n){return(Number(n)||0).toLocaleString(undefined,{minimumFractionDigits:dp(),maximumFractionDigits:dp()})}
function r2(n){var f=Math.pow(10,dp());return Math.round((Number(n)||0)*f+1e-9)/f}
function today(){var d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
async function sha(t){var b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t));return Array.from(new Uint8Array(b)).map(function(x){return x.toString(16).padStart(2,"0")}).join("")}

/* ---------- Supabase (REST) ---------- */
function H(extra){return Object.assign({apikey:KEY,Authorization:"Bearer "+KEY,"Content-Type":"application/json"},extra||{})}
async function rest(path,opt){var r=await fetch(URL_+"/rest/v1/"+path,Object.assign({headers:H()},opt||{}));if(!r.ok&&r.status!==409){throw new Error(await r.text())}return r}
function parse(v){if(typeof v==="string"){try{return JSON.parse(v)}catch(e){return v}}return v}
async function getKey(k){var r=await rest("company_state?company_id=eq."+encodeURIComponent(S.companyId)+"&key=eq."+encodeURIComponent(k)+"&select=value,updated_at");var a=await r.json();return a[0]||null}
/* read-modify-write one key with optimistic locking; fn(currentValue)->newValue */
async function mutate(k,fn,def){
  for(var i=0;i<6;i++){
    var row=await getKey(k),cur_=row?parse(row.value):def,nv=fn(cur_==null?def:cur_),now=new Date().toISOString(),val=JSON.stringify(nv),ok;
    if(row){var r=await rest("company_state?company_id=eq."+encodeURIComponent(S.companyId)+"&key=eq."+encodeURIComponent(k)+"&updated_at=eq."+encodeURIComponent(row.updated_at),{method:"PATCH",headers:H({Prefer:"return=representation"}),body:JSON.stringify({value:val,updated_at:now})});ok=(await r.json()).length>0}
    else{var r2=await rest("company_state",{method:"POST",headers:H({Prefer:"return=representation"}),body:JSON.stringify({company_id:S.companyId,key:k,value:val,updated_at:now})});ok=r2.status<300}
    if(ok)return nv;
    await new Promise(function(z){setTimeout(z,200+Math.random()*600*(i+1))});
  }
  throw new Error("Could not save "+k+" (busy). Try again.");
}

/* ---------- login ---------- */
function companyMatch(d,rowCompany,n){n=low(n);if(!n)return false;if(low(d.companyName)===n||low(d.companyId)===n||low(rowCompany)===n)return true;return Array.isArray(d.previousCompanyNames)&&d.previousCompanyNames.some(function(x){return low(x)===n})}
async function login(){
  $("err").textContent="";var c=$("lc").value.trim(),e=low($("le").value),p=$("lp").value;
  if(!c||!e||!p){$("err").textContent="Enter company, email and password.";return}
  $("lb").disabled=true;
  try{
    var r=await rest("app_accounts?select=data,company_id&or="+encodeURIComponent("(login_id.eq."+e+",username.eq."+e+")")),rows=await r.json(),hit=null;
    for(var i=0;i<rows.length;i++){var d=Object.assign({},rows[i].data||{});d.companyId=d.companyId||rows[i].company_id;if(!companyMatch(d,rows[i].company_id,c))continue;
      var ok=false;if(d.passwordHash){ok=(await sha((d.passwordSalt||"")+":"+p))===d.passwordHash}else if(d.password!=null){ok=d.password===p}
      if(ok){hit=d;break}}
    if(!hit){$("err").textContent="Company, email or password is not correct.";return}
    try{if(window.AcxSession)await window.AcxSession.start(e,p,String(hit.companyId))}catch(_){}S={companyId:String(hit.companyId),companyName:hit.companyName||c,name:hit.name||hit.fullName||hit.username||e,email:e,role:hit.role||""};
    lss("pos_session",S);await start();
  }catch(x){$("err").textContent="Could not reach Acacia. Check your connection."}finally{$("lb").disabled=false}
}
/* ---------- Support Hub control: deletion, approval/suspension, payment and expiry, users ----------
 * OK is true only after the latest check passed. Sales are not taken or uploaded without it.
 * If the cloud cannot be reached the check passes, apart from the POS end date already on this device. */
var OK=false,locked=false,beatAt=0,checking=null;
async function access(){
  var cid=S.companyId,row=null,a=D.appAddons&&D.appAddons.pos;
  try{var r=await rest("rpc/acx_account_state",{method:"POST",body:JSON.stringify({p_company:low(cid),p_login:low(S.email)})});
    if((await r.json())==="deleted")return{deleted:true,why:"This account was removed by Acacia support."}}catch(e){}
  try{row=(await(await rest("acacia_company_status?select=*&company_id=eq."+encodeURIComponent(cid))).json())[0]||null}catch(e){}
  var st=row&&row.status;
  if(st==="pending")return{title:"Waiting for approval",why:"Your company is waiting for approval by Acacia support."};
  if(st&&st!=="active")return{title:"Company account "+st,why:"Your company account is \""+st+"\". Please contact Acacia support."};
  try{var k=await getKey("appAddons");a=k?(parse(k.value)||{}).pos:null}catch(e){}
  if(!(a&&a.active&&(!a.until||a.until>=today())))return{addon:true,why:a&&a.active?"Your POS access ended on "+a.until+".":""};
  /* the cheaper POS price depends on a paid Books plan, so it locks when that plan lapses */
  if(a.mode==="linked"&&row){var paid=row.paid_until&&new Date(row.paid_until),lapsed=paid&&!isNaN(paid)&&paid<new Date();
    if(lapsed||(row.downgraded_at&&low(row.plan)==="free"&&!row.paid_until))return{title:"Subscription expired",why:"Your Acacia Books subscription has expired. Renew it in Books to continue using POS."}}
  return null;
}
function beat(){if(Date.now()-beatAt<3e5)return;beatAt=Date.now();
  rest("rpc/acx_heartbeat",{method:"POST",body:JSON.stringify({p_company:S.companyId,p_app:"pos",p_user:S.email,p_role:String(S.role||"")})}).catch(function(){beatAt=0})}
function enforce(){
  if(!S)return Promise.resolve(false);
  if(checking)return checking;
  checking=access().then(function(x){
    checking=null;
    if(!x){OK=true;beat();if(locked){locked=false;$("mLock").classList.remove("on");fillStatic();render()}return true}
    OK=false;locked=true;
    if(x.deleted){S=null;localStorage.removeItem("pos_session");try{sessionStorage.setItem("pos_msg",x.why)}catch(e){}location.hash="signin";location.reload();return false}
    $("lkTitle").textContent=x.title||"Acacia POS is not active";
    $("lkAddon").style.display=x.addon?"":"none";
    $("lkWhy").textContent=(x.why?x.why+" ":"")+"Company ID checked: "+S.companyId;
    $("mLock").classList.add("on");
    $("lkHelp").onclick=function(){if(window.acxOpenSupportPanel)window.acxOpenSupportPanel()};
    $("lkOut").onclick=function(){localStorage.removeItem("pos_session");location.reload()};
    return false});
  return checking;
}
document.addEventListener("visibilitychange",function(){if(!document.hidden&&S)enforce()});
async function loadAll(){
  var keys="warehouses,customers,banks,orgInfo,priceList,appBaseCurrency,appDecimalPlaces,posSettings,posShifts,posRefunds,invoices,posPayments,appAddons,inventory,posItemImages,chartOfAccounts";
  var r1=await rest("company_state?company_id=eq."+encodeURIComponent(S.companyId)+"&select=key,value&key=in.("+keys+")"),a=await r1.json();
  var r2=await rest("company_state?company_id=eq."+encodeURIComponent(S.companyId)+"&select=key,value&key=like."+encodeURIComponent("inventory_*")),b=await r2.json();
  var n={inv:{},invKey:{}};a.concat(b).forEach(function(x){var v=parse(x.value);if(x.key.indexOf("inventory_")===0){n.inv[x.key.slice(10)]=Array.isArray(v)?v:[];n.invKey[x.key.slice(10)]=x.key}else n[x.key]=v});
  ["warehouses","customers","banks","priceList","invoices","posPayments","posShifts","posRefunds","chartOfAccounts"].forEach(function(k){if(!Array.isArray(n[k]))n[k]=[]});
  if(!n.orgInfo||typeof n.orgInfo!=="object")n.orgInfo={};if(!n.posItemImages||typeof n.posItemImages!=="object"||Array.isArray(n.posItemImages))n.posItemImages={};if(!n.posSettings||typeof n.posSettings!=="object")n.posSettings={};
  if(Array.isArray(n.inventory)&&n.inventory.length&&!Object.keys(n.inv).length){n.inv.Main=n.inventory;n.invKey.Main="inventory"}
  D=n;
}
async function start(){
  $("login").style.display="none";$("app").style.display="grid";
  try{await loadAll()}catch(e){toast("Could not load data: "+e.message);return}
  if(!(await enforce()))return;
  fillStatic();render();flushQueue();
}
function cfg(){var s=D.posSettings||{},l=lsg("pos_local",{});return{till:l.till||"T1",wh:l.wh||"",walk:s.walk||"Walk-in Customer",days:s.days!=null?s.days:30,neg:!!s.neg,foot:s.foot||"Thank you for shopping with us.",map:s.map||{}}}
function whList(){var w=Object.keys(D.inv);(D.warehouses||[]).forEach(function(x){var n=typeof x==="string"?x:(x&&x.name);if(n&&w.indexOf(n)<0)w.push(n)});return w}
function fillStatic(){
  $("hOrg").textContent=(D.orgInfo.name||S.companyName);var c=cfg(),w=whList();
  $("wh").innerHTML='<option value="">All warehouses</option>'+w.map(function(x){return'<option>'+esc(x)+'</option>'}).join("");
  $("wh").value=c.wh&&w.indexOf(c.wh)>-1?c.wh:"";fillCust();
}
function fillCust(){var c=cfg(),cs=(D.customers||[]).map(function(x){return x.name}).filter(Boolean),prev=$("cu").value;
  if(cs.indexOf(c.walk)<0)cs.unshift(c.walk);$("cu").innerHTML=cs.map(function(n){return'<option>'+esc(n)+'</option>'}).join("");$("cu").value=prev&&cs.indexOf(prev)>-1?prev:c.walk}

/* ---------- catalogue ---------- */
function vatInfo(v){v=low(v);if(/exempt/.test(v))return{rate:0,cat:"Exempt"};var m=v.match(/(\d+(\.\d+)?)/),r=m?parseFloat(m[1]):0;return{rate:r,cat:r===16?"General":r===8?"Other":"Zero"}}
function price(it,wh){var key=it.sku||it.name,best=null,t=today();(D.priceList||[]).forEach(function(p){if(!p||p.item!==key)return;if(p.warehouse&&wh&&p.warehouse!==wh)return;if(p.effectiveDate&&p.effectiveDate>t)return;if(!best||(p.effectiveDate||"")>=(best.effectiveDate||""))best=p});
  var v=best&&Number(best.sellingPrice)>0?Number(best.sellingPrice):Number(it.sellPrice)||0;return v}
function pending(){var m={};function add(l){var k=low(l.sku)||low(l.desc);m[k]=(m[k]||0)+(Number(l.qty)||0)}
  (D.invoices||[]).forEach(function(i){if(i&&i.source==="POS"&&!i.acx&&!i.stockDone)(i.items||[]).forEach(add)});lsg("pos_queue",[]).forEach(function(q){if(!q.invoice.stockDone)(q.invoice.items||[]).forEach(add)});return m}
function catalogue(){var out=[],pen=pending(),sel=$("wh").value,t=low(term);
  Object.keys(D.inv).forEach(function(w){if(sel&&w!==sel)return;D.inv[w].forEach(function(it){if(!it||it.active===false||!it.name)return;
    if(t&&low(it.name).indexOf(t)<0&&codesOf(it).every(function(c){return c.indexOf(t)<0}))return;
    var k=low(it.sku)||low(it.name),have=(Number(it.qty)||0)-(pen[k]||0);out.push({it:it,wh:w,have:have,price:price(it,w)})})});
  return out.sort(function(a,b){return a.it.name.localeCompare(b.it.name)})}
function itemImg(it){var k=it.sku||it.name,v=it.image||it.imageUrl||it.photo||it.img||it.picture||it.itemImage||(D.posItemImages||{})[k];return typeof v==="string"&&/^(data:image\/|https?:\/\/)/.test(v)?v:""}
function initials(n){var w=String(n||"?").trim().split(/\s+/);return(w[0][0]+(w[1]?w[1][0]:"")).toUpperCase()}
function catCls(c){c=low(c);return/whisk|scotch|bourbon/.test(c)?"c-whisky":/wine|champagne|prosecco/.test(c)?"c-wine":/beer|lager|stout|cider|\bale\b/.test(c)?"c-beer":/vodka/.test(c)?"c-vodka":/\bgin\b/.test(c)?"c-gin":/rum|brandy|cognac|tequila|liqueur/.test(c)?"c-rum":""}
function pfmt(n){n=Number(n)||0;var s=Number.isInteger(n)?n.toLocaleString():money(n),k=cur();return(k==="KES"?"KSh":k)+"\u00a0"+s}
function renderGrid(){var c=cfg(),all=catalogue(),list=all.slice(0,300);
  if($("count"))$("count").textContent=all.length+(all.length===1?" product":" products");
  $("grid").innerHTML=list.length?list.map(function(x,i){
    var it=x.it,o=x.have<=0&&!c.neg,im=itemImg(it),
      cat=it.category||it.itemCategory||it.group||"",size=it.size||it.unit||it.uom||"",
      abv=it.abv!=null&&String(it.abv)!==""?it.abv:"",
      old=Number(it.oldPrice||it.listPrice||it.wasPrice)||0,off=old>x.price&&x.price>0?Math.round((old-x.price)/old*100):0,
      meta=[cat,size].filter(Boolean).map(esc).join(" \u00b7 ")||(esc(it.sku||"")+(x.wh?(it.sku?" \u00b7 ":"")+esc(x.wh):"")),
      tag=x.have<=0?'<span class="tag out">Out of stock</span>':x.have<=5?'<span class="tag low">Only '+x.have+' left</span>':'<span class="tag ok">'+x.have+' in stock</span>';
    return'<div class="p'+(o?" out":"")+'" data-i="'+i+'">'
      +'<div class="im'+(im?' has':'')+'">'+(im?'<img loading="lazy" title="Tap to view picture" src="'+esc(im)+'" alt="">':'<span class="ini">'+esc(initials(it.name))+'</span>')
      +(off?'<span class="off">-'+off+'%</span>':'')
      +(abv!==""?'<span class="abv">'+esc(abv)+'<small>%</small></span>':'')
      +'<span class="cam" data-cam="'+i+'" title="Add or change picture">\ud83d\udcf7</span></div>'
      +'<div class="bd"><div class="cat '+catCls(cat)+'">'+meta+'</div>'
      +'<h3 class="n">'+esc(it.name)+'</h3>'
      +'<div class="pr-row"><span class="pr">'+pfmt(x.price)+'</span>'+(off?'<s class="was">'+pfmt(old)+'</s>':'')+tag+'</div>'
      +'<button type="button" class="add"'+(o?' disabled':'')+'>'+(o?'Out of stock':'+ Add to cart')+'</button></div></div>'}).join(""):'<div class="empty">No items found. Items come from Inventory in Acacia Books.</div>';
  $("grid").onclick=function(e){var cm=e.target.closest(".cam");if(cm){e.stopPropagation();pickImg(list[+cm.dataset.cam]);return}var b=e.target.closest(".p");if(b&&e.target.closest(".im.has")){e.stopPropagation();viewImg(list[+b.dataset.i]);return}if(b&&!b.classList.contains("out"))addToCart(list[+b.dataset.i])};
  renderGrid.list=list}
var imgKey="",viewing=null;
function viewImg(x){if(!x)return;var u=itemImg(x.it);if(!u)return;viewing=x;$("imgBig").src=u;$("imgBig").alt=x.it.name||"";$("imgTitle").textContent=x.it.name||"";open_("mImg")}
document.addEventListener("click",function(e){var t=e.target;if(!t||!t.id)return;
  if(t.id==="mImg"){close_();return}
  if(t.id==="imgChange"){var x=viewing;close_();pickImg(x);return}
  if(t.id==="imgAdd"){var y=viewing;close_();addToCart(y)}});
document.addEventListener("keydown",function(e){if(e.key==="Escape"&&$("mImg")&&$("mImg").classList.contains("on"))close_()});
function pickImg(x){if(!x)return;imgKey=x.it.sku||x.it.name;var f=$("imgPick");f.value="";f.click()}
function shrink(file,max){return new Promise(function(res,rej){var r=new FileReader();r.onerror=function(){rej(new Error("Could not read the picture"))};r.onload=function(){var im=new Image();im.onerror=function(){rej(new Error("That file is not a picture"))};im.onload=function(){var s=Math.min(1,max/Math.max(im.width,im.height)),cv=document.createElement("canvas");cv.width=Math.max(1,Math.round(im.width*s));cv.height=Math.max(1,Math.round(im.height*s));var cx=cv.getContext("2d");cx.fillStyle="#fff";cx.fillRect(0,0,cv.width,cv.height);cx.imageSmoothingQuality="high";cx.drawImage(im,0,0,cv.width,cv.height);res(cv.toDataURL("image/jpeg",.82))};im.src=r.result};r.readAsDataURL(file)})}
document.addEventListener("change",function(e){if(!e.target||e.target.id!=="imgPick")return;var f=e.target.files&&e.target.files[0];if(!f||!imgKey)return;var k=imgKey;
  shrink(f,800).then(function(url){return mutate("posItemImages",function(cur){cur=(cur&&typeof cur==="object"&&!Array.isArray(cur))?cur:{};cur[k]=url;return cur},{}).then(function(nv){D.posItemImages=nv;renderGrid();toast("Picture saved")})}).catch(function(err){toast(err.message||"Could not save the picture")})});

/* ---------- cart ---------- */
function addToCart(x){if(!x)return;var c=cfg(),k=low(x.it.sku)+"|"+low(x.it.name)+"|"+x.wh,l=cart.find(function(z){return z.k===k});
  var q=(l?l.qty:0)+1;if(!c.neg&&q>x.have){toast("Only "+Math.max(x.have,0)+" in stock");return}
  if(l)l.qty=q;else{var v=vatInfo(x.it.sellVat);cart.push({k:k,name:x.it.name,sku:x.it.sku||"",wh:x.wh,price:x.price,qty:1,disc:0,rate:v.rate,cat:v.cat,acct:x.it.sellingAccount||"",have:x.have})}renderCart()}
function calc(){var sub=0,dis=0,vat=0,gen=0,oth=0,zero=0,ex=0;
  var lines=cart.map(function(l){var q=Number(l.qty)||0,p=Number(l.price)||0,d=Number(l.disc)||0,net=p*(1-d/100)*q,v=net*l.rate/100;sub+=p*q;dis+=p*(d/100)*q;vat+=v;
    if(l.cat==="General")gen+=net;else if(l.cat==="Other")oth+=net;else if(l.cat==="Zero")zero+=net;else ex+=net;
    return{desc:l.name,sku:l.sku,warehouse:l.wh,qty:q,price:p,discount:d,vatRate:l.rate,category:l.cat,subtotal:net,vat:v,totalWithVat:net+v,type:"product",_acct:l.acct}});
  return{lines:lines,sub:sub,dis:dis,vat:vat,total:sub-dis+vat,gen:gen,oth:oth,zero:zero,ex:ex}}
function renderCart(){var c=calc();
  $("cart").innerHTML=cart.length?cart.map(function(l,i){var t=c.lines[i];return'<div class="line"><span class="t">'+esc(l.name)+'</span><span class="a">'+money(t.totalWithVat)+'</span><div class="c"><button class="q" data-a="m" data-i="'+i+'">−</button><input class="qty" type="number" min="0" step="any" value="'+l.qty+'" data-a="q" data-i="'+i+'"><button class="q" data-a="p" data-i="'+i+'">+</button>× '+money(l.price)+' <input class="dsc" type="number" min="0" max="100" value="'+l.disc+'" data-a="d" data-i="'+i+'" title="Discount %">% off'+(l.rate?" · VAT "+l.rate+"%":"")+' <button class="q" data-a="x" data-i="'+i+'" title="Remove">✕</button></div></div>'}).join(""):'<div class="empty">Tap an item or scan a SKU to start a sale.</div>';
  $("tSub").textContent=money(c.sub);$("tDis").textContent=money(c.dis);$("tVat").textContent=money(c.vat);$("tTot").textContent=cur()+" "+money(c.total);$("bPay").disabled=!cart.length;var sb=$("bSell");if(sb)sb.textContent="🛒 Sell"+(cart.length?" ("+cart.length+")":"")}
$("cart").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;var i=+b.dataset.i,l=cart[i];if(!l)return;var a=b.dataset.a;
  if(a==="x")cart.splice(i,1);else if(a==="p"){if(!cfg().neg&&l.qty+1>l.have){toast("Only "+Math.max(l.have,0)+" in stock");return}l.qty++}else if(a==="m"){l.qty--;if(l.qty<=0)cart.splice(i,1)}renderCart()});
$("cart").addEventListener("change",function(e){var t=e.target,i=+t.dataset.i,l=cart[i];if(!l)return;var v=parseFloat(t.value)||0;
  if(t.dataset.a==="q"){if(v<=0){cart.splice(i,1)}else if(!cfg().neg&&v>l.have){toast("Only "+Math.max(l.have,0)+" in stock");l.qty=Math.max(l.have,0)||1}else l.qty=v}
  else if(t.dataset.a==="d")l.disc=Math.min(Math.max(v,0),100);renderCart()});
function render(){renderGrid();renderCart();hdr()}
$("q").addEventListener("input",function(){term=this.value;renderGrid()});
$("q").addEventListener("keydown",function(e){if(e.key!=="Enter")return;var t=low(this.value);if(!t)return;
  var hit=findByCode(t);if(!hit){var all=catalogue();hit=all.length===1?all[0]:null}if(hit){var n0=cart.reduce(function(s,l){return s+l.qty},0);addToCart(hit);if(cart.reduce(function(s,l){return s+l.qty},0)>n0)beep();this.value="";term="";renderGrid()}else toast("No item matches that code")});
$("wh").addEventListener("change",renderGrid);
$("bClr").onclick=function(){if(cart.length&&confirm("Clear this sale?")){cart=[];renderCart()}};
$("bHold").onclick=function(){if(!cart.length)return;var h=lsg("pos_held",[]);h.push({id:Date.now(),at:new Date().toISOString(),customer:$("cu").value,cart:cart});lss("pos_held",h);cart=[];renderCart();toast("Sale held")};
$("bHeld").onclick=function(){var h=lsg("pos_held",[]);$("hdBody").innerHTML=h.length?h.map(function(x){return'<div class="row"><span style="flex:1">'+new Date(x.at).toLocaleTimeString()+" · "+x.cart.length+" line(s) · "+esc(x.customer)+'</span><button class="btn" data-r="'+x.id+'">Recall</button><button class="btn alt" data-d="'+x.id+'">Delete</button></div>'}).join(""):'<div class="empty">Nothing on hold.</div>';open_("mHeld")};
$("hdBody").onclick=function(e){var b=e.target.closest("button");if(!b)return;var h=lsg("pos_held",[]),id=b.dataset.r||b.dataset.d,x=h.find(function(z){return String(z.id)===id});if(!x)return;
  if(b.dataset.r){if(cart.length&&!confirm("Replace the current sale?"))return;cart=x.cart;$("cu").value=x.customer;close_();setView("sell")}lss("pos_held",h.filter(function(z){return z!==x}));renderCart();if(!b.dataset.r)$("bHeld").onclick()};

/* ---------- modals ---------- */
var MODPG=["mShift","mHeld","mToday","mRep","mPref","mSet"];function closeMods(){MODPG.forEach(function(k){var e=$(k);if(e)e.classList.remove("on")})}
function open_(id){if(MODPG.indexOf(id)>-1)closeMods();$(id).classList.add("on")}function close_(){stopScan();document.querySelectorAll(".modal.on").forEach(function(m){m.classList.remove("on")})}
document.addEventListener("click",function(e){if(e.target.hasAttribute&&e.target.hasAttribute("data-x"))close_()});

/* ---------- payment ---------- */
var saleType="cash",termsDays=30;
function addDays(d,n){var x=new Date(d+"T00:00:00");x.setDate(x.getDate()+(Number(n)||0));var p=function(v){return String(v).padStart(2,"0")};return x.getFullYear()+"-"+p(x.getMonth()+1)+"-"+p(x.getDate())}
/* Sales account: Income accounts from the Books Chart of Accounts, each listed once */
var INCOME_TYPES=["income","sales","other income","interest income","commission income","service revenue","revenue"];
function incomeAccounts(){var seen={},out=[];(D.chartOfAccounts||[]).forEach(function(a){if(!a||!a.name)return;var cat=low(a.category),ty=low(a.type);if(!(cat==="income"||cat==="revenue"||INCOME_TYPES.indexOf(ty)>-1))return;var k=low(a.name);if(seen[k])return;seen[k]=1;out.push({name:a.name,code:a.code||""})});return out.sort(function(x,y){return String(x.code||x.name).localeCompare(String(y.code||y.name),undefined,{numeric:true})})}
function drawAcct(){var list=incomeAccounts(),row=$("pAcctRow");if(!list.length){row.style.display="none";return}
  var saved=lsg("pos_acct_"+S.companyId,""),want=saved,names=list.map(function(x){return x.name});
  if(names.indexOf(want)<0){want="";for(var i=0;i<cart.length;i++){if(cart[i].acct&&names.indexOf(cart[i].acct)>-1){want=cart[i].acct;break}}}
  if(!want){var s=list.filter(function(x){return/sales/i.test(x.name)})[0];want=(s||list[0]).name}
  $("pAcct").innerHTML=list.map(function(x){return"<option value=\""+esc(x.name)+"\""+(x.name===want?" selected":"")+">"+esc(x.name)+(x.code?" ("+esc(x.code)+")":"")+"</option>"}).join("");row.style.display=""}
$("pAcct").addEventListener("change",function(){lss("pos_acct_"+S.companyId,this.value)});
function defBank(m){var c=cfg();return c.map[m]||c.map.Cash||""}
function bankNames(){return(D.banks||[]).map(function(b,i){return{i:i,n:(b&&(b.name||b.bankName||b.accountName))||("Fund "+(i+1))}})}
function total(){return r2(calc().total)}
$("bPay").onclick=function(){if(!cart.length)return;if(!shiftOpen()){toast("Open a shift first (Shift button)");return}saleType="cash";termsDays=cfg().days>0?cfg().days:30;tenders=[{m:"Cash",a:total(),ref:"",b:defBank("Cash")}];drawAcct();drawPay();open_("mPay")};
function drawPay(){var t=total(),cr=saleType==="credit";$("pDue").textContent=cur()+" "+money(t);
  document.querySelectorAll("#pType button").forEach(function(b){b.classList.toggle("on",b.dataset.t===saleType)});$("pTermsBox").style.display=cr?"":"none";$("pExact").style.display=cr?"none":"";$("pAdd").textContent=cr?"+ Deposit / part payment":"+ Add payment method";
  var known=["0","7","15","30","45","60","90"],tv=String(termsDays);$("pTerms").value=known.indexOf(tv)>-1?tv:"x";$("pTermsDays").style.display=known.indexOf(tv)>-1?"none":"";if(known.indexOf(tv)<0)$("pTermsDays").value=termsDays;$("pDueOn").textContent=cr?(termsDays>0?"Due on "+addDays(today(),termsDays):"Due on receipt"):"";
  $("pRows").innerHTML=tenders.map(function(x,i){return'<div class="tender"><select data-i="'+i+'" data-k="m">'+METHODS.map(function(m){return'<option'+(m===x.m?" selected":"")+">"+m+"</option>"}).join("")+'</select><input type="number" step="any" min="0" data-i="'+i+'" data-k="a" value="'+x.a+'">'+(x.m==="Cash"?"":'<input data-i="'+i+'" data-k="ref" placeholder="Reference" value="'+esc(x.ref)+'">')+('<select class="fund" data-i="'+i+'" data-k="b"><option value="">— Fund / bank —</option>'+bankNames().map(function(b){return'<option'+(b.n===x.b?" selected":"")+">"+esc(b.n)+"</option>"}).join("")+"</select>")+'<button class="q" data-rm="'+i+'">✕</button></div>'}).join("");sumPay()}
function sumPay(){var t=total(),paid=0,cashIn=0,cr=saleType==="credit";
  tenders.forEach(function(x){var v=Number(x.a)||0;paid+=v;if(x.m==="Cash")cashIn+=v});
  var acct=cr?Math.max(r2(t-paid),0):0,change=cr?0:Math.max(r2(paid-t),0),msg="";
  if(!cr){if(change>cashIn)msg="Only cash can give change.";var sh=r2(t-paid);if(sh>0)msg="Short by "+money(sh)}
  else{if(r2(paid-t)>0)msg="Deposit is more than the total";if(low($("cu").value)===low(cfg().walk))msg="Pick a named customer for a credit sale.";if(!(termsDays>=0))msg="Enter the terms in days"}
  if(!msg&&bankNames().length){var nf=tenders.filter(function(x){return(Number(x.a)||0)>0&&!x.b})[0];if(nf)msg="Pick the bank / fund from Books for "+nf.m}
  $("pLbl").textContent=cr?"On account":"Change";$("pPaid").textContent=money(paid);$("pChg").textContent=money(cr?acct:change);$("pMsg").textContent=msg;$("pOk").disabled=!!msg;pay.change=change;pay.acct=acct;pay.msg=msg}
var pay={};
$("pRows").addEventListener("input",function(e){var t=e.target,x=tenders[+t.dataset.i];if(!x)return;x[t.dataset.k]=t.dataset.k==="a"?parseFloat(t.value)||0:t.value;sumPay()});
$("pRows").addEventListener("change",function(e){var t=e.target;if(t.dataset.k==="m"){tenders[+t.dataset.i].m=t.value;tenders[+t.dataset.i].b=defBank(t.value);drawPay()}});
$("pRows").addEventListener("click",function(e){var b=e.target.closest("[data-rm]");if(b){tenders.splice(+b.dataset.rm,1);if(!tenders.length&&saleType!=="credit")tenders=[{m:"Cash",a:0,ref:"",b:defBank("Cash")}];drawPay()}});
$("pAdd").onclick=function(){var paid=tenders.reduce(function(s,x){return s+(Number(x.a)||0)},0);tenders.push({m:saleType==="credit"?"Cash":"M-Pesa",a:saleType==="credit"?0:Math.max(r2(total()-paid),0),ref:"",b:defBank(saleType==="credit"?"Cash":"M-Pesa")});drawPay()};
$("pType").addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;saleType=b.dataset.t;if(saleType==="credit"){tenders=[];if(!(termsDays>0))termsDays=cfg().days>0?cfg().days:30}else{tenders=[{m:"Cash",a:total(),ref:"",b:defBank("Cash")}]}drawPay()});
$("pTerms").addEventListener("change",function(){if(this.value==="x"){$("pTermsDays").style.display="";$("pTermsDays").focus();termsDays=parseInt($("pTermsDays").value,10)||0}else termsDays=parseInt(this.value,10);drawPay()});
$("pTermsDays").addEventListener("input",function(){termsDays=parseInt(this.value,10);$("pDueOn").textContent=termsDays>0?"Due on "+addDays(today(),termsDays):"Due on receipt";sumPay()});
$("pExact").onclick=function(){tenders=[{m:"Cash",a:total(),ref:"",b:defBank("Cash")}];drawPay()};

/* ---------- sale ---------- */
function nextNumber(till){var pre="POS"+till.replace(/[^A-Za-z0-9]/g,"")+"-",mx=0;
  (D.invoices||[]).concat(lsg("pos_queue",[]).map(function(q){return q.invoice})).forEach(function(i){var n=String(i&&(i.posRef||i.invoiceNumber)||"");if(n.indexOf(pre)===0){var v=parseInt(n.slice(pre.length),10);if(v>mx)mx=v}});
  var l=lsg("pos_counter_"+S.companyId+pre,0);return pre+String(Math.max(mx,l)+1).padStart(5,"0")}
$("pOk").onclick=async function(){
  if(!OK){toast("Checking your access, try again in a moment");return}
  if(pay.msg)return;var btn=this;btn.disabled=true;var c=cfg(),cs=calc(),t=total(),now=new Date(),date=today(),acctSum=0,paid=0,cashIn=0;
  tenders.forEach(function(x){var a=Number(x.a)||0;if(x.m==="On account")acctSum+=a;else{paid+=a;if(x.m==="Cash")cashIn+=a}});
  var change=pay.change||0,applied=r2(paid-change),no=nextNumber(c.till),acct="";
  if($("pAcctRow").style.display!=="none"&&$("pAcct").value)acct=$("pAcct").value;else for(var i=0;i<cs.lines.length;i++){if(cs.lines[i]._acct){acct=cs.lines[i]._acct;break}}
  var credit=saleType==="credit",nd=credit?(termsDays>0?termsDays:0):0,due=addDays(date,nd),got=r2(paid-change),bal=Math.max(r2(cs.total-got),0),st=bal<=0?"Paid":(got>0?"Partial":"Unpaid");acctSum=pay.acct||0;
  var dpl=dp(),id=Number(String(Date.now())+String(Math.floor(Math.random()*90)+10));
  var inv={id:id,invoiceNumber:no,date:date,customer:$("cu").value,netDays:nd,dueDate:due,saleType:credit?"Credit":"Cash",account:acct,salesPerson:S.name,lpo:"",
    items:cs.lines.map(function(l){var o=Object.assign({},l);delete o._acct;return o}),total:cs.total.toFixed(dpl),discount:cs.dis.toFixed(dpl),vat:cs.vat.toFixed(dpl),
    salesGeneral:cs.gen.toFixed(dpl),salesOther:cs.oth.toFixed(dpl),salesZero:cs.zero.toFixed(dpl),salesExempt:cs.ex.toFixed(dpl),currency:cur(),exchangeRate:1,totalKES:r2(cs.total),paid:st==="Paid",status:st,amountPaid:got,balance:bal,source:"POS",
    pos:{saleType:credit?"Credit":"Cash",till:c.till,cashier:S.name,at:now.toISOString(),tenders:tenders.map(function(x){return{m:x.m,a:Number(x.a)||0,ref:x.ref||"",bank:x.b||""}}),change:change}};
  if(acctSum>0&&paid>0){}
  var pays=[],left=applied;
  tenders.forEach(function(x,i){if(x.m==="On account")return;var a=Number(x.a)||0;if(x.m==="Cash")a=Math.max(r2(a-change),0);if(a<=0)return;a=Math.min(a,left);left=r2(left-a);
    var bank=(x.b||c.map[x.m]||c.map.Cash||"");pays.push({id:id+"-"+i,invoiceId:id,invoiceNumber:no,date:date,amount:a,method:x.m,bank:bank,reference:no+(x.ref?" "+x.ref:""),status:"pending",app:"POS"})});
  var rec={co:S.companyId,invoice:inv,pays:pays,customer:inv.customer,walk:inv.customer===c.walk};
  var q=lsg("pos_queue",[]);q.push(rec);lss("pos_queue",q);lss("pos_counter_"+S.companyId+"POS"+c.till.replace(/[^A-Za-z0-9]/g,"")+"-",parseInt(no.split("-").pop(),10));
  lastSale={inv:inv,paid:paid,change:change,tendered:paid};
  cart=[];renderCart();close_();$("dTot").textContent=cur()+" "+money(cs.total);$("dChg").textContent=money(change);open_("mDone");$("dNote").textContent="Saving to Acacia Books…";btn.disabled=false;
  var ok=await flushQueue();$("dNote").textContent=ok?"Saved to Acacia Books. Stock updated; the ledger posts when Books next opens.":"No connection. The sale is saved on this device and will upload automatically.";
};
$("dNew").onclick=function(){close_();$("q").focus()};
$("dPrint").onclick=async function(){if(!lastSale)return;try{await flushQueue();await loadAll()}catch(e){}printReceipt(lastSale.inv)};
var flushing=false;
/* Stock is taken off in the warehouse the item was sold from, as soon as the sale uploads (same cloud stock Books and Inventory read).
 * Batches: earliest expiry first, same as Books. Books is told (invoice.stockDone) so it never deducts the same sale again. */
function deductArr(arr,lines){lines.forEach(function(l){var k=low(l.sku),nm=low(l.desc);
    var c=arr.filter(function(x){return x&&(k&&x.sku?low(x.sku)===k:low(x.name)===nm)});if(c.length>1){var n2=c.filter(function(x){return low(x.name)===nm});c=n2.length?[n2[0]]:[]}var it=c[0];if(!it){try{console.warn('[pos] stock not deducted: no unique match for',l.sku,l.desc)}catch(e){}return}
    var q=Number(l.qty)||0;it.qty=Math.max((parseFloat(it.qty)||0)-q,0);
    if(Array.isArray(it.batches)&&it.batches.length){var left=q,ex=function(b){return b.expiryDate||b.expiry||""};
      it.batches.filter(function(b){return(parseFloat(b.qty)||0)>0}).sort(function(x,y){var p=ex(x),r=ex(y);return p||r?p?r?new Date(p)-new Date(r):-1:1:0}).forEach(function(b){if(left<=1e-7)return;var t=Math.min(parseFloat(b.qty)||0,left);b.qty=(parseFloat(b.qty)||0)-t;left-=t})}});
  return arr}
function saveRec(r){var qq=lsg("pos_queue",[]);qq.forEach(function(x,i){if(x.invoice.id===r.invoice.id)qq[i]=r});lss("pos_queue",qq)}
async function deductStock(r){if(r.invoice.stockDone)return;r.stk=r.stk||{};var by={};
  (r.invoice.items||[]).forEach(function(l){if(l&&(!l.type||low(l.type)==="product")){var w=l.warehouse||"Main";(by[w]=by[w]||[]).push(l)}});
  for(var w in by){if(r.stk[w])continue;var key=(D.invKey||{})[w];
    if(key){await mutate(key,function(a){return deductArr(Array.isArray(a)?a:[],by[w])},[])}
    r.stk[w]=1;saveRec(r)}
  r.invoice.stockDone=true;saveRec(r)}
async function flushQueue(){if(flushing||!S||!OK)return true;var q=lsg("pos_queue",[]).filter(function(x){return!x.co||x.co===S.companyId});if(!q.length){hdr();return true}flushing=true;var ok=true;
  try{for(var i=0;i<q.length;i++){var r=q[i];
    await deductStock(r);
    await mutate("invoices",function(a){a=Array.isArray(a)?a:[];if(!a.some(function(x){return x&&x.id===r.invoice.id}))a.push(r.invoice);return a},[]);
    if(r.pays.length)await mutate("posPayments",function(a){a=Array.isArray(a)?a:[];r.pays.forEach(function(p){if(!a.some(function(x){return x&&x.id===p.id}))a.push(p)});return a},[]);
    var cur2=lsg("pos_queue",[]).filter(function(x){return x.invoice.id!==r.invoice.id});lss("pos_queue",cur2)}
  }catch(e){ok=false}finally{flushing=false}
  if(ok){try{await loadAll();renderGrid()}catch(e){}}hdr();return ok}
setInterval(function(){if(S)enforce().then(function(ok){if(!ok)return;flushQueue();if(!lsg("pos_queue",[]).length&&!cart.length)loadAll().then(function(){fillCust();renderGrid();hdr()}).catch(function(){})})},60000);
window.addEventListener("online",function(){flushQueue()});

/* ---------- shifts ---------- */
function myShift(){var c=cfg();return(D.posShifts||[]).find(function(s){return s&&!s.closedAt&&s.till===c.till})}
function shiftOpen(){return!!myShift()}
function hdr(){var s=myShift(),q=lsg("pos_queue",[]).length;$("hShift").textContent=s?("Shift open · "+cfg().till):"No shift open";$("hNet").textContent=q?q+" waiting to upload":(navigator.onLine?"Online":"Offline");renderDash()}
function shiftSales(s){return(D.invoices||[]).filter(function(i){return i&&i.source==="POS"&&i.pos&&i.pos.till===s.till&&i.pos.at>=s.openedAt&&(!s.closedAt||i.pos.at<=s.closedAt)})}
function cashIn(list){var t=0;list.forEach(function(i){var cash=0,tend=0;(i.pos.tenders||[]).forEach(function(x){if(x.m==="Cash")cash+=Number(x.a)||0});t+=cash-(Number(i.pos.change)||0)});return r2(t)}
function shiftRefunds(s){return(D.posRefunds||[]).filter(function(r){return r&&r.till===s.till&&r.at>=s.openedAt&&(!s.closedAt||r.at<=s.closedAt)})}
function cashRefunded(s){return r2(shiftRefunds(s).filter(function(r){return r.method==="Cash"}).reduce(function(a,r){return a+(Number(r.amount)||0)},0))}
function shiftExpected(s){return r2((Number(s.openingFloat)||0)+cashIn(shiftSales(s))-cashRefunded(s))}
function shiftData(s){var l=shiftSales(s),rf=shiftRefunds(s),by={},vat=0,dis=0,tot=0,acct=0,units={};
  l.forEach(function(i){tot+=Number(i.totalKES)||0;vat+=Number(i.vat)||0;dis+=Number(i.discount)||0;
    ((i.pos&&i.pos.tenders)||[]).forEach(function(x){var a=Number(x.a)||0;if(x.m==="On account"){acct+=a;return}by[x.m]=(by[x.m]||0)+a-(x.m==="Cash"?Number(i.pos.change)||0:0)});
    (i.items||[]).forEach(function(it){var n=it.desc||"Item";units[n]=(units[n]||0)+(Number(it.qty)||0)})});
  var refT=rf.reduce(function(a,r){return a+(Number(r.amount)||0)},0);
  return{l:l,rf:rf,by:by,vat:r2(vat),dis:r2(dis),tot:r2(tot),acct:r2(acct),refT:r2(refT),exp:shiftExpected(s),cashRef:cashRefunded(s),net:r2(tot-refT),units:units}}
function printDoc(html){var f=document.createElement("iframe");f.style.cssText="position:fixed;right:0;bottom:0;width:0;height:0;border:0";document.body.appendChild(f);f.contentDocument.open();f.contentDocument.write(html);f.contentDocument.close();
  setTimeout(function(){f.contentWindow.focus();f.contentWindow.print();setTimeout(function(){f.remove()},2000)},250)}
var DOCCSS="body{font:12px monospace;width:72mm;margin:0 auto;padding:4mm}table{width:100%;border-collapse:collapse}td{padding:1px 0}.r{text-align:right}h3,p{text-align:center;margin:2px 0}hr{border:0;border-top:1px dashed #000}";
function shiftReportHtml(s){var d=shiftData(s),o=D.orgInfo||{},cn=cur(),closed=!!s.closedAt;
  var tend=Object.keys(d.by).map(function(k){return"<tr><td>"+esc(k)+'</td><td class="r">'+money(d.by[k])+"</td></tr>"}).join("");
  var top=Object.keys(d.units).sort(function(a,b){return d.units[b]-d.units[a]}).slice(0,5).map(function(k){return"<tr><td>"+esc(k)+'</td><td class="r">'+d.units[k]+"</td></tr>"}).join("");
  var cnt=closed?(Number(s.counted)||0):null,exp=closed&&s.expected!=null?Number(s.expected):d.exp;
  return'<html><head><title>Shift report</title><style>'+DOCCSS+'</style></head><body><h3>'+esc(o.name||S.companyName)+"</h3><p><b>"+(closed?"END OF DAY REPORT":"SHIFT REPORT (SO FAR)")+"</b></p><hr>"+
   "<p>Till: "+esc(s.till)+" · Cashier: "+esc(s.cashier||"")+"</p><p>Opened: "+new Date(s.openedAt).toLocaleString()+"</p>"+(closed?"<p>Closed: "+new Date(s.closedAt).toLocaleString()+"</p>":"<p>Printed: "+new Date().toLocaleString()+"</p>")+"<hr>"+
   '<table><tr><td>Sales</td><td class="r">'+d.l.length+'</td></tr><tr><td>Total sold '+cn+'</td><td class="r">'+money(d.tot)+'</td></tr><tr><td>Discounts</td><td class="r">'+money(d.dis)+'</td></tr><tr><td>VAT included</td><td class="r">'+money(d.vat)+'</td></tr><tr><td>Refunds ('+d.rf.length+')</td><td class="r">-'+money(d.refT)+'</td></tr><tr><td><b>Net sales</b></td><td class="r"><b>'+money(d.net)+"</b></td></tr></table><hr>"+
   "<p><b>Payments</b></p><table>"+(tend||'<tr><td colspan="2">None</td></tr>')+(d.acct?'<tr><td>On account (credit)</td><td class="r">'+money(d.acct)+"</td></tr>":"")+"</table><hr>"+
   "<p><b>Cash drawer</b></p><table><tr><td>Opening cash</td><td class=\"r\">"+money(s.openingFloat)+'</td></tr><tr><td>Cash sales (net of change)</td><td class="r">'+money(cashIn(d.l))+'</td></tr><tr><td>Cash refunds</td><td class="r">-'+money(d.cashRef)+'</td></tr><tr><td><b>Expected cash</b></td><td class="r"><b>'+money(exp)+"</b></td></tr>"+
   (closed?'<tr><td>Counted cash</td><td class="r">'+money(cnt)+'</td></tr><tr><td><b>Difference</b></td><td class="r"><b>'+(Number(s.variance)>0?"+":"")+money(s.variance)+"</b></td></tr>":"")+"</table>"+
   (top?"<hr><p><b>Top items (units)</b></p><table>"+top+"</table>":"")+"<hr><p>Signed: ____________________</p></body></html>"}
function shiftSummary(s){var d=shiftData(s),closed=!!s.closedAt,exp=closed&&s.expected!=null?Number(s.expected):d.exp;
  var tend=Object.keys(d.by).map(function(k){return"<tr><td>"+esc(k)+'</td><td class="r">'+money(d.by[k])+"</td></tr>"}).join("");
  return'<table><tr><td>Sales</td><td class="r">'+d.l.length+'</td></tr><tr><td>Total sold</td><td class="r">'+money(d.tot)+"</td></tr>"+(d.rf.length?'<tr><td>Refunds ('+d.rf.length+')</td><td class="r">-'+money(d.refT)+'</td></tr><tr><td><b>Net sales</b></td><td class="r"><b>'+money(d.net)+"</b></td></tr>":"")+tend+
   '<tr><td>Opening cash</td><td class="r">'+money(s.openingFloat)+"</td></tr>"+(d.cashRef?'<tr><td>Cash refunds</td><td class="r">-'+money(d.cashRef)+"</td></tr>":"")+'<tr><td>Expected cash in drawer</td><td class="r"><b>'+money(exp)+"</b></td></tr>"+
   (closed?'<tr><td>Counted cash</td><td class="r">'+money(s.counted)+'</td></tr><tr><td>Difference</td><td class="r"><b style="color:'+(Number(s.variance)===0?"inherit":(Number(s.variance)<0?"#c0392b":"#b7791f"))+'">'+(Number(s.variance)>0?"+":"")+money(s.variance)+"</b></td></tr>":"")+"</table>"}
$("bShift").onclick=function(){var s=myShift(),h="";
  if(!s)h='<div class="row"><label>Opening cash</label><input id="shF" type="number" min="0" step="any" value="0"></div><button class="btn gold" id="shGo">Open shift</button>';
  else h='<p>Opened '+new Date(s.openedAt).toLocaleString()+' by '+esc(s.cashier)+'</p>'+shiftSummary(s)+'<div class="row"><label>Counted cash</label><input id="shC" type="number" min="0" step="any"></div><div class="row"><button class="btn alt" id="shPrint">Print shift report</button><button class="btn bad" id="shGo">Close shift &amp; print report</button></div>';
  $("shBody").innerHTML=h;open_("mShift");
  if($("shPrint"))$("shPrint").onclick=function(){printDoc(shiftReportHtml(s))};
  $("shGo").onclick=async function(){this.disabled=true;try{
    if(!s){var f=parseFloat($("shF").value)||0,n={id:Date.now(),till:cfg().till,cashier:S.name,openedAt:new Date().toISOString(),openingFloat:f};await mutate("posShifts",function(a){a=Array.isArray(a)?a:[];a.push(n);return a},[]);await loadAll();hdr();close_()}
    else{var cc=parseFloat($("shC").value);if(isNaN(cc)){toast("Enter the counted cash");this.disabled=false;return}var ex=shiftExpected(s);
      await mutate("posShifts",function(a){a=Array.isArray(a)?a:[];a.forEach(function(x){if(x.id===s.id){x.closedAt=new Date().toISOString();x.counted=cc;x.expected=ex;x.variance=r2(cc-ex);x.closedBy=S.name}});return a},[]);
      await loadAll();hdr();
      var cs=(D.posShifts||[]).find(function(x){return x&&x.id===s.id})||s;
      $("shBody").innerHTML='<p><b>Shift closed.</b> Here is the end-of-day report.</p>'+shiftSummary(cs)+'<div class="row"><button class="btn gold" id="shPr2">Print report</button></div>';
      $("shPr2").onclick=function(){printDoc(shiftReportHtml(cs))};printDoc(shiftReportHtml(cs));toast("Shift closed. Difference "+money(cc-ex))}
  }catch(e){toast(e.message);this.disabled=false}}};

/* ---------- sales (today or any day) + refunds ---------- */
function refundedMap(id){var m={};(D.posRefunds||[]).forEach(function(r){if(r&&String(r.invoiceId)===String(id))(r.items||[]).forEach(function(x){var k=low(x.sku)+"|"+low(x.desc);m[k]=(m[k]||0)+(Number(x.qty)||0)})});return m}
function refundedAmt(id){return r2((D.posRefunds||[]).filter(function(r){return r&&String(r.invoiceId)===String(id)}).reduce(function(a,r){return a+(Number(r.amount)||0)},0))}
function fullyRefunded(inv){var m=refundedMap(inv.id),any=false;return(inv.items||[]).every(function(l){if(l.type&&low(l.type)!=="product")return true;any=true;return(m[low(l.sku)+"|"+low(l.desc)]||0)>=(Number(l.qty)||0)-1e-9})&&any}
var tdList=[];
function renderToday(d){var l=(D.invoices||[]).filter(function(i){return i&&i.source==="POS"&&i.date===d}).sort(function(a,b){return String(b.pos&&b.pos.at).localeCompare(String(a.pos&&a.pos.at))}),by={},tot=0,rfs=(D.posRefunds||[]).filter(function(r){return r&&r.date===d}),rt=0;
  tdList=l;rfs.forEach(function(r){rt+=Number(r.amount)||0});
  l.forEach(function(i){tot+=Number(i.totalKES)||0;(i.pos&&i.pos.tenders||[]).forEach(function(x){by[x.m]=(by[x.m]||0)+(Number(x.a)||0)-(x.m==="Cash"?Number(i.pos.change)||0:0)})});
  $("tdBody").innerHTML='<div class="row"><label>Date</label><input id="tdDate" type="date" value="'+esc(d)+'"></div><p><b>'+l.length+' sale(s)</b> · total '+cur()+' '+money(tot)+(rfs.length?' · refunds -'+money(rt)+' · net '+money(tot-rt):"")+'</p><p>'+Object.keys(by).map(function(k){return esc(k)+": "+money(by[k])}).join(" · ")+'</p><div style="overflow-x:auto"><table><tr><th>No.</th><th>Time</th><th>Till</th><th>Customer</th><th class="r">Total</th><th></th></tr>'+l.map(function(i,n){var ra=refundedAmt(i.id),fr=fullyRefunded(i);return'<tr><td>'+esc(i.invoiceNumber)+'</td><td>'+(i.pos?new Date(i.pos.at).toLocaleTimeString():"")+'</td><td>'+esc(i.pos&&i.pos.till)+'</td><td>'+esc(i.customer)+'</td><td class="r">'+money(i.totalKES)+(ra?'<br><small style="color:#c0392b">refunded '+money(ra)+'</small>':"")+'</td><td style="white-space:nowrap"><button class="btn alt" data-p="'+n+'">Reprint</button> <button class="btn alt" data-rf="'+n+'"'+(fr?" disabled":"")+'>'+(fr?"Refunded":"Refund")+'</button></td></tr>'}).join("")+'</table></div>'+(l.length?"":'<div class="empty">No POS sales on this date.</div>');
  $("tdDate").onchange=function(){renderToday(this.value||today())};
  $("tdBody").onclick=function(e){var b=e.target.closest("[data-p]");if(b)return printReceipt(tdList[+b.dataset.p]);var r=e.target.closest("[data-rf]");if(r&&!r.disabled)openRefund(tdList[+r.dataset.rf])}}
$("bToday").onclick=function(){renderToday(today());open_("mToday")};

var refInv=null;
function openRefund(inv){
  if(String(inv.saleType)==="Credit"||Number(inv.balance)>0){toast("Credit or unpaid sale: issue a credit note in Acacia Books instead.");return}
  refInv=inv;var m=refundedMap(inv.id),meths=[];((inv.pos&&inv.pos.tenders)||[]).forEach(function(t){if(t.m&&t.m!=="On account"&&meths.indexOf(t.m)<0)meths.push(t.m)});if(meths.indexOf("Cash")<0)meths.push("Cash");
  var rows=(inv.items||[]).map(function(l,n){if(l.type&&low(l.type)!=="product")return"";var sold=Number(l.qty)||0,done=m[low(l.sku)+"|"+low(l.desc)]||0,rem=Math.max(sold-done,0),unit=sold?(Number(l.totalWithVat!=null?l.totalWithVat:(Number(l.price)||0)*sold)/sold):0;
    return'<tr><td>'+esc(l.desc)+'</td><td class="r">'+sold+'</td><td class="r">'+done+'</td><td class="r"><input type="number" min="0" max="'+rem+'" step="any" value="0" data-n="'+n+'" data-u="'+unit+'" style="width:84px"'+(rem?"":" disabled")+'></td><td class="r" data-v="'+n+'">0.00</td></tr>'}).join("");
  $("rfBody").innerHTML='<p>Receipt <b>'+esc(inv.invoiceNumber)+'</b> · '+esc(inv.customer||"")+'</p><div style="overflow-x:auto"><table><tr><th>Item</th><th class="r">Sold</th><th class="r">Already refunded</th><th class="r">Return</th><th class="r">Value</th></tr>'+rows+'</table></div>'+
   '<div class="row"><label>Refund total</label><b id="rfTot">'+cur()+' 0.00</b></div><div class="row"><label>Pay back by</label><select id="rfM">'+meths.map(function(x){return"<option>"+esc(x)+"</option>"}).join("")+'</select></div>'+
   '<div class="row"><label>Reason</label><select id="rfR"><option>Damaged item</option><option>Wrong item</option><option>Customer changed mind</option><option>Price error</option><option>Other</option></select></div>'+
   '<p style="color:var(--mut);font-size:12px">Stock goes back to the same warehouse and cash refunds come off the drawer. Also post a credit note in Acacia Books for the ledger (and eTIMS if the sale was fiscalised).</p>';
  open_("mRefund")}
$("rfBody").addEventListener("input",function(e){var i=e.target;if(!i.dataset||i.dataset.n==null)return;var max=Number(i.max)||0,v=Math.min(Math.max(Number(i.value)||0,0),max);if(Number(i.value)>max)i.value=max;
  var u=Number(i.dataset.u)||0;document.querySelector('[data-v="'+i.dataset.n+'"]').textContent=money(v*u);
  var t=0;document.querySelectorAll("#rfBody input[data-n]").forEach(function(x){t+=Math.min(Math.max(Number(x.value)||0,0),Number(x.max)||0)*(Number(x.dataset.u)||0)});$("rfTot").textContent=cur()+" "+money(t)});
function addBackArr(arr,lines){lines.forEach(function(l){var k=low(l.sku),nm=low(l.desc);var c=arr.filter(function(x){return x&&(k&&x.sku?low(x.sku)===k:low(x.name)===nm)});if(c.length>1){var n2=c.filter(function(x){return low(x.name)===nm});c=n2.length?[n2[0]]:[]}var it=c[0];if(!it){try{console.warn("[pos] refund stock not restored: no unique match for",l.sku,l.desc)}catch(e){}return}
    var q=Number(l.qty)||0;it.qty=(parseFloat(it.qty)||0)+q;
    if(Array.isArray(it.batches)&&it.batches.length){var ex=function(b){return b.expiryDate||b.expiry||""},b=it.batches.slice().sort(function(x,y){var p=ex(x),r=ex(y);return p||r?p?r?new Date(r)-new Date(p):-1:1:0})[0];b.qty=(parseFloat(b.qty)||0)+q}});
  return arr}
$("rfGo").onclick=async function(){var inv=refInv;if(!inv)return;if(!navigator.onLine){toast("Refunds need a connection. Try again when you are online.");return}
  var items=[],amount=0;document.querySelectorAll("#rfBody input[data-n]").forEach(function(x){var q=Math.min(Math.max(Number(x.value)||0,0),Number(x.max)||0);if(q<=0)return;var l=inv.items[+x.dataset.n],u=Number(x.dataset.u)||0;
    items.push({sku:l.sku||"",desc:l.desc,qty:q,unit:r2(u),total:r2(q*u),warehouse:l.warehouse||"Main",type:l.type||"product"});amount+=q*u});
  if(!items.length){toast("Enter how many of each item are coming back");return}amount=r2(amount);
  var btn=this;btn.disabled=true;
  var rec={id:Date.now(),invoiceId:inv.id,invoiceNumber:inv.invoiceNumber,customer:inv.customer||"",date:today(),at:new Date().toISOString(),till:cfg().till,cashier:S.name,items:items,amount:amount,method:$("rfM").value,reason:$("rfR").value,restocked:false,source:"POS"};
  try{await mutate("posRefunds",function(a){a=Array.isArray(a)?a:[];a.push(rec);return a},[]);
    var by={};items.forEach(function(l){var w=l.warehouse||"Main";(by[w]=by[w]||[]).push(l)});var okAll=true;
    for(var w in by){var key=(D.invKey||{})[w];if(!key){okAll=false;continue}try{await mutate(key,function(a){return addBackArr(Array.isArray(a)?a:[],by[w])},[])}catch(e){okAll=false}}
    if(okAll)await mutate("posRefunds",function(a){a=Array.isArray(a)?a:[];a.forEach(function(x){if(x.id===rec.id)x.restocked=true});return a},[]);
    await loadAll();renderGrid();hdr();close_();open_("mToday");renderToday(($("tdDate")&&$("tdDate").value)||today());
    toast(okAll?"Refund recorded and stock restored":"Refund recorded, but some stock could not be restored. Check stock.");
    printDoc('<html><head><title>Refund</title><style>'+DOCCSS+'</style></head><body><h3>'+esc((D.orgInfo||{}).name||S.companyName)+'</h3><p><b>REFUND SLIP</b></p><hr><p>'+esc(rec.invoiceNumber)+" · "+new Date(rec.at).toLocaleString()+"</p><p>Cashier: "+esc(rec.cashier)+" · "+esc(rec.till)+"</p><hr><table>"+items.map(function(l){return"<tr><td>"+esc(l.desc)+" x "+l.qty+'</td><td class="r">'+money(l.total)+"</td></tr>"}).join("")+'</table><hr><table><tr><td><b>REFUND '+cur()+'</b></td><td class="r"><b>'+money(amount)+"</b></td></tr><tr><td>Paid back by</td><td class=\"r\">"+esc(rec.method)+"</td></tr></table><p>Reason: "+esc(rec.reason)+"</p><hr><p>Customer signature: ______________</p></body></html>")
  }catch(e){toast("Refund failed: "+(e.message||e))}finally{btn.disabled=false}};

/* ---------- barcode scanning (USB scanner + camera) ---------- */
function codesOf(it){return[it.sku,it.barcode,it.barCode,it.ean,it.upc,it.gtin,it.code].map(function(v){return low(v)}).filter(Boolean)}
function findByCode(t){t=low(t);if(!t)return null;var t0=term;term="";var all=catalogue();term=t0;return all.find(function(x){return codesOf(x.it).indexOf(t)>-1})||null}
function beep(){try{var a=beep.c||(beep.c=new(window.AudioContext||window.webkitAudioContext)()),o=a.createOscillator(),g=a.createGain();o.frequency.value=880;g.gain.value=.08;o.connect(g);g.connect(a.destination);o.start();setTimeout(function(){o.stop()},90)}catch(e){}}
var scanStream=null,scanTimer=null,lastScan={c:"",t:0};
function stopScan(){clearInterval(scanTimer);scanTimer=null;if(scanStream){scanStream.getTracks().forEach(function(t){t.stop()});scanStream=null}}
function scanCode(code){var now=Date.now();if(code===lastScan.c&&now-lastScan.t<1800)return;lastScan={c:code,t:now};var hit=findByCode(code),m=$("scanMsg");
  if(hit){var n0=cart.reduce(function(s,l){return s+l.qty},0);addToCart(hit);var n1=cart.reduce(function(s,l){return s+l.qty},0);if(n1>n0){beep();if(m)m.textContent="Added "+hit.it.name}}else{if(m)m.textContent="No item matches "+code;toast("No item matches "+code)}}
$("bScan").onclick=async function(){
  if(!("BarcodeDetector" in window)||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){toast("Camera scanning is not available in this browser. Use a USB scanner or type the code.");return}
  try{var det=new BarcodeDetector();scanStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"}});var v=$("scanVid");v.srcObject=scanStream;await v.play();$("scanMsg").textContent="Point the camera at a barcode.";open_("mScan");
    scanTimer=setInterval(async function(){try{var r=await det.detect(v);if(r&&r.length)scanCode(r[0].rawValue)}catch(e){}},350)}catch(e){stopScan();toast("Could not open the camera: "+(e.message||e))}};
/* a USB scanner types fast then presses Enter: if you are on the Sell screen and nothing is focused, send the keys to the search box */
document.addEventListener("keydown",function(e){if(e.ctrlKey||e.metaKey||e.altKey||!e.key||e.key.length!==1)return;var t=e.target;if(t&&/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))return;
  if($("app").classList.contains("v-dash")||document.querySelector(".modal.on"))return;$("q").focus()});


/* ---------- reports (top bar > Reports) ---------- */
function ymd(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function repRange(days){var e=new Date(),s=new Date();s.setDate(s.getDate()-days);$("rFrom").value=ymd(s);$("rTo").value=ymd(e);renderRep()}
function renderRep(){var f=$("rFrom").value||today(),t=$("rTo").value||today(),by={},items={},days={},tot=0,vat=0,n=0;
  var l=(D.invoices||[]).filter(function(i){return i&&i.source==="POS"&&i.date>=f&&i.date<=t});
  l.forEach(function(i){n++;tot+=Number(i.totalKES)||0;vat+=Number(i.vatKES||i.vat)||0;days[i.date]=days[i.date]||{n:0,t:0};days[i.date].n++;days[i.date].t+=Number(i.totalKES)||0;
    (i.pos&&i.pos.tenders||[]).forEach(function(x){by[x.m]=(by[x.m]||0)+(Number(x.a)||0)-(x.m==="Cash"?Number(i.pos.change)||0:0)});
    (i.items||[]).forEach(function(x){var k=x.desc||"Item";items[k]=items[k]||{q:0,t:0};items[k].q+=Number(x.qty)||0;items[k].t+=Number(x.totalWithVat)||0})});
  var top=Object.keys(items).sort(function(a,b){return items[b].t-items[a].t}).slice(0,15);
  $("rBody").innerHTML='<p><b>'+n+' sale(s)</b> · total '+cur()+' '+money(tot)+(n?' · average '+money(tot/n):'')+'</p>'
   +'<h3>By payment method</h3><p>'+(Object.keys(by).length?Object.keys(by).map(function(k){return esc(k)+": "+money(by[k])}).join(" · "):"No payments in this period")+'</p>'
   +'<h3>By day</h3><table><tr><th>Date</th><th class="r">Sales</th><th class="r">Total</th></tr>'+Object.keys(days).sort().map(function(d){return'<tr><td>'+esc(d)+'</td><td class="r">'+days[d].n+'</td><td class="r">'+money(days[d].t)+'</td></tr>'}).join("")+'</table>'
   +'<h3>Top items</h3><table><tr><th>Item</th><th class="r">Qty</th><th class="r">Total</th></tr>'+top.map(function(k){return'<tr><td>'+esc(k)+'</td><td class="r">'+items[k].q+'</td><td class="r">'+money(items[k].t)+'</td></tr>'}).join("")+'</table>'}
$("bRep").onclick=function(){repRange(0);open_("mRep")};
$("rFrom").onchange=$("rTo").onchange=renderRep;
document.querySelector("#mRep").addEventListener("click",function(e){var b=e.target.closest("[data-rq]");if(b)repRange(+b.dataset.rq)});

/* ---------- receipt ---------- */
function qrSvg(t){try{var q=qrcode(0,"M");q.addData(String(t));q.make();return q.createSvgTag({cellSize:3,margin:0,scalable:true})}catch(e){return""}}
function fiscalBlock(inv){var e=inv.etims;
  if(e&&(e.qrText||inv.qrText)){var t=e.qrText||inv.qrText,svg=qrSvg(t);
    return"<hr><p><b>KRA eTIMS</b></p>"+(svg?'<div style="width:38mm;margin:4px auto">'+svg+"</div>":"")+(e.controlUnitNo?"<p>Control Unit: "+esc(e.controlUnitNo)+"</p>":"")+(e.invoiceNo?"<p>Fiscal Inv No: "+esc(e.invoiceNo)+"</p>":"")+(e.scuDate?"<p>SCU Date: "+esc(e.scuDate)+"</p>":"")+(e.receiptSignature?'<p style="word-break:break-all">Signature: '+esc(e.receiptSignature)+"</p>":"")+"<p>Scan to verify with KRA</p>"}
  return"<hr><p>eTIMS QR pending - reprint from Today's sales in a minute</p>"}
function printReceipt(inv){var fresh=(D.invoices||[]).filter(function(i){return i&&String(i.id)===String(inv.id)})[0];if(fresh)inv=fresh;var o=D.orgInfo||{},c=cfg(),p=inv.pos||{},cn=cur();
  var rows=(inv.items||[]).map(function(l){return'<tr><td colspan="2">'+esc(l.desc)+'</td></tr><tr><td>'+l.qty+" x "+money(l.price)+(l.discount?" (-"+l.discount+"%)":"")+'</td><td class="r">'+money(l.totalWithVat)+"</td></tr>"}).join("");
  var tend=(p.tenders||[]).map(function(t){return'<tr><td>'+esc(t.m)+'</td><td class="r">'+money(t.a)+"</td></tr>"}).join("");
  var html='<html><head><title>'+esc(inv.invoiceNumber)+'</title><style>body{font:12px monospace;width:72mm;margin:0 auto;padding:4mm}table{width:100%;border-collapse:collapse}td{padding:1px 0}.r{text-align:right}h3,p{text-align:center;margin:2px 0}hr{border:0;border-top:1px dashed #000}</style></head><body><h3>'+esc(o.name||S.companyName)+'</h3><p>'+esc([o.address,o.phone,o.email].filter(Boolean).join(" · "))+'</p>'+(o.kraPin||o.pin?'<p>PIN: '+esc(o.kraPin||o.pin)+'</p>':"")+'<hr><p>'+esc(inv.invoiceNumber)+'</p><p>'+new Date(p.at||Date.now()).toLocaleString()+'</p><p>Cashier: '+esc(p.cashier||"")+' · '+esc(p.till||"")+'</p><p>Customer: '+esc(inv.customer)+'</p><hr><table>'+rows+'</table><hr><table><tr><td>Discount</td><td class="r">'+money(inv.discount)+'</td></tr><tr><td>VAT</td><td class="r">'+money(inv.vat)+'</td></tr><tr><td><b>TOTAL '+cn+'</b></td><td class="r"><b>'+money(inv.totalKES)+'</b></td></tr></table><hr><table>'+tend+'<tr><td>Change</td><td class="r">'+money(p.change)+'</td></tr></table>'+fiscalBlock(inv)+'<hr><p>'+esc(c.foot)+'</p></body></html>';
  var f=document.createElement("iframe");f.style.cssText="position:fixed;right:0;bottom:0;width:0;height:0;border:0";document.body.appendChild(f);f.contentDocument.open();f.contentDocument.write(html);f.contentDocument.close();
  setTimeout(function(){f.contentWindow.focus();f.contentWindow.print();setTimeout(function(){f.remove()},2000)},250)}

/* ---------- dashboard (left sidebar > Dashboard) ---------- */
var dq="",dfilter="all";
var BKURL=(window.ACACIA_BOOKS_URL||"https://acacia-books.vercel.app/").replace(/\/?$/,"/");
/* Other Acacia apps shown on the Dashboard. Override with window.ACACIA_APPS=[{n:"Name",i:"emoji",u:"https://..."}] in config.js */
function appList(){return Array.isArray(window.ACACIA_APPS)&&window.ACACIA_APPS.length?window.ACACIA_APPS:[
  {n:"Acacia Books",i:"📚",u:BKURL,s:"Accounts & reports"},
  {n:"Inventory",i:"📦",u:"https://inventory-navy-zeta.vercel.app/",s:"Stock balancing"},
  {n:"Sales",i:"💼",u:"https://sales-xi-cyan.vercel.app/#revenue",s:"Sales & distribution"},
  {n:"Expenses",i:"💳",u:"https://expenses-jade-xi.vercel.app/",s:"Expense & ledger"},
  {n:"CRM",i:"🤝",u:"https://acacia-crm.vercel.app/?from=books#dashboard",s:"Customers & engagement"},
  {n:"Mail",i:"✉️",u:"https://acacia-mail.vercel.app/",s:"Secure mail"},
  {n:"Payroll",i:"👥",u:"https://payroll-gamma.vercel.app/",s:"Payroll & compensation"},
  {n:"Projects",i:"🗂️",u:"https://project-hub-gamma-woad.vercel.app/",s:"Project hub"},
  {n:"Plans",i:"📋",u:"https://plans-psi-ten.vercel.app/",s:"Plans"}]}
function setView(v){closeMods();v=v==="sell"?"sell":"dash";$("app").classList.toggle("v-dash",v==="dash");$("bDash").classList.toggle("on",v==="dash");$("bSell").classList.toggle("on",v==="sell");lss("pos_view",v);if(v==="dash")renderDash()}
function dashStock(){var pen=pending(),m={},keys=[];
  Object.keys(D.inv||{}).forEach(function(w){D.inv[w].forEach(function(it){if(!it||it.active===false||!it.name)return;var k=low(it.sku)||low(it.name);if(!(k in m)){m[k]=0;keys.push(k)}m[k]+=(Number(it.qty)||0)});});
  var out=0,lw=0;keys.forEach(function(k){var h=m[k]-(pen[k]||0);if(h<=0)out++;else if(h<=5)lw++});
  return{n:keys.length,out:out,low:lw}}
/* ---------- dashboard (same look as Acacia CRM) ---------- */
var DZ=(function(){
  var P={key:"today",from:"",to:""},EARLY="";
  var num=function(v){var n=parseFloat(v);return isNaN(n)?0:n};
  var iso=function(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
  var kfmt=function(n){n=num(n);var a=Math.abs(n);if(a>=1e6)return(n/1e6).toFixed(1).replace(/\.0$/,"")+"M";if(a>=1e3)return(n/1e3).toFixed(1).replace(/\.0$/,"")+"K";return String(Math.round(n))};
  var E=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
  var inR=function(d,a,b){d=String(d||"").slice(0,10);return!!d&&d>=a&&d<=b};
  var pct=function(a,b){if(!b)return a?100:null;return Math.round((a-b)/b*100)};
  var sum=function(a,f){return a.reduce(function(s,x){return s+num(f(x))},0)};
  var PERIODS = [['fy', 'This financial year'], ['lfy', 'Last financial year'], ['ytd', 'Year to date'], ['month', 'This month'], ['lmonth', 'Last month'], ['qtr', 'This quarter'], ['lqtr', 'Last quarter'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months'], ['week', 'This week'], ['today', 'Today'], ['all', 'All time'], ['custom', 'Custom range...']];
  function pLabel(k) { for (var i = 0; i < PERIODS.length; i++) if (PERIODS[i][0] === k) return PERIODS[i][1]; return 'Last 30 days'; }
  /* first month of the financial year: a settings value (1-12 or a month name) if present, otherwise October */
  function fyMonth() {
    var o = null; try { o = null; } catch (e) {} o = o || {};
    var v = (typeof window !== 'undefined' && window.ACX_FISCAL_START_MONTH) || o.fiscalStartMonth || o.fiscalYear || '';
    var n = parseInt(v, 10); if (n >= 1 && n <= 12) return n - 1;
    var names = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], m = String(v).toLowerCase().match(/jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/);
    return m ? names.indexOf(m[0]) : 9;
  }
  function earliest() {
    var m = '', today = iso(new Date());
    m = EARLY;
    return m || iso(new Date(new Date().getFullYear(), 0, 1));
  }
  function range() {
    var t = new Date(); t.setHours(0, 0, 0, 0); var k = P.key, s, e, fm = fyMonth(), Y = t.getFullYear(), M = t.getMonth();
    if (!PERIODS.some(function (x) { return x[0] === k; })) k = P.key = 'today';
    var fyS = new Date(M >= fm ? Y : Y - 1, fm, 1), fyE = function (st) { return new Date(st.getFullYear() + 1, st.getMonth(), 0); };
    if (k === 'custom' && P.from && P.to && P.from <= P.to) { s = new Date(P.from + 'T00:00:00'); e = new Date(P.to + 'T00:00:00'); }
    else if (k === 'fy') { s = fyS; e = fyE(fyS); }
    else if (k === 'lfy') { s = new Date(fyS.getFullYear() - 1, fm, 1); e = fyE(s); }
    else if (k === 'ytd') { s = fyS; e = new Date(t); }
    else if (k === 'month') { s = new Date(Y, M, 1); e = new Date(Y, M + 1, 0); }
    else if (k === 'lmonth') { s = new Date(Y, M - 1, 1); e = new Date(Y, M, 0); }
    else if (k === 'qtr' || k === 'lqtr') { var qs = new Date(Y, M - ((M - fm + 12) % 12 % 3), 1); if (k === 'lqtr') qs = new Date(qs.getFullYear(), qs.getMonth() - 3, 1); s = qs; e = new Date(qs.getFullYear(), qs.getMonth() + 3, 0); }
    else if (k === 'week') { var dow = (t.getDay() + 6) % 7; s = new Date(Y, M, t.getDate() - dow); e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6); }
    else if (k === 'today') { s = new Date(t); e = new Date(t); }
    else if (k === 'all') { s = new Date(earliest() + 'T00:00:00'); e = new Date(t); }
    else if (k === '365') { s = new Date(Y - 1, M, t.getDate() + 1); e = new Date(t); }
    else { var d = k === '90' ? 90 : 30; s = new Date(t); s.setDate(t.getDate() - d + 1); e = new Date(t); }
    var n = Math.round((e - s) / 864e5) + 1, pe = new Date(s); pe.setDate(s.getDate() - 1); var ps = new Date(pe); ps.setDate(pe.getDate() - n + 1);
    return { s: iso(s), e: iso(e), ps: iso(ps), pe: iso(pe), n: n, sd: s, psd: ps, key: k };
  }

  function series(items,from,n,B){var a=new Array(B).fill(0),span=n/B;
    items.forEach(function(it){var d=String(it.date||"").slice(0,10);if(!d)return;var k=Math.round((new Date(d+"T00:00:00")-from)/864e5);if(k<0||k>=n)return;
      var b=n===1?Math.min(B-1,Math.floor(it.hour/2)):Math.min(B-1,Math.floor(k/span));a[b]+=it.v});return a.map(function(v){return Math.max(0,v)})}
  var ffmt = function(n){ return Math.round(num(n)).toLocaleString("en-US"); };
  function smooth(p){var d="M"+p[0][0].toFixed(1)+","+p[0][1].toFixed(1);for(var i=1;i<p.length;i++){var cx=(p[i-1][0]+p[i][0])/2;d+=" C"+cx.toFixed(1)+","+p[i-1][1].toFixed(1)+" "+cx.toFixed(1)+","+p[i][1].toFixed(1)+" "+p[i][0].toFixed(1)+","+p[i][1].toFixed(1)}return d}
  function spark(items,R,color){var B=R.n===1?12:Math.max(2,Math.min(10,R.n)),a=series(items,R.sd,R.n,B),mx=Math.max.apply(null,a.concat([1]));
    var p=a.map(function(v,i){return[i*100/(B-1),28-v/mx*24]});
    return'<svg class="dz-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path d="'+smooth(p)+'" fill="none" stroke="'+color+'" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg>'}
  function chip(a,b){var p=pct(a,b);if(p===null)return'<span class="dz-chip flat"><i class="dz-i">–</i> 0%</span>';
    return'<span class="dz-chip '+(p<0?"down":"up")+'"><i class="dz-i">'+(p<0?"▼":"▲")+'</i> '+(p>0?"+":"")+p+"%</span>"}
  function chart(items,R){var n=R.n,B=n===1?12:Math.max(2,Math.min(12,n)),span=n/B;
    var cu=series(items,R.sd,n,B),pv=series(items,R.psd,n,B);
    var raw=Math.max.apply(null,cu.concat(pv,[1])),step=Math.pow(10,Math.floor(Math.log10(raw/4||1))),mx=Math.ceil(raw/4/step)*step*4;
    var W=640,H=250,L=48,Bm=28,T=14,RR=14,pw=W-L-RR,ph=H-Bm-T,g="",lab="",hit="";
    for(var t=0;t<=4;t++){var y=T+ph-ph*t/4;g+='<line x1="'+L+'" x2="'+(W-RR)+'" y1="'+y+'" y2="'+y+'" class="dz-gl"/><text x="'+(L-8)+'" y="'+(y+4)+'" text-anchor="end" class="dz-ax">'+kfmt(mx*t/4)+"</text>"}
    var X=function(i){return L+i*pw/(B-1)},Y=function(v){return T+ph-ph*v/mx};
    var pc=cu.map(function(v,i){return[X(i),Y(v)]}),pp=pv.map(function(v,i){return[X(i),Y(v)]}),every=Math.ceil(B/6);
    for(var i=0;i<B;i++){var l;
      if(n===1)l=String(i*2).padStart(2,"0")+":00";
      else{var d0=new Date(R.sd);d0.setDate(d0.getDate()+Math.floor(i*span));l=n<=62?d0.toLocaleDateString("en-GB",{day:"numeric",month:"short"}):d0.toLocaleDateString("en-GB",{month:"short"})}
      if(i%every===0)lab+='<text x="'+X(i)+'" y="'+(H-8)+'" text-anchor="middle" class="dz-ax">'+l+"</text>";
      hit+='<circle cx="'+pc[i][0].toFixed(1)+'" cy="'+pc[i][1].toFixed(1)+'" r="11" fill="transparent"><title>'+l+": "+cur()+" "+ffmt(cu[i])+"</title></circle>"}
    var last=pc[B-1],base=T+ph,curve=smooth(pc);
    return'<svg viewBox="0 0 '+W+" "+H+'" class="dz-chart" role="img" aria-label="Sales, this period against the previous one"><defs><linearGradient id="dzg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f135" stop-opacity=".7"/><stop offset="1" stop-color="#c8f135" stop-opacity="0"/></linearGradient></defs>'+g+lab+
      '<path d="'+smooth(pp)+'" fill="none" class="dz-prev" stroke-width="2" stroke-dasharray="5 5" stroke-linecap="round"/>'+
      '<path d="'+curve+" L"+last[0].toFixed(1)+","+base+" L"+pc[0][0].toFixed(1)+","+base+' Z" fill="url(#dzg)"/>'+
      '<path d="'+curve+'" fill="none" class="dz-cur" stroke-width="2.6" stroke-linecap="round"/>'+
      '<circle cx="'+last[0].toFixed(1)+'" cy="'+last[1].toFixed(1)+'" r="6" fill="#c8f135" class="dz-dot" stroke-width="2.5"/>'+hit+"</svg>"}
  function rb(go){return'data-go="'+go+'" role="button" tabindex="0" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();this.click()}"'}
  function card(title,sub,link,body,cls){return'<section class="dz-card '+(cls||"")+'"><div class="dz-ch"><div><h3>'+title+"</h3>"+(sub?"<p>"+sub+"</p>":"")+"</div>"+(link?'<button type="button" class="dz-go" aria-label="'+link[1]+'" title="'+link[1]+'" data-go="'+link[0]+'"><i class="dz-i">↗</i></button>':"")+"</div>"+body+"</section>"}
  var cur=function(){return CURX()};var CURX=function(){return"KES"};
  function css(){if(document.getElementById("dzStyle"))return;
    var l=document.createElement("link");l.id="dzFonts";l.rel="stylesheet";l.href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Instrument+Serif:ital@1&display=swap";document.head.appendChild(l);
    var s=document.createElement("style");s.id="dzStyle";s.textContent=":root{--dz-lime:#c8f135;--dz-lime2:#b4e61d;--dz-ink:#111312;--dz-mut:#6d716a;--dz-card:#fff;--dz-bd:#e6e6e1;--dz-bg:#f3f3f0;--dz-chip:#f1f1ed}\nhtml[data-theme=dark]{--dz-ink:#f1f3ec;--dz-mut:#9ba293;--dz-card:#1b2520;--dz-bd:#2c3a33;--dz-bg:#121b17;--dz-chip:#26332c}\n#dash:has(.dz){background:var(--dz-bg)}\n.dz{font-family:Inter,system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif;color:var(--dz-ink);max-width:1500px;margin:0 auto}.dz *{box-sizing:border-box}.dz h1,.dz h2,.dz h3,.dz p,.dz b,.dz small,.dz span,.dz button,.dz input,.dz div{font-family:inherit}.dz button{cursor:pointer}.dz-head h1 em{font-family:\"Instrument Serif\",Georgia,serif}\n.dz-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin:4px 0 22px}\n.dz-eye{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--dz-mut);margin-bottom:10px}.dz-eye i{width:7px;height:7px;border-radius:50%;background:#2fb344;box-shadow:0 0 0 3px rgba(47,179,68,.2)}\n.dz-head h1{margin:0;font-size:clamp(30px,4.2vw,46px);font-weight:600;letter-spacing:-.035em;line-height:1.05}.dz-head h1 em{font-family:\"Instrument Serif\",Georgia,serif;font-style:italic;font-weight:400;letter-spacing:-.01em;font-size:1.08em}\n.dz-head p{margin:10px 0 0;font-size:14px;color:var(--dz-mut)}\n.dz-hr{display:flex;align-items:center;gap:10px;flex-wrap:wrap}\n.dz-range{display:flex;align-items:center;gap:2px}.dz-range button{border:0;background:transparent;color:var(--dz-mut);font-size:12.5px;font-weight:600;padding:8px 13px;border-radius:999px;transition:background .15s,color .15s}.dz-range button:hover{color:var(--dz-ink)}.dz-range button.on{background:var(--dz-ink);color:var(--dz-card)}\n.dz-btn{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--dz-bd);background:var(--dz-card);color:var(--dz-ink);font-size:13px;font-weight:600;padding:10px 16px;border-radius:999px;transition:filter .15s,transform .15s}.dz-btn:hover{filter:brightness(.97)}.dz-btn.lime{background:var(--dz-lime);border-color:var(--dz-lime);color:#111312}.dz-btn.lime:hover{background:var(--dz-lime2);filter:none}\n.dz-sel{border:1px solid var(--dz-bd);background:var(--dz-card);color:var(--dz-ink);font-size:13px;font-weight:600;padding:9px 34px 9px 14px;border-radius:999px;cursor:pointer;max-width:100%}.dz-dates{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--dz-mut);margin-left:8px}.dz-dates input{padding:7px 10px;border:1px solid var(--dz-bd);border-radius:10px;background:var(--dz-card);color:var(--dz-ink)}\n.dz-cust{display:flex;gap:8px;align-items:center;margin:-10px 0 18px;font-size:13px;color:var(--dz-mut)}.dz-cust input{padding:7px 10px;border:1px solid var(--dz-bd);border-radius:10px;background:var(--dz-card);color:var(--dz-ink)}\n.dz-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}\n.dz-kpi,.dz-card{background:var(--dz-card);border:1px solid var(--dz-bd);border-radius:24px;min-width:0}\n.dz-kpi{position:relative;overflow:hidden;padding:18px 20px 16px;min-height:170px;display:flex;flex-direction:column}\n.dz-kpi.lime{background:linear-gradient(150deg,#d9fa56,#bdea22);border-color:transparent;color:#111312}\n.dz-kh{display:flex;align-items:center;gap:10px}.dz-ic{width:34px;height:34px;border-radius:50%;background:var(--dz-chip);display:inline-flex;align-items:center;justify-content:center;font-size:14px;flex:none}.dz-kpi.lime .dz-ic{background:#111312;color:var(--dz-lime)}\n.dz-kl{font-size:13px;font-weight:500;color:var(--dz-mut);flex:1}.dz-kpi.lime .dz-kl{color:rgba(17,19,18,.7)}\n.dz-go{width:30px;height:30px;border-radius:50%;border:0;background:var(--dz-chip);color:var(--dz-ink);display:inline-flex;align-items:center;justify-content:center;font-size:12px;flex:none;transition:transform .15s}.dz-go i{transform:none}.dz-go:hover{transform:scale(1.08)}.dz-kpi.lime .dz-go{background:rgba(17,19,18,.1);color:#111312}\n.dz-kv{font-size:clamp(21px,2vw,29px);font-weight:700;letter-spacing:-.035em;margin:18px 0 10px;line-height:1.05;position:relative;z-index:1}.dz-cu{font-size:.46em;font-weight:600;letter-spacing:0;margin-right:5px;opacity:.65;vertical-align:.5em}\n.dz-kf{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:auto;position:relative;z-index:1}.dz-kf small{font-size:12px;color:var(--dz-mut)}.dz-kpi.lime .dz-kf small{color:rgba(17,19,18,.65)}.dz-kf small .dz-cu{font-size:1em;vertical-align:0;margin-right:3px}\n.dz-spark{position:absolute;right:18px;top:60px;width:30%;height:34px;opacity:.28;pointer-events:none;z-index:0}\n.dz-chip{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;white-space:nowrap}.dz-chip.up{background:#e3f6c5;color:#2c6b0f}.dz-chip.down{background:#fde5e2;color:#b4301f}.dz-chip.flat{background:var(--dz-chip);color:var(--dz-mut)}.dz-kpi.lime .dz-chip{background:rgba(17,19,18,.12);color:#111312}\nhtml[data-theme=dark] .dz-chip.up{background:#26401a;color:#b6ea85}html[data-theme=dark] .dz-chip.down{background:#4a2420;color:#f1a79c}\n.dz-g{display:grid;gap:16px;margin-top:16px}.dz-g.a{grid-template-columns:2fr 1fr}.dz-g.b{grid-template-columns:repeat(3,1fr)}.dz-g.c{grid-template-columns:1.2fr 1fr}\n.dz-card{padding:20px 22px}.dz-ch{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:14px}.dz-ch h3{margin:0;font-size:16px;font-weight:600;letter-spacing:-.01em}.dz-ch p{margin:5px 0 0;font-size:12.5px;color:var(--dz-mut);display:flex;align-items:center;gap:8px;flex-wrap:wrap}\n.dz-big{font-size:22px;font-weight:700;letter-spacing:-.03em;color:var(--dz-ink)}.dz-big .dz-cu{font-size:.55em}\n.dz-key{display:inline-flex;align-items:center;gap:6px;font-size:12px;margin-left:6px}.dz-key i{width:14px;height:3px;border-radius:2px;background:var(--dz-ink);display:inline-block;margin-left:8px}.dz-key i:first-child{margin-left:0}.dz-key i.prev{background:repeating-linear-gradient(90deg,#b9bcb3 0 4px,transparent 4px 8px)}\n.dz-chart{width:100%;height:auto;display:block}.dz-gl{stroke:var(--dz-bd)}.dz-ax{font-size:10.5px;fill:var(--dz-mut);font-family:Inter,system-ui,sans-serif}.dz-cur{stroke:var(--dz-ink)}.dz-prev{stroke:#b9bcb3}.dz-dot{stroke:var(--dz-ink)}\n.dz-card.dark{background:#111413;border-color:#111413;color:#f4f5ef}.dz-card.dark .dz-ch p{color:#9da398}.dz-card.dark .dz-go{background:rgba(255,255,255,.12);color:#fff}\nhtml[data-theme=dark] .dz-card.dark{background:#0b100e;border-color:#2c3a33}\n.dz-stg{display:flex;flex-direction:column;gap:14px}.dz-st{display:flex;justify-content:space-between;align-items:baseline;font-size:13px;margin-bottom:6px;color:#c9cdc2}.dz-st b{color:#fff;font-size:14px;font-weight:600}.dz-st small{font-weight:400;font-size:11.5px;color:#9da398;margin-left:8px}\n.dz-bar{height:8px;border-radius:99px;background:rgba(255,255,255,.1);overflow:hidden}.dz-bar i{display:block;height:100%;border-radius:99px;background:var(--dz-lime)}.dz-bar.sm{height:6px;margin-top:7px;background:var(--dz-chip)}.dz-bar.sm i{background:var(--dz-ink)}\n.dz-conv{display:flex;align-items:baseline;gap:10px;margin-top:20px;padding-top:16px;border-top:1px solid rgba(255,255,255,.12);font-size:13px;color:#c9cdc2}.dz-conv b{font-size:24px;font-weight:700;color:var(--dz-lime);letter-spacing:-.03em}.dz-conv small{margin-left:auto;font-size:12px;color:#9da398}\n.dz-row{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid var(--dz-bd);min-width:0}.dz-ch+.dz-row{border-top:0;padding-top:0}.dz-row[role=button]{cursor:pointer;border-radius:10px}.dz-row[role=button]:hover{background:var(--dz-chip)}\n.dz-ri{width:36px;height:36px;border-radius:50%;background:var(--dz-chip);display:inline-flex;align-items:center;justify-content:center;font-size:14px;flex:none}\n.dz-rm{flex:1;min-width:0}.dz-rm b{display:block;font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dz-rm small{display:block;font-size:12px;color:var(--dz-mut);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.dz-rr{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none}.dz-rr b{font-size:13px;font-weight:700}\n.dz-date{width:44px;height:44px;border-radius:12px;background:var(--dz-chip);text-align:center;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1}.dz-date small{font-size:10px;font-weight:600;color:var(--dz-mut);text-transform:uppercase;letter-spacing:.05em}.dz-date b{font-size:17px;font-weight:700}\n.dz-av{width:38px;height:38px;border-radius:50%;background:var(--dz-lime);color:#111312;font-size:13px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex:none}\n.dz-tag,.dz-card .dx-pill{font-size:11.5px;padding:3px 10px;border-radius:999px;font-weight:600;white-space:nowrap}.dz-tag{background:#e3f6c5;color:#2c6b0f}.dz-tag.kCall,.dz-tag.kEmail,.dz-tag.soon{background:#e3f0fd;color:#1565c0}.dz-tag.kTask{background:#fff1d6;color:#9a5b00}.dz-tag.over{background:#fde5e2;color:#b4301f}.dz-tag.today{background:#fff1d6;color:#9a5b00}\n.dz-card .dx-pill.p{background:#fff1d6;color:#9a5b00}.dz-card .dx-pill.n{background:#efe4f8;color:#7b3fa0}.dz-card .dx-pill.q{background:#e3f0fd;color:#1565c0}.dz-card .dx-pill.w{background:#e3f6c5;color:#2c6b0f}.dz-card .dx-pill.l{background:#fde5e2;color:#b4301f}\nhtml[data-theme=dark] .dz-tag,html[data-theme=dark] .dz-card .dx-pill{filter:brightness(.92)}\n.dz-empty{color:var(--dz-mut);font-size:13px;padding:10px 0}\n.dz-ai{display:flex;align-items:center;gap:16px}.dz-ai>div{flex:1;min-width:0}.dz-ai h3{margin:0 0 6px;font-size:18px;font-weight:600;letter-spacing:-.02em}.dz-ai p{margin:0;font-size:13px;line-height:1.5;color:var(--dz-mut)}.dz-bot{width:56px;height:56px;border-radius:18px;background:var(--dz-ink);color:var(--dz-lime);font-size:22px;display:flex;align-items:center;justify-content:center;flex:none}\n.dz :focus-visible{outline:2px solid var(--dz-ink);outline-offset:2px}html[data-theme=dark] .dz :focus-visible{outline-color:var(--dz-lime)}\n@media(max-width:1180px){.dz-kpis{grid-template-columns:repeat(2,1fr)}.dz-g.b{grid-template-columns:1fr 1fr}.dz-g.b>:last-child{grid-column:1/-1}}\n@media(max-width:1000px){.dz-g.a,.dz-g.c{grid-template-columns:1fr}}\n@media(max-width:720px){.dz-kpis,.dz-g.b{grid-template-columns:1fr}.dz-hr{width:100%}.dz-range{width:100%;flex-wrap:wrap;gap:8px}.dz-dates{margin-left:0;flex-wrap:wrap}.dz-card{padding:16px}.dz-ai{flex-wrap:wrap}.dz-btn.lime[onclick^=dxAI]{width:100%;justify-content:center}.dz-spark{position:absolute;right:18px;top:60px;width:30%;height:34px;opacity:.28;pointer-events:none;z-index:0}}\n.dz-i{font-style:normal;font-weight:700;line-height:1}.dz-ic .dz-i{font-size:15px}.dz-chip .dz-i{font-size:9px}.dz-go .dz-i{font-size:14px}.dz-btn .dz-i{font-size:15px}";document.head.appendChild(s)}
  function render(c){css();CURX=c.cur;EARLY=(c.sales||[]).concat(c.refunds||[]).reduce(function(m,i){var d=String(i.date||"").slice(0,10);return d&&(!m||d<m)?d:m},"");
    var R=range(),sales=c.sales.map(function(i){return{date:i.date,hour:parseInt(String((i.pos&&i.pos.at)||"").slice(11,13),10)||0,v:num(i.totalKES),inv:i}});
    var inP=sales.filter(function(x){return inR(x.date,R.s,R.e)}),prevP=sales.filter(function(x){return inR(x.date,R.ps,R.pe)});
    var rf=(c.refunds||[]).map(function(r){return{date:r.date,hour:parseInt(String(r.at||"").slice(11,13),10)||0,v:-num(r.amount)}}),rfIn=rf.filter(function(x){return inR(x.date,R.s,R.e)}),rfPrev=rf.filter(function(x){return inR(x.date,R.ps,R.pe)});
    var gIn=sum(inP,function(x){return x.v}),gPrev=sum(prevP,function(x){return x.v}),tIn=gIn+sum(rfIn,function(x){return x.v}),tPrev=gPrev+sum(rfPrev,function(x){return x.v}),all=sales.concat(rf);
    var aIn=inP.length?gIn/inP.length:0,aPrev=prevP.length?gPrev/prevP.length:0;
    var money=function(n){return'<span class="dz-cu">'+E(c.cur())+"</span>"+ffmt(n)};
    var lbR = range(); var label = P.key === 'custom' && P.from && P.to ? 'from ' + P.from + ' to ' + P.to : P.key === 'all' ? 'across all time' : P.key === 'today' ? 'today' : '(' + pLabel(P.key).toLowerCase() + ': ' + lbR.s + ' to ' + lbR.e + ')';
    var first=String(c.name||"").trim().split(/\s+/)[0]||"there",hr=new Date().getHours(),greet=hr<12?"Good morning":hr<17?"Good afternoon":"Good evening";
    var dstr=new Date().toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long"});
    var kpi=function(o){return'<div class="dz-kpi'+(o.lime?" lime":"")+'"><div class="dz-kh"><span class="dz-ic"><i class="dz-i">'+o.icon+'</i></span><span class="dz-kl">'+o.label+'</span><button type="button" class="dz-go" aria-label="Open '+o.label+'" data-go="'+o.go+'"><i class="dz-i">↗</i></button></div><div class="dz-kv">'+o.value+'</div><div class="dz-kf">'+o.chip+"<small>"+o.sub+"</small></div>"+(o.spark||"")+"</div>"};
    var st=c.st;
    var kpis='<div class="dz-kpis">'+
      kpi({lime:1,icon:"$",label:"Sales",go:"sales",value:money(tIn),chip:chip(tIn,tPrev),sub:inP.length+(inP.length===1?" sale":" sales")+(rfIn.length?" · "+rfIn.length+" refund"+(rfIn.length===1?"":"s"):""),spark:spark(all,R,"#111")})+
      kpi({icon:"#",label:"Transactions",go:"sales",value:String(inP.length),chip:chip(inP.length,prevP.length),sub:c.held+" held",spark:spark(sales.map(function(x){return{date:x.date,hour:x.hour,v:1}}),R,"#2f80ed")})+
      kpi({icon:"≈",label:"Avg. transaction",go:"sales",value:money(aIn),chip:chip(aIn,aPrev),sub:"per sale"})+
      kpi({icon:"!",label:"Low stock",go:"sell",value:String(st.low+st.out),chip:st.out?'<span class="dz-chip down"><i class="dz-i">▼</i> '+st.out+" out</span>":'<span class="dz-chip up"><i class="dz-i">✓</i> None out</span>',sub:st.n+" products"})+"</div>";
    var rev=card("Sales",'<b class="dz-big">'+money(tIn)+"</b> "+chip(tIn,tPrev)+' <span class="dz-key"><i class="cur"></i>This period <i class="prev"></i>Previous</span>',["sales","All sales"],chart(all,R),"rev");
    var pm={};inP.forEach(function(x){var i=x.inv,te=(i.pos&&i.pos.tenders)||[];te.forEach(function(t){var a=num(t.a);if(t.m==="Cash")a=Math.max(a-num(i.pos.change),0);if(a>0)pm[t.m]=(pm[t.m]||0)+a})});
    var pk=Object.keys(pm).sort(function(a,b){return pm[b]-pm[a]}).slice(0,5),pmax=Math.max.apply(null,pk.map(function(k){return pm[k]}).concat([1])),ptot=pk.reduce(function(s,k){return s+pm[k]},0);
    var pay=card("Payment methods",pk.length?cur()+" "+ffmt(ptot)+" collected":"Nothing collected yet",["sales","All sales"],
      '<div class="dz-stg">'+(pk.length?pk.map(function(k){return'<div class="dz-sr"><div class="dz-st"><span>'+E(k)+"</span><b>"+Math.round(pm[k]/ptot*100)+"%<small>"+E(c.cur())+" "+ffmt(pm[k])+'</small></b></div><div class="dz-bar"><i style="width:'+Math.max(4,Math.round(pm[k]/pmax*100))+'%"></i></div></div>'}).join(""):'<div class="dz-empty" style="color:#9da398">Payments taken in this period will show here.</div>')+"</div>"+
      '<div class="dz-conv"><span>'+(c.shift?"Cash in drawer":"Shift")+"</span><b>"+(c.shift?ffmt(c.drawer):"Closed")+"</b><small>"+(c.shift?"shift open · "+E(c.cur()):"open a shift to sell")+"</small></div>","dark");
    var recent=inP.slice().sort(function(a,b){return String((b.inv.pos&&b.inv.pos.at)||"").localeCompare(String((a.inv.pos&&a.inv.pos.at)||""))}).slice(0,5);
    var ra=card("Recent sales","Latest receipts",["sales","All sales"],recent.length?recent.map(function(x){var i=x.inv,at=String((i.pos&&i.pos.at)||"");
      return'<div class="dz-row" '+rb("sales")+'><span class="dz-av">'+E(String(i.invoiceNumber||"#").slice(-2))+'</span><div class="dz-rm"><b>'+E(i.invoiceNumber)+"</b><small>"+E(at.slice(11,16))+(x.date!==iso(new Date())?" · "+E(x.date):"")+'</small></div><div class="dz-rr"><b>'+E(c.cur())+" "+ffmt(x.v)+"</b></div></div>"}).join(""):'<div class="dz-empty">No sales in this period yet.</div>');
    var units={};inP.forEach(function(x){(x.inv.items||[]).forEach(function(l){var n=l.name||l.description||"Item";units[n]=(units[n]||0)+num(l.qty)})});
    var tops=Object.keys(units).sort(function(a,b){return units[b]-units[a]}).slice(0,5),tmax=Math.max.apply(null,tops.map(function(k){return units[k]}).concat([1]));
    var ta=card("Top products","By units sold",["sell","Start selling"],tops.length?tops.map(function(k){return'<div class="dz-row"><span class="dz-av">'+E(k.trim().slice(0,2).toUpperCase())+'</span><div class="dz-rm"><b>'+E(k)+'</b><div class="dz-bar sm"><i style="width:'+Math.round(units[k]/tmax*100)+'%"></i></div></div><div class="dz-rr"><b>'+units[k]+"</b><small>sold</small></div></div>"}).join(""):'<div class="dz-empty">No items sold in this period.</div>');
    var la=card("Low-stock alerts","Five or fewer left",["sell","Start selling"],c.low.length?c.low.map(function(x){var z=x.have<=0;
      return'<div class="dz-row" '+rb("sell")+'><div class="dz-rm"><b>'+E(x.it.name)+"</b><small>"+E(c.cur())+" "+ffmt(x.price)+'</small></div><span class="dz-tag '+(z?"over":"today")+'">'+(z?"Out of stock":x.have+" left")+"</span></div>"}).join(""):'<div class="dz-empty">Every product is well stocked.</div>');
    var sc=card("Shift and till",E(c.till)+" · "+(c.queue?c.queue+" waiting to upload":(c.online?"Online":"Offline")),null,
      '<div class="dz-row"><div class="dz-rm"><b>Shift '+(c.shift?"open":"closed")+"</b><small>"+(c.shift?"Cash expected in drawer: "+E(c.cur())+" "+E(c.drawerTxt):"Open a shift to start selling.")+'</small></div><button type="button" class="dz-btn" style="padding:8px 14px;font-size:12px" data-go="shift">'+(c.shift?"View shift":"Open shift")+"</button></div>"+
      '<div class="dz-row"><div class="dz-rm"><b>Held sales</b></div><div class="dz-rr"><b>'+c.held+"</b></div></div>");
    var qa=card("Quick actions","Jump straight to the job",null,[["sell","Start selling"],["held","Held sales"],["sales","Today\u2019s sales"],["shift","Shift"]].map(function(o){return'<div class="dz-row" '+rb(o[0])+'><div class="dz-rm"><b>'+o[1]+'</b></div><span class="dz-go"><i class="dz-i">↗</i></span></div>'}).join(""));
    var pr = range();
    var pills = '<select class="dz-sel" id="dzSel" aria-label="Period" onchange="DZ.p(this.value)">' + PERIODS.map(function (x) { return '<option value="' + x[0] + '"' + (P.key === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>' +
      '<span class="dz-dates"><input type="date" id="dzFrom" aria-label="From date" value="' + pr.s + '" onchange="DZ.c()"><span>to</span><input type="date" id="dzTo" aria-label="To date" value="' + pr.e + '" onchange="DZ.c()"></span>';
    return'<div class="dz"><div class="dz-head"><div class="dz-hl"><div class="dz-eye"><i></i>'+E(dstr)+" · "+E(c.till)+'</div><h1>'+greet+", <em>"+E(first)+"</em></h1><p>Here\u2019s how sales are moving at "+E(c.company)+" "+label+'.</p></div>'+
      '<div class="dz-hr"><div class="dz-range" role="group" aria-label="Period">'+pills+'</div><button type="button" class="dz-btn" data-go="held">Held sales</button><button type="button" class="dz-btn lime" data-go="sell"><i class="dz-i">+</i> Start selling</button></div></div>'+kpis+
      '<div class="dz-g a">'+rev+pay+'</div><div class="dz-g b">'+ra+ta+la+'</div><div class="dz-g c">'+sc+qa+"</div></div>"}
  return{render:render,p:function(k){if(k==='custom'){var r=range();P.from=r.s;P.to=r.e}else{P.from=P.to=''}P.key=k;renderDash()},c:function(){var f=(document.getElementById('dzFrom')||{}).value||'',t=(document.getElementById('dzTo')||{}).value||'';if(f&&t&&f<=t){P.key='custom';P.from=f;P.to=t;renderDash()}}}})();
window.DZ=DZ;
function dashKpi(){var sh=myShift(),c=cfg(),st=dashStock();
  var drawer=sh?shiftExpected(sh):0;
  var t0=term;term="";var all=catalogue();term=t0;
  var lowL=all.filter(function(x){return x.have<=5}).sort(function(a,b){return a.have-b.have}).slice(0,5);
  $("dKpi").innerHTML=DZ.render({sales:(D.invoices||[]).filter(function(i){return i&&i.source==="POS"}),refunds:D.posRefunds||[],st:st,held:lsg("pos_held",[]).length,queue:lsg("pos_queue",[]).length,online:navigator.onLine,
    shift:!!sh,drawer:drawer,drawerTxt:money(drawer),till:c.till,name:S.name,company:(D.orgInfo&&D.orgInfo.name)||S.companyName,cur:cur,low:lowL})}
function dashProds(){var t0=term;term=dq;var all=catalogue();term=t0;
  if(dfilter==="low")all=all.filter(function(x){return x.have>0&&x.have<=5});else if(dfilter==="out")all=all.filter(function(x){return x.have<=0});
  var list=all.slice(0,60);
  $("dCount").textContent=all.length>list.length?"Showing "+list.length+" of "+all.length+" products":all.length+(all.length===1?" product":" products");
  $("dProds").innerHTML=list.length?list.map(function(x,i){var it=x.it,im=itemImg(it),
      tag=x.have<=0?'<span class="st out">Out of stock</span>':x.have<=5?'<span class="st low">Only '+x.have+' left</span>':'<span class="st ok">'+x.have+' in stock</span>';
    return'<button type="button" class="dp" data-i="'+i+'"><div class="im">'+(im?'<img loading="lazy" alt="" src="'+esc(im)+'">':'<span class="ini">'+esc(initials(it.name))+'</span>')+'</div><div class="bd"><span class="n">'+esc(it.name)+'</span><span class="pr">'+pfmt(x.price)+'</span>'+tag+'</div></button>'}).join(""):'<div class="empty">No products found.</div>';
  dashProds.list=list;
  document.querySelectorAll("#dChips button").forEach(function(b){b.classList.toggle("on",b.dataset.f===dfilter)})}
function renderDash(){var d=$("dash");if(!S||!d||!$("dKpi")||!$("app").classList.contains("v-dash"))return;
  try{dashKpi()}catch(e){}}
(function(){var d=$("dash");if(!d)return;
  d.innerHTML='<div id="dKpi"></div>'
  var go={sell:function(){setView("sell")},shift:function(){$("bShift").click()},held:function(){$("bHeld").click()},sales:function(){$("bToday").click()},pref:function(){$("bPref").click()},set:function(){$("bSet").click()}};
  d.addEventListener("click",function(e){
    var g=e.target.closest("[data-go]");if(g){var f=go[g.dataset.go];if(f)f();return}
    var c=e.target.closest("#dChips button");if(c){dfilter=c.dataset.f;dashProds();return}
    var p=e.target.closest(".dp");if(p){var x=(dashProds.list||[])[+p.dataset.i];if(x){var n0=cart.length,q0=cart.reduce(function(s,l){return s+l.qty},0);addToCart(x);if(cart.reduce(function(s,l){return s+l.qty},0)>q0)toast("Added "+x.it.name+" to the sale");dashKpi()}}});
  $("bDash").onclick=function(){setView("dash")};$("bSell").onclick=function(){setView("sell")};
  setView(lsg("pos_view","dash"));
})();

/* ---------- settings ---------- */
$("bPref").onclick=function(){open_("mPref");if(window.AcaciaAppearance)window.AcaciaAppearance.mount()};
$("bSet").onclick=function(){var c=cfg(),w=whList();$("sTill").value=c.till;$("sWh").innerHTML='<option value="">All</option>'+w.map(function(x){return"<option>"+esc(x)+"</option>"}).join("");$("sWh").value=c.wh;$("sWalk").value=c.walk;$("sDays").value=c.days;$("sNeg").value=c.neg?"1":"0";$("sFoot").value=c.foot;
  var b=bankNames();$("sMap").innerHTML=b.length?METHODS.map(function(m){return'<div class="row"><label>'+m+'</label><select data-m="'+m+'"><option value="">— pick fund —</option>'+b.map(function(x){return'<option'+(c.map[m]===x.n?" selected":"")+">"+esc(x.n)+"</option>"}).join("")+"</select></div>"}).join(""):'<p class="warn">No funds found. Add a fund in Acacia Books first.</p>';open_("mSet")};
$("sSave").onclick=async function(){var map={};document.querySelectorAll("#sMap select").forEach(function(s){if(s.value)map[s.dataset.m]=s.value});
  lss("pos_local",{till:$("sTill").value.trim()||"T1",wh:$("sWh").value});var n={walk:$("sWalk").value.trim()||"Walk-in Customer",days:parseInt($("sDays").value,10)||0,neg:$("sNeg").value==="1",foot:$("sFoot").value,map:map};
  try{await mutate("posSettings",function(){return n},{});D.posSettings=n}catch(e){toast(e.message);return}close_();fillStatic();render();toast("Settings saved")};
$("bOut").onclick=function(){if(cart.length&&!confirm("Log out and lose the current sale?"))return;localStorage.removeItem("pos_session");location.reload()};
$("lb").onclick=login;$("lp").addEventListener("keydown",function(e){if(e.key==="Enter")login()});
try{var m=sessionStorage.getItem("pos_msg");if(m){$("err").textContent=m;sessionStorage.removeItem("pos_msg")}}catch(e){}
var ss=lsg("pos_session",null);if(ss&&ss.companyId){S=ss;start()}

/* right tools rail: same buttons as Acacia Books. Pages open in Books (set window.ACACIA_BOOKS_URL in config.js to change) */
(function(){var rr=document.getElementById("rrail");if(!rr)return;var BK=(window.ACACIA_BOOKS_URL||"https://acacia-books.vercel.app/").replace(/\/?$/,"/");
try{if(localStorage.getItem("pos_rail_min")==="1"){rr.classList.add("min");document.getElementById("rrTog").setAttribute("aria-expanded","false")}}catch(e){}
document.getElementById("rrTog").onclick=function(){var m=rr.classList.toggle("min");this.setAttribute("aria-expanded",m?"false":"true");try{localStorage.setItem("pos_rail_min",m?"1":"0")}catch(e){}};
rr.querySelectorAll("[data-bk]").forEach(function(b){b.onclick=function(){var u=b.getAttribute("data-bk"),w=window.open(/^https?:/i.test(u)?u:BK+u,"_blank");if(!w)alert("Popup blocked! Please allow pop-ups for this site.")}})})();
})();


/* highlight the sidebar button of the module that is open */
(function(){var $=function(i){return document.getElementById(i)},m={mShift:"bShift",mHeld:"bHeld",mToday:"bToday",mRep:"bRep",mPref:"bPref",mSet:"bSet"};
function sync(){var open=null;Object.keys(m).forEach(function(k){var e=$(k);if(e&&e.classList.contains("on"))open=m[k]});
  Object.keys(m).forEach(function(k){var b=$(m[k]);if(b)b.classList.toggle("on",m[k]===open)});
  var v=document.getElementById("app").classList.contains("v-dash");$("bDash").classList.toggle("on",!open&&v);$("bSell").classList.toggle("on",!open&&!v)}
Object.keys(m).forEach(function(k){var e=$(k);if(e)new MutationObserver(sync).observe(e,{attributes:true,attributeFilter:["class"]})});
})();
/* installable app */
if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
/* install button: appears only when the browser says this app can be installed (Chrome / Edge / Android) */
(function () {
  var dp = null, btn = null;
  function standalone() { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true; }
  function hide() { if (btn && btn.parentNode) btn.parentNode.removeChild(btn); btn = null; }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); dp = e;
    if (standalone() || btn) return;
    try { if (sessionStorage.getItem('acx_install_hidden')) return; } catch (x) {}
    btn = document.createElement('div');
    btn.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483000;display:flex;align-items:center;gap:6px;background:#1e3a8a;color:#fff;border-radius:999px;padding:9px 8px 9px 16px;font:600 13px system-ui,Segoe UI,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.28);cursor:pointer';
    btn.innerHTML = '<span>Install app</span><span data-x="1" style="padding:0 8px;opacity:.85;font-size:16px;line-height:1">&times;</span>';
    btn.addEventListener('click', function (ev) {
      if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-x')) { try { sessionStorage.setItem('acx_install_hidden', '1'); } catch (x) {} hide(); return; }
      if (!dp) return; dp.prompt(); dp.userChoice.then(function () { dp = null; hide(); }, function () {});
    });
    (document.body || document.documentElement).appendChild(btn);
  });
  window.addEventListener('appinstalled', hide);
})();
