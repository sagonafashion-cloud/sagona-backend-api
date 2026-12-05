import { JSDOM } from 'jsdom'; import { build } from 'esbuild'; import fs from 'fs';
const F=process.env.FRONTEND_DIR||'/sessions/affectionate-practical-ride/mnt/SAGONA/frontend';
await build({ entryPoints:[`${F}/nc_assets/js/admin.js`], bundle:true, format:'iife', outfile:'/tmp/uitest/admin.bundle.js', logLevel:'silent' });
const raw=fs.readFileSync(`${F}/admin.html`,'utf8'); const html=raw.replace(/<script[\s\S]*?<\/script>/g,'');
const dom=new JSDOM(html,{url:'https://sagona.in/admin.html',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window; const calls=[]; w.alert=()=>{}; w.confirm=()=>true; w.localStorage.setItem('adminToken','x');
w.fetch=async(u,o={})=>{calls.push({u:String(u),m:o.method||'GET',b:o.body?JSON.parse(o.body):undefined});const j={success:true,data:[],user:{role:'super_admin'}};return {ok:true,status:200,headers:{get:()=>'application/json'},json:async()=>j,text:async()=>JSON.stringify(j)};};
w.eval(fs.readFileSync('/tmp/uitest/admin.bundle.js','utf8')); await new Promise(r=>setTimeout(r,300));
const d=w.document,R=[],t=(n,ok)=>R.push((ok?'PASS ':'FAIL ')+n),tick=(ms=100)=>new Promise(r=>setTimeout(r,ms));
const box=d.getElementById('modal-box');
d.getElementById('add-pi-btn').click(); await tick();
const btn=()=>d.getElementById('modal-expand');
t('PI modal has Expand button, starts normal size', !!btn() && !box.classList.contains('modal-full') && btn().textContent.includes('Expand'));
btn().click();
t('click ⇒ expanded, label flips to Collapse', box.classList.contains('modal-full') && btn().textContent.includes('Collapse') && btn().getAttribute('aria-pressed')==='true');
// 12 grid cells per line item (row1: 7, row2: 5 visible)
const cells=[...d.querySelectorAll('.pi-item-row > *, .pi-item-row2 > *')].filter(e=>e.type!=='hidden').length;
t('one line item = 12 cells matching 12 header columns', cells===12 && d.querySelectorAll('.pi-head span').length===12);
d.getElementById('pi-add-item').click(); 
t('added row stays in same structure (24 cells)', [...d.querySelectorAll('.pi-item-row > *, .pi-item-row2 > *')].filter(e=>e.type!=='hidden').length===24);
d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
t('Esc ⇒ collapses but modal stays open', !box.classList.contains('modal-full') && d.getElementById('modal-overlay').style.display==='flex' && btn().textContent.includes('Expand'));
btn().click(); d.getElementById('modal-close').click();
t('closing resets expanded state', !box.classList.contains('modal-full') && d.getElementById('modal-overlay').style.display==='none');
d.getElementById('add-pi-btn').click(); await tick();
t('re-opening starts at normal size', !box.classList.contains('modal-full'));
// entered values survive toggling
d.getElementById('pi-vendor-name').value='ACME'; d.querySelector('.pi-item-desc').value='Kurta'; btn().click(); btn().click();
t('toggle keeps typed values', d.getElementById('pi-vendor-name').value==='ACME' && d.querySelector('.pi-item-desc').value==='Kurta');
d.getElementById('modal-close').click();
// other modals unaffected
d.getElementById('add-product-btn').click(); await tick(200);
t('other modals: no Expand button, no class, Esc does nothing', !d.getElementById('modal-expand') && !box.classList.contains('modal-full') && (d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'})), d.getElementById('modal-overlay').style.display==='flex'));
t('CSS shipped in admin.html (expand rules scoped to .modal-full)', /#modal-box\.modal-full\s*\{/.test(raw) && /\.pi-head\s*\{\s*display:\s*none/.test(raw));
console.log(R.join('\n')); process.exit(R.some(r=>r.startsWith('FAIL'))?1:0);
