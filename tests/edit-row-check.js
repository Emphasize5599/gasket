// The Garage tile's heading row (garage.js fitEditRow): "Your car" at the left, Edit car / Reorder cars / + Add car at its
// right, each button as wide as its words, shrunk from 14 px (never under 11.5) only when needed; when they can't sit beside
// the heading they go on a line of their own under it, still right-aligned (`below`). State of the row as the page has it.
module.exports=p=>p.evaluate(()=>{const top=document.querySelector('#tGarage .g-car .g-top'),h=top.querySelector('h3'),row=document.querySelector('#tGarage .g-edit-row'),bs=[...row.querySelectorAll('.btn')],tr=top.getBoundingClientRect();
 const range=document.createRange();range.selectNodeContents(h);const hr=range.getBoundingClientRect();
 const fit=bs.every(b=>{const g=document.createRange();g.selectNodeContents(b);const cs=getComputedStyle(b),w=g.getBoundingClientRect().width+parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight)+parseFloat(cs.borderLeftWidth)+parseFloat(cs.borderRightWidth);return Math.abs(b.getBoundingClientRect().width-w)<2&&b.scrollWidth<=b.clientWidth;});
 const r=bs.map(b=>b.getBoundingClientRect()),tops=[...new Set(r.map(x=>Math.round(x.top)))],mid=x=>(x.top+x.bottom)/2;
 const lineRight=tops.every(t=>Math.abs(Math.max(...r.filter(x=>Math.round(x.top)===t).map(x=>x.right))-tr.right)<1);
 const below=r[0].top>=hr.bottom-1;
 return {text:bs.map(b=>b.textContent),inHeader:top.contains(row),below,beside:!below&&r.every(x=>Math.abs(mid(x)-mid(hr))<3)&&hr.right<r[0].left,lines:tops.length,fs:parseFloat(getComputedStyle(bs[0]).fontSize),fit,lineRight,
  spare:Math.round(below?r[0].left-tr.left:r[0].left-hr.right),heading:h.textContent,headingLeft:Math.abs(hr.left-tr.left)<1,headingLines:h.getClientRects().length&&Math.round(hr.height)<30?1:2,inside:r.every(x=>x.left>=0&&x.right<=innerWidth),noScroll:document.documentElement.scrollWidth<=innerWidth};});
// The row as first painted after a change (font, text size, width). Its ResizeObserver refits it in the same frame, before
// painting, so one frame is all it gets: a page that showed the wrong row even briefly fails. Counting frames, not time:
// two equal readings 50 ms apart both came before any frame on a busy PC, and the row looked stuck on two lines.
const painted=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r))));
module.exports.settled=async p=>{await painted(p);return module.exports(p);};
