// The Garage's Edit car / Reorder cars / + Add car row (garage.js fitEditRow): each button as wide as its words,
// right-aligned; one line whenever the words fit at 11.5 px or more (shrunk from 14 px only when needed). State of the
// row as the page has it now: lines (button tops), font size, every button fitting its words, each line ending at the
// row's right edge, all inside the screen.
module.exports=p=>p.evaluate(()=>{const row=document.querySelector('#tGarage .g-edit-row'),bs=[...row.querySelectorAll('.btn')],rr=row.getBoundingClientRect(),pad=parseFloat(getComputedStyle(row).paddingRight)||0;
 const fit=bs.every(b=>{const g=document.createRange();g.selectNodeContents(b);const cs=getComputedStyle(b),w=g.getBoundingClientRect().width+parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight)+parseFloat(cs.borderLeftWidth)+parseFloat(cs.borderRightWidth);return Math.abs(b.getBoundingClientRect().width-w)<2&&b.scrollWidth<=b.clientWidth;});
 const r=bs.map(b=>b.getBoundingClientRect()),tops=[...new Set(r.map(x=>Math.round(x.top)))];
 const lineRight=tops.every(t=>{const xs=r.filter(x=>Math.round(x.top)===t);return Math.abs(Math.max(...xs.map(x=>x.right))-(rr.right-pad))<1;});
 return {text:bs.map(b=>b.textContent),lines:tops.length,fs:parseFloat(getComputedStyle(bs[0]).fontSize),fit,lineRight,spare:Math.round(rr.right-pad-r[0].left<0?0:(rr.width-(r[r.length-1].right-r[0].left))),inside:r.every(x=>x.left>=0&&x.right<=innerWidth),noScroll:document.documentElement.scrollWidth<=innerWidth};});
// waits until the row has settled after a font change (its ResizeObserver refits a frame later)
module.exports.settled=async p=>{let last='';for(let i=0;i<40;i++){const s=JSON.stringify(await module.exports(p));if(s===last)return JSON.parse(s);last=s;await p.waitForTimeout(50);}return JSON.parse(last);};
