// Drawing tools for the main chart: trend line, horizontal line, horizontal ray, vertical line, Fibonacci.
// Drawings are kept per index (shared by D/W/M) and synced through a public GitHub Gist
// ("Investing drawings (sketchish)") so phone and laptop see the same marks.
// Horizontal lines / rays with the bell on are checked by the daily run and emailed when price comes within 1%.
(function(){
const OWNER = 'sketchish';
const GIST_DESC = 'Investing drawings (sketchish)';
const FILE = 'drawings.json';
const LS = { token:'inv_token', cache:'inv_drawings', gist:'inv_gist' };
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_COL = ['#9aa3b5','#e5484d','#f5a524','#22a06b','#4cc9f0','#4c8dff','#9aa3b5'];
const COL = { trend:'#f5d90a', hline:'#ff8c42', hray:'#ff8c42', vline:'#9aa3b5', fib:'#9aa3b5' };
const TWO = { trend:1, fib:1 };

const DR = window.DR = { tool:'cursor', magnet:true, data:{version:1, drawings:{}, watchlist:null}, dirty:new Set(),
  pending:null, hover:null, sel:null, prim:null, gist:null, status:'' };
try { const c = JSON.parse(localStorage.getItem(LS.cache)||'null'); if(c && c.drawings) DR.data = c; } catch(e){}
try { DR.gist = localStorage.getItem(LS.gist); } catch(e){}
try { JSON.parse(localStorage.getItem('inv_dirty')||'[]').forEach(s=>DR.dirty.add(s)); DR.dirtyWatch = localStorage.getItem('inv_dirtyw')==='1'; } catch(e){}
const token = () => { try { return localStorage.getItem(LS.token)||''; } catch(e){ return ''; } };
const list = () => (DR.data.drawings[S.cur] ||= []);
const today = () => new Date().toISOString().slice(0,10);
const fmt = v => v.toLocaleString('en-IN',{maximumFractionDigits:2});

// ---------- time <-> bar position (so a drawing made on D also sits right on W and M)
const DAY = 864e5, dnum = s => Date.UTC(+s.slice(0,4), +s.slice(5,7)-1, +s.slice(8,10))/DAY;
function avgGap(rows){ const n=rows.length, k=Math.min(60,n-1); return k>0 ? (dnum(rows[n-1][0])-dnum(rows[n-1-k][0]))/k : 1; }
function toLogical(t){
  const rows=main.rows, n=rows.length, x=dnum(t);
  if(x >= dnum(rows[n-1][0])) return n-1 + (x-dnum(rows[n-1][0]))/avgGap(rows);
  if(x <= dnum(rows[0][0])) return 0;
  let lo=0, hi=n-1; while(hi-lo>1){ const m=(lo+hi)>>1; if(dnum(rows[m][0])<=x) lo=m; else hi=m; }
  const a=dnum(rows[lo][0]), b=dnum(rows[hi][0]); return lo + (b>a ? (x-a)/(b-a) : 0);
}
function fromLogical(l){
  const rows=main.rows, n=rows.length; let d;
  if(l >= n-1) d = dnum(rows[n-1][0]) + (l-(n-1))*avgGap(rows);
  else if(l <= 0) d = dnum(rows[0][0]);
  else { const i=Math.floor(l), a=dnum(rows[i][0]), b=dnum(rows[i+1][0]); d = a + (l-i)*(b-a); }
  return new Date(Math.round(d)*DAY).toISOString().slice(0,10);
}
function X(t){                      // the library only places whole bars, so interpolate between two of them
  const ts=main.pc.timeScale(), l=toLogical(t), i=Math.floor(l), f=l-i;
  const a=ts.logicalToCoordinate(i); if(a==null || !f) return a;
  const b=ts.logicalToCoordinate(i+1); return b==null ? a : a+(b-a)*f;
}
const Y = p => main.cs.priceToCoordinate(p);

// point under the finger / mouse, with magnet to the candle's open/high/low/close
function pointAt(pt){
  const ts=main.pc.timeScale(); let l=ts.coordinateToLogical(pt.x); if(l==null) return null;
  let price=main.cs.coordinateToPrice(pt.y); if(price==null) return null;
  const i=Math.round(l), r=main.rows[i];
  if(r){ l=i;
    if(DR.magnet){ let best=null; for(const v of r.slice(1,5)){ const dy=Math.abs(Y(v)-pt.y); if(dy<28 && (!best||dy<best.dy)) best={v,dy}; }
      if(best) price=best.v; }
    return { t:r[0], p:+price.toFixed(2) };
  }
  return { t:fromLogical(l), p:+price.toFixed(2) };
}

// ---------- rendering (a Lightweight Charts series primitive)
function segs(dw, W, H){   // drawing -> list of [x1,y1,x2,y2,color,label] in media pixels
  const a=dw.p1, b=dw.p2, c=dw.color||COL[dw.type], out=[];
  if(dw.type==='hline'){ const y=Y(a.p); if(y!=null) out.push([0,y,W,y,c]); }
  else if(dw.type==='hray'){ const x=X(a.t), y=Y(a.p); if(x!=null&&y!=null) out.push([x,y,W,y,c]); }
  else if(dw.type==='vline'){ const x=X(a.t); if(x!=null) out.push([x,0,x,H,c]); }
  else if(dw.type==='trend' && b){ const x1=X(a.t), y1=Y(a.p), x2=X(b.t), y2=Y(b.p); if([x1,y1,x2,y2].every(v=>v!=null)) out.push([x1,y1,x2,y2,c]); }
  else if(dw.type==='fib' && b){ const x1=X(a.t), x2=X(b.t); if(x1==null||x2==null) return out;
    const xs=Math.min(x1,x2);
    FIB.forEach((f,k)=>{ const p=b.p+(a.p-b.p)*f, y=Y(p); if(y!=null) out.push([xs,y,W,y,FIB_COL[k],`${f} (${fmt(p)})`]); });
    const y1=Y(a.p), y2=Y(b.p); if(y1!=null&&y2!=null) out.push([x1,y1,x2,y2,'#9aa3b588',null,true]); }
  return out;
}
function render(ctx, hr, vr, W, H){
  const all=[...list()]; if(DR.pending && DR.hover){ all.push({id:'_p', type:DR.tool, p1:DR.pending, p2:DR.hover, color:COL[DR.tool]}); }
  if(!DR.pending && DR.hover && DR.tool!=='cursor' && !TWO[DR.tool]) all.push({id:'_p', type:DR.tool, p1:DR.hover, color:COL[DR.tool]});
  ctx.save(); ctx.font = `${11*vr}px -apple-system,Segoe UI,Roboto,sans-serif`;
  for(const dw of all){
    const selected = dw.id===DR.sel, pre = dw.id==='_p';
    for(const [x1,y1,x2,y2,c,label,dash] of segs(dw, W, H)){
      ctx.strokeStyle=c; ctx.lineWidth=(selected?2.5:1.5)*hr; ctx.setLineDash(dash||pre?[5*hr,4*hr]:[]);
      ctx.beginPath(); ctx.moveTo(x1*hr,y1*vr); ctx.lineTo(x2*hr,y2*vr); ctx.stroke();
      if(label){ ctx.fillStyle=c; ctx.fillText(label, (x1+4)*hr, (y1-4)*vr); }
    }
    if((dw.type==='hline'||dw.type==='hray') && !pre){ const y=Y(dw.p1.p); if(y!=null){
      const txt=`${dw.alert===false?'':'🔔 '}${fmt(dw.p1.p)}`; ctx.fillStyle=dw.color||COL[dw.type];
      const w=ctx.measureText(txt).width; ctx.fillText(txt, W*hr - w - 6*hr, (y-4)*vr); } }
    if(selected) for(const p of [dw.p1, dw.p2].filter(Boolean)){ const x=X(p.t), y=Y(p.p); if(x==null||y==null) continue;
      ctx.setLineDash([]); ctx.fillStyle='#0e1117'; ctx.strokeStyle='#fff'; ctx.lineWidth=1.5*hr;
      ctx.beginPath(); ctx.arc(x*hr, y*vr, 4.5*hr, 0, 7); ctx.fill(); ctx.stroke(); }
  }
  ctx.restore();
}
class DrawPrim {
  attached({requestUpdate}){ this.req=requestUpdate; }
  detached(){ this.req=null; }
  update(){ this.req && this.req(); }
  updateAllViews(){}
  paneViews(){ return [{ zOrder:()=>'top', renderer:()=>({ draw:(target)=>target.useBitmapCoordinateSpace(s=>{
    render(s.context, s.horizontalPixelRatio, s.verticalPixelRatio, s.bitmapSize.width/s.horizontalPixelRatio, s.bitmapSize.height/s.verticalPixelRatio); }) }) }]; }
}
const redraw = () => DR.prim && DR.prim.update();

// ---------- hit test (cursor mode: tap a drawing to select it)
function distSeg(px,py,[x1,y1,x2,y2]){ const dx=x2-x1, dy=y2-y1, L=dx*dx+dy*dy; let t=L?((px-x1)*dx+(py-y1)*dy)/L:0; t=Math.max(0,Math.min(1,t));
  return Math.hypot(px-(x1+t*dx), py-(y1+t*dy)); }
function hit(pt){ const box=$('#priceBox'), W=box.clientWidth-80, H=box.clientHeight; let best=null;
  for(const dw of list()) for(const s of segs(dw,W,H)){ const d=distSeg(pt.x,pt.y,s); if(d<12 && (!best||d<best.d)) best={d,id:dw.id}; }
  return best && best.id; }

// ---------- interaction
function onClick(param){
  if(!main || !param.point) return;
  if(DR.tool==='cursor'){ if(!hit(param.point) && DR.sel){ DR.sel=null; ui(); redraw(); } return; }
  const pt = pointAt(param.point); if(!pt) return;
  if(TWO[DR.tool]){
    if(!DR.pending){ DR.pending=pt; DR.hover=pt; ui(); redraw(); return; }
    add({type:DR.tool, p1:DR.pending, p2:pt});
  } else add({type:DR.tool, p1:pt});
}
function onMove(param){
  if(!main || DR.tool==='cursor' || !param.point) return;
  DR.hover = pointAt(param.point); redraw();
}
function add(dw){
  dw.id = Math.random().toString(36).slice(2,9); dw.created = today(); dw.tf = S.tf;
  if(dw.type==='hline'||dw.type==='hray') dw.alert = true;
  list().push(dw); DR.pending=null; DR.hover=null; DR.sel=dw.id; setTool('cursor'); changed();
}
function del(id){ const L=list(), i=L.findIndex(d=>d.id===id); if(i>=0){ L.splice(i,1); DR.sel=null; changed(); } }
function changed(){ DR.dirty.add(S.cur); ui(); redraw(); save(); }
function setTool(t){ DR.tool=t; DR.pending=null; DR.hover=null; if(t!=='cursor') DR.sel=null; ui(); redraw(); }

// ---------- toolbar
const ICON = {
  cursor:'<path d="M5 3l14 8-6 1.5L10 19z"/>',
  trend:'<path d="M4 20L20 4"/><circle cx="4" cy="20" r="2"/><circle cx="20" cy="4" r="2"/>',
  hline:'<path d="M2 12h20"/>',
  hray:'<path d="M5 12h17"/><circle cx="4" cy="12" r="2"/>',
  vline:'<path d="M12 2v20"/>',
  fib:'<path d="M3 5h18M3 9.5h18M3 13h18M3 16h18M3 20h18" stroke-width="1.5"/>',
  magnet:'<path d="M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3z"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
  cloud:'<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/>',
};
const NAMES = { cursor:'Select / move chart', trend:'Trend line', hline:'Horizontal line', hray:'Horizontal ray', vline:'Vertical line', fib:'Fib retracement' };
function btn(id, title, on, extra=''){ return `<button data-dt="${id}" title="${title}" aria-label="${title}" class="${on?'on':''}" ${extra}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[id]||ICON.cloud}</svg></button>`; }
function ui(){
  const bar=$('#drawBar'); if(!bar) return;
  const pb=$('#priceBox'); if(pb) pb.style.touchAction = (DR.tool!=='cursor' || DR.sel) ? 'none' : '';   // phone: drag draws/moves instead of scrolling
  const sel = DR.sel && list().find(d=>d.id===DR.sel);
  let h = ['cursor','trend','hline','hray','vline','fib'].map(t=>btn(t, NAMES[t], DR.tool===t)).join('');
  h += '<span class="dsep"></span>' + btn('magnet', 'Magnet: snap to candle high/low/open/close', DR.magnet);
  if(sel){
    h += '<span class="dsep"></span>';
    if(sel.type==='hline'||sel.type==='hray') h += btn('bell', sel.alert===false?'Alert off — tap to turn on':'Alert on — tap to turn off', sel.alert!==false);
    h += btn('trash', 'Delete this drawing', false);
  }
  h += `<span class="dsep"></span><button data-dt="sync" class="dsync" title="Sync between phone and laptop">${ICON.cloud ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${ICON.cloud}</svg>`:''}<span>${DR.status}</span></button>`;
  bar.innerHTML = h;
  let hint='';
  if(DR.tool!=='cursor') hint = TWO[DR.tool] ? (DR.pending ? `${NAMES[DR.tool]}: tap the second point` : `${NAMES[DR.tool]}: tap the first point`) : `${NAMES[DR.tool]}: tap where to place it`;
  else if(sel) hint = `Drag to move · drag a ● end to adjust · ${NAMES[sel.type]}${(sel.type==='hline'||sel.type==='hray') ? ` at ${fmt(sel.p1.p)} — ${sel.alert===false?'no alert':'emails you when price comes within 1%'}` : ''}`;
  $('#drawHint').textContent = hint;
}
function onBar(e){
  const b=e.target.closest('button[data-dt]'); if(!b) return; const id=b.dataset.dt;
  if(NAMES[id]) return setTool(id===DR.tool && id!=='cursor' ? 'cursor' : id);
  if(id==='magnet'){ DR.magnet=!DR.magnet; return ui(); }
  if(id==='trash' && DR.sel) return del(DR.sel);
  if(id==='bell' && DR.sel){ const d=list().find(x=>x.id===DR.sel); d.alert = d.alert===false; return changed(); }
  if(id==='sync') return connect();
}
document.addEventListener('keydown', e=>{
  if(S.view!=='chart' || e.target.tagName==='INPUT') return;
  if(e.key==='Escape') setTool('cursor');
  if((e.key==='Delete'||e.key==='Backspace') && DR.sel){ e.preventDefault(); del(DR.sel); }
});

// ---------- sync through a GitHub Gist
const api = (path, opt={}) => fetch('https://api.github.com'+path, { ...opt, cache:'no-store',
  headers:{ 'Accept':'application/vnd.github+json', ...(token()?{Authorization:'Bearer '+token()}:{}), ...(opt.headers||{}) } });
function status(s){ DR.status=s; ui(); }
function cache(){ try { localStorage.setItem(LS.cache, JSON.stringify(DR.data)); localStorage.setItem('inv_dirty', JSON.stringify([...DR.dirty])); localStorage.setItem('inv_dirtyw', DR.dirtyWatch?'1':'0'); } catch(e){} }
async function findGist(){
  if(DR.gist) return DR.gist;
  const r = await api(token() ? '/gists?per_page=100' : `/users/${OWNER}/gists?per_page=100`); if(!r.ok) throw new Error(r.status);
  const g = (await r.json()).find(x=>x.description===GIST_DESC);
  if(g){ DR.gist=g.id; try{ localStorage.setItem(LS.gist, g.id); }catch(e){} }
  return DR.gist;
}
async function readGist(){
  const id = await findGist(); if(!id) return null;
  const r = await api('/gists/'+id); if(!r.ok){ if(r.status===404){ DR.gist=null; try{localStorage.removeItem(LS.gist);}catch(e){} } throw new Error(r.status); }
  const f = (await r.json()).files[FILE]; if(!f) return null;
  return JSON.parse(f.truncated ? await (await fetch(f.raw_url)).text() : f.content);
}
async function load(){
  try { status('…'); const d = await readGist();
    if(d && d.drawings){ const local = DR.data.drawings;          // keep this device's unsynced changes
      for(const s of DR.dirty) d.drawings[s] = local[s] || [];
      if(DR.dirtyWatch){ d.watchlist = DR.data.watchlist; d.custom = DR.data.custom; }
      DR.data = d; cache(); }
    if(token() && (DR.dirty.size || DR.dirtyWatch)) push();
    status(token() ? 'Synced' : 'This device');
  } catch(e){ status(token() ? 'Offline' : 'This device'); }
  redraw(); window.dispatchEvent(new Event('drawings-loaded'));
}
let saveT=null;
function save(){ cache(); if(!token()){ status('This device'); return; } status('Saving…'); clearTimeout(saveT); saveT=setTimeout(push, 1200); }
async function push(){
  try {
    let remote = null; try { remote = await readGist(); } catch(e){}
    const merged = remote && remote.drawings ? remote : {version:1, drawings:{}};
    for(const s of DR.dirty) merged.drawings[s] = DR.data.drawings[s] || [];
    if(DR.dirtyWatch){ merged.watchlist = DR.data.watchlist; merged.custom = DR.data.custom || []; }
    merged.updated = new Date().toISOString();
    const body = JSON.stringify({ description:GIST_DESC, files:{ [FILE]:{ content:JSON.stringify(merged, null, 1) } } });
    const r = DR.gist ? await api('/gists/'+DR.gist, {method:'PATCH', body}) : await api('/gists', {method:'POST', body: JSON.stringify({...JSON.parse(body), public:true})});
    if(!r.ok) throw new Error(r.status===401||r.status===403 ? 'key' : r.status);
    const g = await r.json(); DR.gist=g.id; try{ localStorage.setItem(LS.gist, g.id); }catch(e){}
    DR.data = merged; DR.dirty.clear(); DR.dirtyWatch=false; cache(); status('Synced'); redraw();
    window.dispatchEvent(new Event('drawings-loaded'));
  } catch(e){ status(e.message==='key' ? 'Key problem — tap' : 'Not saved — tap'); }
}
async function connect(){
  const cur = token();
  const msg = cur ? 'Sync is on. Paste a new GitHub key to replace it, or leave empty and press OK to turn sync off on this device.'
                  : 'Paste your GitHub key (classic token with only the "gist" box ticked). It is stored only in this browser.';
  const v = prompt(msg, ''); if(v===null) return;
  try { if(v.trim()) localStorage.setItem(LS.token, v.trim()); else localStorage.removeItem(LS.token); } catch(e){}
  if(v.trim()){ const r = await api('/user'); if(!r.ok){ alert('That key did not work. Please check it and try again.'); localStorage.removeItem(LS.token); status('This device'); return; }
    const u = await r.json(); DR.gist=null; try{localStorage.removeItem(LS.gist);}catch(e){}
    await load(); for(const s of Object.keys(DR.data.drawings)) DR.dirty.add(s); push();
    alert(`Connected as ${u.login}. Your drawings now sync between devices.`); }
  else { status('This device'); }
}
DR.save = save; DR.load = load;

// ---------- watchlist (list of index slugs, synced in the same gist)
DR.watch = () => DR.data.watchlist || [];
DR.isWatched = slug => DR.watch().includes(slug);
DR.toggleWatch = function(slug){
  const w = [...DR.watch()], i = w.indexOf(slug);
  if(i>=0) w.splice(i,1); else w.push(slug);
  DR.data.watchlist = w; DR.dirtyWatch = true; save();
  window.dispatchEvent(new Event('watch-changed'));
};
// ---------- your own stocks / indices (fetched by the evening update, listed under "Your symbols")
DR.slugOf = n => n.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
DR.custom = () => DR.data.custom || [];
DR.hasKey = () => !!token();
DR.addCustom = function(c){
  const list=[...DR.custom()], s=DR.slugOf(c.name);
  if(!list.some(x=>DR.slugOf(x.name)===s)) list.push({...c, added:today()});
  DR.data.custom = list;
  const w=[...DR.watch()]; if(!w.includes(s)) w.push(s); DR.data.watchlist = w;
  DR.dirtyWatch = true; save(); window.dispatchEvent(new Event('watch-changed'));
  return s;
};
DR.removeCustom = function(slug){
  DR.data.custom = DR.custom().filter(x=>DR.slugOf(x.name)!==slug);
  DR.data.watchlist = DR.watch().filter(x=>x!==slug);
  DR.dirtyWatch = true; save(); window.dispatchEvent(new Event('watch-changed'));
};
DR.lines = slug => (DR.data.drawings[slug]||[]).filter(d=>d.type==='hline'||d.type==='hray');

// ---------- wire into the chart
DR.attach = function(){
  if(DR.prim) return;
  DR.prim = new DrawPrim(); main.cs.attachPrimitive(DR.prim);
  main.pc.subscribeCrosshairMove(onMove);
  // We read the pointer ourselves: the chart library drops a tap that comes soon after the previous one,
  // and we need press-and-drag to draw a line and to move one.
  const box=$('#priceBox'); let down=null, drag=null, saved=null;
  const local=e=>{ const r=box.getBoundingClientRect(); return {x:e.clientX-r.left, y:e.clientY-r.top}; };
  const freeze=()=>{ if(saved) return; const o=main.pc.options(); saved={handleScroll:o.handleScroll, handleScale:o.handleScale};
    main.pc.applyOptions({handleScroll:false, handleScale:false}); };
  const unfreeze=()=>{ if(saved){ main.pc.applyOptions(saved); saved=null; } };
  function handleAt(dw, pt){       // which end-point of a drawing is under the finger
    for(const k of ['p1','p2']){ const p=dw[k]; if(!p) continue; const x=X(p.t), y=Y(p.p);
      if(x!=null && y!=null && Math.hypot(x-pt.x, y-pt.y) < 16) return k; }
    return null;
  }
  box.addEventListener('pointerdown', e=>{
    if(e.button>0) return;
    const pt=local(e); down={...pt, cx:e.clientX, cy:e.clientY};
    if(pt.x > box.clientWidth-80) return;                        // price scale: let the chart handle it
    if(DR.tool==='cursor'){
      const sel = DR.sel && list().find(d=>d.id===DR.sel);
      const h = sel && handleAt(sel, pt);
      const id = h ? sel.id : hit(pt);
      if(!id) return;                                            // empty chart: normal panning
      const dw=list().find(d=>d.id===id);
      drag={ id, handle:h, start:pt, orig:JSON.parse(JSON.stringify({p1:dw.p1, p2:dw.p2||null})),
             l0:main.pc.timeScale().coordinateToLogical(pt.x), pr0:main.cs.coordinateToPrice(pt.y), moved:false };
      DR.sel=id; freeze(); ui(); redraw();
    } else if(TWO[DR.tool] && !DR.pending){                       // first point: tap, or press and drag to the second
      const p=pointAt(pt); if(!p) return;
      drag={ draw:true, start:pt, moved:false }; DR.pending=p; DR.hover=p; freeze(); ui(); redraw();
    }
  }, true);
  window.addEventListener('pointermove', e=>{
    if(!drag) return; const pt=local(e);
    if(Math.hypot(pt.x-drag.start.x, pt.y-drag.start.y) > 6) drag.moved=true;
    if(!drag.moved) return;
    if(drag.draw){ DR.hover=pointAt(pt); redraw(); return; }
    const dw=list().find(d=>d.id===drag.id); if(!dw) return;
    if(drag.handle){ const p=pointAt(pt); if(p) dw[drag.handle]=p; }
    else {                                                       // move the whole drawing
      const l=main.pc.timeScale().coordinateToLogical(pt.x), pr=main.cs.coordinateToPrice(pt.y);
      if(l==null || pr==null) return; const dl=l-drag.l0, dp=pr-drag.pr0;
      for(const k of ['p1','p2']){ const o=drag.orig[k]; if(!o) continue;
        dw[k]={ t: fromLogical(toLogical(o.t)+dl), p:+(o.p+dp).toFixed(2) }; }
    }
    redraw();
  });
  window.addEventListener('pointerup', e=>{
    const d=drag, dn=down; drag=null; down=null; unfreeze();
    if(d && d.draw){
      if(d.moved){ const p=pointAt(local(e)); if(p) return add({type:DR.tool, p1:DR.pending, p2:p}); }
      ui(); return;                                              // it was a tap: wait for the second tap
    }
    if(d){ if(d.moved) changed(); else { ui(); redraw(); } return; }
    if(!dn || !box.contains(e.target)) return;
    if(Math.hypot(e.clientX-dn.cx, e.clientY-dn.cy) > 12) return;   // that was a pan, not a tap
    const pt=local(e); if(pt.x > box.clientWidth-80) return;
    onClick({point:pt});
  });
  window.addEventListener('pointercancel', ()=>{ drag=null; down=null; unfreeze(); });
  // laptop: show a hand over drawings
  box.addEventListener('pointermove', e=>{ if(drag || DR.tool!=='cursor') return; const pt=local(e);
    const sel = DR.sel && list().find(d=>d.id===DR.sel);
    box.style.cursor = (sel && handleAt(sel,pt)) ? 'move' : hit(pt) ? 'grab' : ''; });
  $('#drawBar').addEventListener('click', onBar);
  ui(); redraw();
};
load();                                   // drawings + watchlist, at page start
DR.onChart = function(){ DR.pending=null; DR.sel=null; ui(); redraw(); };
})();
