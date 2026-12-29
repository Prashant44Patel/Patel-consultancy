const M=A.M,L=[]; const ok=(n,x,y)=>L.push((Math.abs(x-y)<1?'PASS ':'FAIL ')+n+' '+Math.round(x)+' vs '+Math.round(y));
for (const [a,b] of [[0,M.NM-1],[M.NM-1,M.NM-1],[2,4]]) {
 UE.ver++; const R=UE.calc(M,a,b), pl=E.pl(M,a,b);
 ok(`[${a}-${b}] net=pl.rev`,R.net,pl.rev); ok('ebitda=pl.ebitda',R.ebitda,pl.ebitda); ok('gross',R.gross,pl.gross);
 ok('all costs = cogs+opex', UE.CATS.reduce((s,[k])=>s+R.c[k],0), pl.cogs+pl.opex);
 const chs=UE.channels(M,a,b); const X=chs.map(c=>UE.calc(M,a,b,{ch:c})); ok('sum ch net',X.reduce((s,r)=>s+r.net,0),R.net);
 UE.CATS.forEach(([k])=>{ const att=X.reduce((s,r)=>s+r.c[k],0); const un=X.length?X[0].un[k]:0; if(Math.abs(att+un-R.c[k])>=1) L.push('FAIL cat '+k+' '+Math.round(att+un)+' vs '+Math.round(R.c[k])); });
 const XA=chs.map(c=>UE.calc(M,a,b,{ch:c,alloc:1})); ok('alloc sum cm3', XA.reduce((s,r)=>s+r.cm3,0), R.cm3 + 0);
 // ledger in exactly one category
 const seen=new Set(); let dup=0; UE.CATS.forEach(([k])=>R.li[k].forEach(i=>{ if(seen.has(i)) dup++; seen.add(i); })); L.push((dup?'FAIL':'PASS')+' no ledger in two categories ('+seen.size+' ledgers)');
}
const R=UE.calc(M,0,M.NM-1); L.push('cats: '+UE.CATS.map(([k])=>k+'='+Math.round(R.c[k]/1000)+'K').join(' '));
L.push('cm1='+Math.round(R.cm1)+' cm2='+Math.round(R.cm2)+' cm3='+Math.round(R.cm3)+' ebitda='+Math.round(R.ebitda));
L.push('NA units: '+UE.val('asp',R).na);
__err.push(L.join(' || '));
