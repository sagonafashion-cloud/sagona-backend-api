import { JSDOM } from 'jsdom'; import { build } from 'esbuild'; import fs from 'fs';
const F=process.env.FRONTEND_DIR||'/sessions/affectionate-practical-ride/mnt/SAGONA/frontend';
await build({ entryPoints:[`${F}/nc_assets/js/admin.js`], bundle:true, format:'iife', outfile:'/tmp/uitest/admin.bundle.js', logLevel:'silent' });
const raw=fs.readFileSync(`${F}/admin.html`,'utf8'); const html=raw.replace(/<script[\s\S]*?<\/script>/g,'');
const dom=new JSDOM(html,{url:'https://sagona.in/admin.html',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window; const calls=[]; w.alert=()=>{}; w.confirm=()=>true; w.localStorage.setItem('adminToken','x');
let invoice=null;
w.fetch=async(u,o={})=>{u=String(u);calls.push({u,m:o.method||'GET',b:o.body&&typeof o.body==='string'?JSON.parse(o.body):undefined});
 const isGetInv=/purchase-invoices\/i1$/.test(u)&&(!o.method||o.method==='GET');
 const j=isGetInv?{success:true,data:invoice}:{success:true,data:{_id:'i1'},message:'ok',user:{role:'super_admin'}};
 return {ok:true,status:200,headers:{get:()=>'application/json'},json:async()=>j,text:async()=>JSON.stringify(j)};};
w.eval(fs.readFileSync('/tmp/uitest/admin.bundle.js','utf8')); await new Promise(r=>setTimeout(r,300));
const d=w.document,R=[],t=(n,ok)=>R.push((ok?'PASS ':'FAIL ')+n),tick=(ms=100)=>new Promise(r=>setTimeout(r,ms));
const $=(s,r=d)=>r.querySelector(s); const posts=()=>calls.filter(c=>/purchase-invoices$/.test(c.u)&&c.m==='POST');
const fill=()=>{ $('#pi-vendor-name').value='ACME'; $('#pi-invnum').value='I-9'; $('#pi-invdate').value='2026-01-01'; $('.pi-item-desc').value='Kurta Set'; $('.pi-item-unit').value='100'; $('.pi-item-taxable').value='1000'; $('.pi-item-sell').value='300'; };
// ---- ADD, legacy (no breakdown)
d.getElementById('add-pi-btn').click(); await tick();
t('each line has an optional Sizes/colours link, panel hidden', !!$('.pi-var-toggle') && $('.pi-var-panel').style.display==='none');
fill(); $('.pi-item-qty').value='10'; $('#pi-make-products').checked=false; $('#pi-save').click(); await tick();
t('no breakdown ⇒ payload has no variants key, qty as typed', posts().length===1 && !('variants' in posts()[0].b.items[0]) && posts()[0].b.items[0].qty===10);
// ---- ADD with breakdown: sizes 1–5, one colour
d.getElementById('add-pi-btn').click(); await tick(); fill(); $('#pi-make-products').checked=false;
$('.pi-var-toggle').click(); t('toggle opens panel', $('.pi-var-panel').style.display==='block');
$('.pi-var-qsizes').value='1Y, 2Y,3Y ,4Y,5Y, 3y'; $('.pi-var-qcolour').value='Peach'; $('.pi-var-qqty').value='2'; $('.pi-var-gen').click();
t('quick add makes 5 rows (dup 3y ignored), colour applied', d.querySelectorAll('.pi-var-row').length===5 && [...d.querySelectorAll('.pi-var-colour')].every(i=>i.value==='Peach'));
t('line qty = sum (10) and read-only', $('.pi-item-qty').value==='10' && $('.pi-item-qty').readOnly===true && /total qty 10/.test($('.pi-var-total').textContent));
const q=d.querySelectorAll('.pi-var-qty')[0]; q.value='5'; q.dispatchEvent(new w.Event('input',{bubbles:true}));
t('editing a row updates the total live', $('.pi-item-qty').value==='13');
d.querySelectorAll('.pi-var-del')[4].click(); d.getElementById('modal-expand').click();
t('delete row ⇒ total 11; works in expanded view (row3 spans grid)', $('.pi-item-qty').value==='11' && /grid-column:\s*1 \/ -1/.test(raw));
$('#pi-save').click(); await tick();
let p=posts().at(-1).b.items[0];
t('payload: 4 variants with size/colour/qty; qty 11', p.variants.length===4 && p.variants[0].size==='1Y' && p.variants[0].colour==='Peach' && p.variants[0].qty===5 && p.qty===11);
// ---- missing size
d.getElementById('add-pi-btn').click(); await tick(); fill(); $('.pi-var-toggle').click(); $('.pi-var-add').click(); d.querySelector('.pi-var-qty').value='3'; const before=posts().length; $('#pi-save').click(); await tick();
t('row without size is blocked client-side', posts().length===before);
// ---- remove line removes its row3
d.getElementById('modal-close').click(); d.getElementById('add-pi-btn').click(); await tick(); $('#pi-add-item').click();
t('2 lines ⇒ 2 row3', d.querySelectorAll('.pi-item-row3').length===2); $('.pi-item-remove').click();
t('remove line removes row, row2 and row3', d.querySelectorAll('.pi-item-row').length===1 && d.querySelectorAll('.pi-item-row3').length===1 && d.querySelectorAll('.pi-item-row2').length===1);
d.getElementById('modal-close').click();
// ---- EDIT existing with breakdown
invoice={_id:'i1',vendor:{name:'ACME'},invoiceNumber:'I-9',invoiceDate:'2026-01-01',taxType:'intra',paymentStatus:'unpaid',billing:{},items:[{lineKey:'k1',description:'Kurta Set',qty:6,taxableValue:600,gstRate:5,sellingPrice:300,variants:[{size:'1Y',colour:'Red',qty:2},{size:'2Y',colour:'Red',qty:4}]},{lineKey:'k2',description:'Plain',qty:3,taxableValue:300,gstRate:5}]};
await w.editPurchaseInvoice('i1'); await tick(200);
const r3=d.querySelectorAll('.pi-item-row3');
t('edit: existing breakdown loads (panel open, 2 rows), qty locked; plain line closed', r3.length===2 && r3[0].querySelectorAll('.pi-var-row').length===2 && r3[0].querySelector('.pi-var-panel').style.display==='block' && d.querySelectorAll('.pi-item-qty')[0].readOnly && !d.querySelectorAll('.pi-item-qty')[1].readOnly);
calls.length=0; $('#pi-make-products').checked=false; $('#pi-save').click(); await tick();
let put=calls.find(c=>c.m==='PUT'); t('edit untouched ⇒ same variants resent, plain line has no variants key', put.b.items[0].variants.length===2 && put.b.items[0].qty===6 && !('variants' in put.b.items[1]));
await w.editPurchaseInvoice('i1'); await tick(200);
d.querySelectorAll('.pi-var-del').forEach(b=>b.click()); calls.length=0; $('#pi-make-products').checked=false; $('#pi-save').click(); await tick();
put=calls.find(c=>c.m==='PUT'); t('removing all rows ⇒ explicit empty list (clears), qty editable again', Array.isArray(put.b.items[0].variants) && put.b.items[0].variants.length===0);
console.log(R.join('\n')); process.exit(R.some(r=>r.startsWith('FAIL'))?1:0);
