// Prüft die Anzeige-Regeln mit ausgedachten Bundesliga-Daten. Aufruf: node pruefung/regeln.cjs  (W=320 schmales Handy, FAV=-1 ohne Lieblingsverein)
const { chromium } = require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const W=+(process.env.W||390),H=+(process.env.H||844),SF=+(process.env.SF||1),N=path.join(__dirname,'..');
const T=['FC Bayern München','Borussia Dortmund','Bayer 04 Leverkusen','RB Leipzig','VfB Stuttgart','Eintracht Frankfurt','SC Freiburg','TSG 1899 Hoffenheim','SV Werder Bremen','1. FSV Mainz 05','Borussia Mönchengladbach','FC Augsburg','1. FC Union Berlin','1. FC Köln','Hamburger SV','FC Schalke 04','SV Elversberg','SC Paderborn 07'];
const team=i=>({teamId:i+1,teamName:T[i],teamIconUrl:'http://logo.test/'+(i+1)+'.svg'});
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const now=new Date(),ms=[],tab=T.map((t,i)=>({teamInfoId:i+1,teamName:t,teamIconUrl:'http://logo.test/'+(i+1)+'.svg',points:0,opponentGoals:0,goals:0,matches:0,won:0,lost:0,draw:0,goalDiff:0}));
let arr=[...Array(18).keys()],id=1;
for(let r=0;r<17;r++){for(let i=0;i<9;i++){let a=arr[i],b=arr[17-i];if((r+i)%2)[a,b]=[b,a];
  const d=new Date(now);d.setDate(d.getDate()+(r-15)*7+(r===15?0:(i<1?-1:i<7?0:1)));d.setHours(i<1?20:i<7?15:17,30,0,0);
  let live=false;if(r===15&&i===0){d.setTime(now-40*6e4);live=true}
  if(r===15&&i>0){d.setTime(+now+(i<4?1:2)*864e5);d.setHours(15,30,0,0)}
  const fin=r<15,h=Math.floor(rnd()*4*(1-a/40)),w=Math.floor(rnd()*3.4*(1-b/40)),goals=[];let x=0,y=0;
  if(fin||live)for(let g=0;g<h+w;g++){const heim=x<h&&(y>=w||rnd()<.5);heim?x++:y++;goals.push({goalID:id*10+g,scoreTeam1:x,scoreTeam2:y,matchMinute:9+g*13,goalGetterName:'Testspieler '+(heim?'A':'B')+(g%3+1),isPenalty:g===1,isOwnGoal:false})}
  if(fin){const A=tab[a],B=tab[b];A.matches++;B.matches++;A.goals+=h;A.opponentGoals+=w;B.goals+=w;B.opponentGoals+=h;if(h>w){A.won++;B.lost++;A.points+=3}else if(h<w){B.won++;A.lost++;B.points+=3}else{A.draw++;B.draw++;A.points++;B.points++}}
  ms.push({matchID:id++,matchDateTimeUTC:d.toISOString(),team1:team(a),team2:team(b),matchIsFinished:fin,goals,group:{groupOrderID:r+1},leagueShortcut:'bl1',leagueName:'1. Bundesliga',matchResults:fin||live?[{resultTypeID:fin?2:1,resultName:fin?'Endergebnis':'Halbzeit',pointsTeam1:h,pointsTeam2:w}]:[]})}
 arr.splice(1,0,arr.pop())}
tab.forEach(t=>t.goalDiff=t.goals-t.opponentGoals);tab[8].points-=2; // Punktabzug
const FAV=process.env.FAV===undefined?13:+process.env.FAV;
const state={tab:'tabelle',mig2:1,sports:['football','handball','american'],leagues:['4331','4533','4391'],favs:FAV<0?[]:[{t:'league',id:'4331',name:'Fußball Bundesliga',short:'FBL',sport:'football'},{t:'club',id:'ol:bl1:'+(FAV+1),name:T[FAV],badge:'',lid:'4331',sport:'football',league:'FBL'},{t:'club',id:'ol:bl1:1',name:T[0],badge:'',lid:'4331',sport:'football',league:'FBL'}],tableLeague:'4331',tableView:'table',noHint:['tabelle','statistik','favoriten','liga','verein','land','sportart'],keys:{fd:'',ah:''}};
(async()=>{
 const srv=http.createServer((q,s)=>{const f=path.join(N,decodeURI(q.url.split('?')[0]).replace(/\/$/,'/index.html'));fs.readFile(f,(e,d)=>{s.writeHead(e?404:200,{'Content-Type':{'.html':'text/html','.svg':'image/svg+xml','.js':'text/javascript'}[path.extname(f)]||'application/octet-stream'});s.end(d)})}).listen(0);
 const B='http://localhost:'+srv.address().port;const b=await chromium.launch();const c=await b.newContext({viewport:{width:W,height:H},deviceScaleFactor:SF,hasTouch:true,isMobile:true,serviceWorkers:'block'});
 const p=await c.newPage();p.setDefaultTimeout(9000);const err=[],bad=[];p.on('pageerror',e=>err.push(e.message));
 await c.route(u=>!u.href.startsWith(B),r=>{const u=r.request().url(),j=o=>r.fulfill({json:o,headers:{'access-control-allow-origin':'*'}});
  if(u.startsWith('https://logo.test/'))return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle cx="4.5" cy="4.5" r="4" fill="hsl('+(+u.match(/(\d+)\.svg/)[1]*20)+' 70% 45%)"/></svg>'});if(u.includes('getbltable/bl1'))return j(tab.slice().sort((a,b)=>b.points-a.points||b.goalDiff-a.goalDiff||b.goals-a.goals));if(u.includes('getmatchdata/bl1'))return j(ms);return r.abort()});
 await p.addInitScript(s=>{if(!localStorage['henry-app-v1'])localStorage['henry-app-v1']=s;localStorage['henry-seen']='1'},JSON.stringify(state));
 const ok=(n,v,x='')=>{console.log((v?'✓':'✗')+' '+n+(v?'':' '+JSON.stringify(x)));if(!v)bad.push(n)};
 const shot=async n=>{if(process.env.PIC)await p.screenshot({path:`${__dirname}/${process.env.PIC}-${n}.png`})};
 // Gold darf nur an erlaubten Stellen stehen; nichts darf seitlich überstehen
 const check=async n=>{const r=await p.evaluate(()=>{const G='rgb(255, 159, 34)',ok='.trow.mein,.held.mein,.sp.mein,.stc.mein,.lv,.btn,.ddbtn,.playbtn';const g=[],btn=[];
   document.querySelectorAll('.device *').forEach(e=>{const q=e.getClientRects();if(!q.length)return;const s=getComputedStyle(e),hat=[s.backgroundColor,s.borderTopColor,s.borderLeftColor].includes(G)&&(s.backgroundColor===G||parseFloat(s.borderTopWidth)||parseFloat(s.borderLeftWidth))||(s.color===G&&e.textContent.trim())||s.boxShadow.includes(G);
     if(hat&&!e.closest(ok))g.push(e.tagName+'.'+e.className);if(s.backgroundColor===G&&e.matches('button'))btn.push(e.textContent.trim())});
   const offen=document.querySelector('.sheet.open'),kn=btn.length;const P=document.querySelector('.panel'),w=[];
   for(const x of [P,document.querySelector('.sbody')])if(x&&x.scrollWidth>x.clientWidth+1)w.push(x.className+x.scrollWidth);
   const klein=[...document.querySelectorAll('.trow:not(.head),.sp')].filter(e=>e.getClientRects().length&&e.offsetHeight<44).length;
   return {g:[...new Set(g)],kn,w,klein,stand:/Stand:? /.test(document.querySelector('.device').innerText)}});
   ok(n+': Gold nur erlaubt',!r.g.length,r.g);ok(n+': höchstens ein goldener Knopf',r.kn<=1,r.kn);ok(n+': kein Querscrollen',!r.w.length,r.w);ok(n+': Zeilen ab 44 px',!r.klein,r.klein);ok(n+': Stand sichtbar',r.stand)};
 await p.goto(B+'/');await p.waitForSelector('.trow:not(.head)');await p.waitForTimeout(500);
 if(FAV>=0){const v=await p.evaluate(()=>{const a=document.querySelector('.trow.mein').getBoundingClientRect(),h=document.querySelector('.tabheld').getBoundingClientRect(),b=document.querySelector('#panel').getBoundingClientRect();return {a:a.top,b:a.bottom,h:h.bottom,u:b.bottom,t:document.querySelector('.tabheld').innerText}});ok('Lieblingszeile sichtbar',v.a>=v.h-1&&v.b<=v.u,v);console.log('  Held:',v.t.replace(/\n+/g,' | '))}
 const pk=await p.evaluate(()=>{let v=1e9;return [...document.querySelectorAll('.trow:not(.head)')].map(z=>{const w=[...z.nextElementSibling.querySelectorAll('.werte span')].map(s=>s.lastChild.textContent),P=+w[6],o=3*w[1]+ +w[2]===P||/wären es/.test(z.nextElementSibling.textContent),s=P<=v&&+w[0]===+w[1]+ +w[2]+ +w[3];v=P;return o&&s})});ok('Punkte = 3×S+U und Reihenfolge ('+pk.length+' Zeilen)',pk.length===18&&pk.every(Boolean),pk);
 const dig=await p.evaluate(()=>{const s=document.createElement('span');s.style.cssText='position:absolute;font:600 18px var(--num);font-variant-numeric:tabular-nums';document.querySelector('.device').append(s);const w=t=>(s.textContent=t,s.getBoundingClientRect().width);const r=[...'0123456789'].map(d=>w(d.repeat(10)));s.remove();return Math.max(...r)-Math.min(...r)});ok('Ziffern gleich breit',dig<.5,dig);
 const logos=async(n,w)=>{await p.waitForTimeout(300);const r=await p.evaluate(w=>{const z=[...document.querySelectorAll(w)].filter(e=>e.getClientRects().length&&!/NFL|HBL/.test(e.textContent));return {n:z.length,ohne:z.filter(e=>{const i=e.querySelector('img.bdg');return !i||(i.complete&&!i.naturalWidth)}).length}},w);ok(n+': Vereinslogos',r.n>0&&!r.ohne,r)};
 await logos('Tabelle','.trow:not(.head)');await check('Tabelle');await shot('1tabelle');
 const z=p.locator('.trow:not(.head)').nth(FAV>=0?await p.evaluate(()=>[...document.querySelectorAll('.trow:not(.head)')].findIndex(e=>e.matches('.mein'))):0);await z.tap();await p.waitForTimeout(150);ok('Zeile klappt auf',await z.getAttribute('aria-expanded')==='true');await check('Tabelle offen');await shot('2offen');
 for(const [t,n] of [['next','Spielplan'],['results','Ergebnisse']]){await p.locator(`[data-act=tv][data-id=${t}]`).tap();await p.waitForSelector('.spielheld');await p.waitForTimeout(300);ok(n+': Tage gruppiert',await p.locator('.tag').count()>0);await check(n);await shot('3'+t)}
 await p.locator('.spielheld .mehr').tap();await p.waitForSelector('.verg');await p.waitForTimeout(400);ok('Detail: Torschützen',await p.locator('.sbody .mz').count()===1);await check('Spiel');await shot('4spiel');await p.locator('[data-act=closeSheet]').last().tap();
 for(const t of ['statistik','favoriten','verein','liga','land','sportart']){if(!['statistik','favoriten'].includes(t))await p.locator('#rail [data-id=suche]').tap();await p.locator(`${['statistik','favoriten'].includes(t)?'#rail':'#sub'} [data-id=${t}]`).tap();await p.waitForTimeout(700);const w={statistik:'.stc',favoriten:'.fav[data-t=club]',verein:'.row[data-act=club]'}[t];if(w&&(FAV>=0||t==='verein'))await logos(t,w);await check(t);await shot('5'+t)}
 if(FAV>=0){await p.locator('#rail [data-id=favoriten]').tap();await p.locator('.fav[data-t=club]').last().tap();await p.locator('[data-act=lieb]').tap();await p.waitForTimeout(200);await shot('6verein');await p.locator('[data-act=closeSheet]').last().tap();await p.locator('#rail [data-id=tabelle]').tap();await p.locator('[data-act=tv][data-id=table]').tap();await p.waitForSelector('.tabheld');ok('Lieblingsverein wechselbar',/Bayern/.test(await p.locator('.tabheld').innerText()))}
 ok('keine Fehler',!err.length,err);console.log(bad.length?'FEHLGESCHLAGEN: '+bad.length:'ALLES OK');await b.close();srv.close();
})().catch(e=>{console.log('✘',e.message.slice(0,500));process.exit(1)});
