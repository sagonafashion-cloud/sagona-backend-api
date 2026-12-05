// jsdom+esbuild test of the admin Add/Edit Product modals. Run from a dir with jsdom+esbuild installed (see docs/product-variants.md).
import { JSDOM } from 'jsdom'; import { build } from 'esbuild'; import fs from 'fs';
const F='/sessions/affectionate-practical-ride/mnt/SAGONA/frontend';
await build({ entryPoints:[`${F}/nc_assets/js/admin.js`], bundle:true, format:'iife', outfile:'/tmp/uitest/admin.bundle.js', logLevel:'silent', splitting:false, external:[] }).catch(e=>{console.log('BUILD FAIL',e.message.slice(0,300));process.exit(2)});
let html=fs.readFileSync(`${F}/admin.html`,'utf8').replace(/<script[\s\S]*?<\/script>/g,'');
const dom=new JSDOM(html,{url:'https://sagona.in/admin.html',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window; const calls=[]; w.alert=()=>{}; w.confirm=()=>true;
w.localStorage.setItem('adminToken','x');
let product={_id:'p9',name:'Sherwani',price:999,status:'draft',category:'kids',ageGroup:'2-5',stock:0,images:['https://x/i.jpg'],variants:[{size:'1Y',colour:'Red',stock:2}]};
w.fetch=async(u,o={})=>{u=String(u);calls.push({u,m:o.method||'GET',b:o.body?JSON.parse(o.body):undefined});
 const j=u.match(/admin\/products\/p9$/)&&(!o.method||o.method==='GET')?{success:true,data:product}:{success:true,data:[],products:[],user:{role:'admin'}};
 return {ok:true,status:200,headers:{get:()=>'application/json'},json:async()=>j,text:async()=>JSON.stringify(j)};};
w.eval(fs.readFileSync('/tmp/uitest/admin.bundle.js','utf8')); await new Promise(r=>setTimeout(r,300));
const d=w.document, tick=(ms=150)=>new Promise(r=>setTimeout(r,ms)); const R=[]; const t=(n,ok)=>R.push((ok?'PASS ':'FAIL ')+n);
// ADD
d.getElementById('add-product-btn').click(); await tick(300);
t('Add modal has builder host + builder rendered', !!d.getElementById('mp-variants') && !!d.getElementById('vb-enable'));
t('age dropdown has 14-16', [...d.querySelectorAll('#mp-age option')].some(o=>o.value==='14-16'));
d.getElementById('mp-name').value='Kids Kurta'; d.getElementById('mp-price').value='499';
d.getElementById('mp-category').value='kids'; d.getElementById('mp-category').dispatchEvent(new w.Event('change'));
t('category change swaps presets to kids', !!d.querySelector('.vb-size[data-size="16Y"]'));
d.getElementById('mp-save').click(); await tick();
let post=calls.filter(c=>c.m==='POST'&&/admin\/products$/.test(c.u)).at(-1);
t('no sizes chosen (toggle off) ⇒ legacy payload, no variants key', post && !('variants' in post.b));
d.getElementById('add-product-btn').click(); await tick(300); calls.length=0;
d.getElementById('mp-name').value='Kids Kurta'; d.getElementById('mp-price').value='499'; d.getElementById('mp-category').value='kids'; d.getElementById('mp-category').dispatchEvent(new w.Event('change'));
const en=d.getElementById('vb-enable'); en.checked=true; en.dispatchEvent(new w.Event('change'));
d.getElementById('mp-save').click(); await tick();
t('enabled with no size ⇒ blocked (no POST)', calls.filter(c=>c.m==='POST').length===0);
d.querySelector('.vb-size[data-size="1Y"]').click();
for (const c of ['Red','Blue','Green','Yellow','Peach']) { d.getElementById('vb-colour-input').value=c; d.getElementById('vb-colour-add').click(); }
d.getElementById('vb-bulk').value='3'; d.getElementById('vb-bulk-apply').click();
t('stock input disabled while variants on', d.getElementById('mp-stock').disabled===true);
d.getElementById('mp-save').click(); await tick();
post=calls.filter(c=>c.m==='POST'&&/admin\/products$/.test(c.u)).at(-1);
t('POST carries 5 variants (1Y × 5 colours, stock 3)', post.b.variants?.length===5 && post.b.variants.every(v=>v.size==='1Y'&&v.stock===3) && post.b.category==='kids');
// EDIT
calls.length=0; await w.editProduct('p9'); await tick(300);
t('Edit modal loads existing variant into builder', d.getElementById('vb-enable')?.checked===true && d.querySelectorAll('tr[data-i]').length===1);
d.getElementById('mp-name').value='Sherwani 2'; d.getElementById('mp-save').click(); await tick();
let put=calls.filter(c=>c.m==='PUT').at(-1);
t('edit without touching sizes ⇒ PUT has NO variants (live stock untouched)', put && !('variants' in put.b) && put.b.name==='Sherwani 2');
await w.editProduct('p9'); await tick(600);
const s=d.querySelector('.vb-stock'); s.value='8'; s.dispatchEvent(new w.Event('input'));
d.getElementById('mp-save').click(); await tick();
put=calls.filter(c=>c.m==='PUT').at(-1);
t('edit with changed stock ⇒ PUT carries variants', put.b.variants?.[0]?.stock===8);
console.log(R.join('\n')); process.exit(R.some(r=>r.startsWith('FAIL'))?1:0);
