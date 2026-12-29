// Builds the Project 3 page from Colonel Books' own index.html: the Colonel admin sidebar outside, Books unchanged inside.
const fs=require('fs');
const BK='C:/Users/Shrikant/Downloads/Colonel Project/books-app/';
const OUT=process.argv[2];
let s=fs.readFileSync(BK+'index.html','utf8');
s=s.replace('<title>Colonel Books</title>','<title>Tally Dashboard · Colonel Books</title>');
s=s.replace(/<meta name="claude:search" content="Colonel Books: /,'<meta name="claude:search" content="The Colonel admin screen whose Tally Dashboard section is Colonel Books: ');
const css=`<style>
html,body{height:100%}
.p3{display:flex;height:100%}
.p3>.app{flex:1;min-width:0}
.p3n{flex:none;width:240px;background:#fff;border-right:1px solid #e8eaf0;display:flex;flex-direction:column;overflow-y:auto;font-family:Inter,system-ui,sans-serif;color:#0f172a}
.p3n .p3lg{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:18px 14px 12px 20px;font-weight:800;font-size:22px;letter-spacing:-.01em}
.p3tg{width:34px;height:34px;flex:none;border:1px solid #e8eaf0;background:#fff;border-radius:8px;display:inline-grid;place-items:center;color:#475569;cursor:pointer}.p3tg:hover{background:#f3f4ff;color:#4f46e5}.p3tg:focus-visible{outline:2px solid #4f46e5;outline-offset:1px}.p3tg svg{width:18px;height:18px}
.p3n.hid{width:56px}.p3n.hid>*:not(.p3lg){display:none}.p3n.hid .p3nm{display:none}.p3n.hid .p3lg{justify-content:center;padding:18px 0 12px}
.p3n .p3who{display:flex;align-items:center;gap:12px;padding:0 20px 16px;border-bottom:1px solid #eceef3}
.p3n .p3av{width:40px;height:40px;border-radius:12px;background:#4f46e5;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex:none}
.p3n .p3who b{display:block;font-size:14px}.p3n .p3who small{display:block;font-size:12px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.p3n .p3its{padding:10px 12px;display:flex;flex-direction:column;gap:2px}
.p3n .p3it,.p3n .p3sb{display:flex;align-items:center;gap:12px;width:100%;border:0;text-align:left;padding:8px 12px;border-radius:10px;font:500 14px/1.3 Inter,system-ui,sans-serif;background:transparent;color:#334155;cursor:pointer;min-height:38px;text-decoration:none}
.p3n .p3it span{flex:1}.p3n .p3it.on{background:#f3f4ff;color:#4f46e5}
.p3n .p3sbs{margin:2px 0 6px 21px;padding-left:12px;border-left:1.5px solid #e2e4ee;display:flex;flex-direction:column;gap:2px}
.p3n .p3sb{font-weight:600;font-size:13.5px;color:#475569;gap:10px}.p3n .p3sb.on{background:#eef0ff;color:#4f46e5}
.p3n .p3it:focus-visible,.p3n .p3sb:focus-visible{outline:2px solid #4f46e5;outline-offset:1px}
.p3n svg{flex:none;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.p3n .p3out{margin-top:auto;border-top:1px solid #eceef3;padding:10px 12px}
@media(max-width:1200px){.p3n{width:64px}.p3n .p3nm{display:none}.p3n .p3lg{justify-content:center;padding:18px 0 12px}.p3n .p3who{padding:0 12px 14px;justify-content:center}.p3n .p3who>div:not(.p3av),.p3n .p3who>svg,.p3n .p3it span,.p3n .p3it .p3cv{display:none}.p3n .p3its,.p3n .p3out{padding:8px}.p3n .p3it,.p3n .p3sb{justify-content:center;padding:8px}.p3n .p3sbs{margin:2px 0 4px;padding:0;border:0}.p3n .p3sb{font-size:0;gap:0}}
@media(max-width:640px){.p3n{display:none}}
@media print{.p3n{display:none}}
.p3 .top{overflow-x:auto;scrollbar-width:none}.p3 .top>*:not(#co):not(.sp),.p3 #per>*,.p3 #per *{flex-shrink:0}.p3 #co{flex:0 1 auto;min-width:210px}.p3 .wsl{display:none}
</style>`;
s=s.replace('</head>',css+'\n</head>');
const nav=`<div class="p3">
<nav class="p3n" id="p3nav" aria-label="Colonel">
 <div class="p3lg"><span class="p3nm">Colonel</span><button type="button" class="p3tg" id="p3tg" aria-controls="p3nav" aria-expanded="true" aria-label="Hide sidebar" title="Hide sidebar"><svg viewBox="0 0 24 24" aria-hidden="true"><path id="p3tgp" d="M3 5h18v14H3zM9 5v14M16 10l-2 2 2 2"/></svg></button></div>
 <div class="p3who"><div class="p3av">AU</div><div style="flex:1;min-width:0"><b>Admin User</b><small>Admin</small><small>admin@example.com</small></div><svg viewBox="0 0 24 24" style="width:16px;height:16px;stroke:#94a3b8" aria-hidden="true"><path d="M7 15l5 5 5-5M7 9l5-5 5 5"/></svg></div>
 <div class="p3its" id="p3its"></div>
 <div class="p3out"><button type="button" class="p3it" title="Logout"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg><span>Logout</span></button></div>
</nav>
`;
s=s.replace('<div class="app">',nav+'<div class="app">');
// close .p3 after the Books app container (before the overlays, which are fixed-position)
s=s.replace('\n<div class="dim" id="dim"></div>','\n</div>\n<div class="dim" id="dim"></div>');
const js=`<script>
(()=>{
const I={dash:'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',ai:'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',brands:'M4 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17M15 9h4a1 1 0 0 1 1 1v11M2 21h20M8 7h3M8 11h3M8 15h3',bot:'M12 8V4H8M4 8h16v12H4zM2 14h2M20 14h2M9 13v2M15 13v2',shield:'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',db:'M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',tasks:'M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h6',chats:'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',stat:'M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2l8 5H4z',plans:'M3 3h8v8H3zM13 13h8v8h-8zM7 11v4a2 2 0 0 0 2 2h4',flag:'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7',plug:'M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z',tally:'M17 21v-2a1 1 0 0 1-1-1v-1a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1M19 15V6.5a3.5 3.5 0 0 0-7 0v11a3.5 3.5 0 0 1-7 0V9M21 21v-2h-4M3 5h4V3M7 5a1 1 0 0 1 1 1v1a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1V3',chart:'M12 16v5M16 14v7M20 10v11M22 3l-8.6 8.6a.5.5 0 0 1-.7 0L9.4 8.4a.5.5 0 0 0-.7 0L2 15M4 18v3M8 14v7',link:'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',mis:'M21 12A9 9 0 1 1 12 3v9zM15 3.5A9 9 0 0 1 20.5 9H15z'};
const NAV=[['Dashboard','dash'],['Colonel AI','ai'],['Brands','brands'],['Agents','bot'],['Colonel Rules','shield'],['Users','users'],['Database','db'],['Tasks','tasks'],['Chats','chats'],['Statutory','stat'],['Plans','plans'],['Feedback','flag'],['Integrations','plug'],['Tally','tally'],['Tally Dashboard','chart'],['Assignments','link']];
const box=document.getElementById('p3its');let open=true;
const ic=(d)=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>';
const isMis=()=>/^#\\/(mis|bmis|ue)(\\/|$)/.test(location.hash);
function draw(){
  const m=isMis();
  box.innerHTML=NAV.map(([l,k])=>{const g=l==='Tally Dashboard';
    let h='<button type="button" class="p3it'+(g?' on':'')+'" title="'+l+'"'+(g?' data-g aria-expanded="'+open+'"':'')+'>'+ic(I[k])+'<span>'+l+'</span>'+(g?'<svg class="p3cv" viewBox="0 0 24 24" style="width:14px;height:14px" aria-hidden="true"><path d="'+(open?'M6 9l6 6 6-6':'M9 6l6 6-6 6')+'"/></svg>':'')+'</button>';
    if(g&&open)h+='<div class="p3sbs"><a class="p3sb'+(m?'':' on')+'" href="#/" title="Dashboard"'+(m?'':' aria-current="page"')+'>'+ic(I.dash)+'Dashboard</a><a class="p3sb'+(m?' on':'')+'" href="#/mis" title="MIS"'+(m?' aria-current="page"':'')+'>'+ic(I.mis)+'MIS</a></div>';
    return h;}).join('');
}
box.addEventListener('click',e=>{const b=e.target.closest('[data-g]');if(b){open=!open;draw();}});
addEventListener('hashchange',draw);draw();
const nv=document.getElementById('p3nav'),tg=document.getElementById('p3tg'),tp=document.getElementById('p3tgp');
const hide=h=>{nv.classList.toggle('hid',h);tg.setAttribute('aria-expanded',String(!h));const t=h?'Show sidebar':'Hide sidebar';tg.setAttribute('aria-label',t);tg.title=t;tp.setAttribute('d',h?'M3 5h18v14H3zM9 5v14M14 10l2 2-2 2':'M3 5h18v14H3zM9 5v14M16 10l-2 2 2 2');window.dispatchEvent(new Event('resize'));};
let hd=false;try{hd=localStorage.getItem('p3-navhide')==='1';}catch(e){}hide(hd);
tg.addEventListener('click',()=>{const h=!nv.classList.contains('hid');hide(h);try{localStorage.setItem('p3-navhide',h?'1':'0');}catch(e){}});
})();
</script>`;
s=s.replace('<script src="https://cdnjs','\n'+js+'\n<script src="https://cdnjs');
fs.mkdirSync(OUT,{recursive:true});
fs.writeFileSync(OUT+'/index.html',s);
console.log('ok',s.length);
