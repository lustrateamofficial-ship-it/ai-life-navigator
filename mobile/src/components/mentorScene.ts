// @ts-nocheck
// Пиксельная сцена Наставника: мудрец с гор Японии, его комната и шесть состояний (читает, замечает, говорит,
// думает, пишет, медитирует). Всё рисуется кодом на маленьком холсте 130×112 и растягивается без сглаживания,
// поэтому в приложении нет ни одной картинки. Здесь намеренно нет типов: это плотный пиксельный код.

const SP={outline:"#1a1218",skin:"#d9a273",skinShade:"#b57a52",white:"#f4f1ea",whiteShade:"#c9c6d4",robe:"#2f3f7a",robeShade:"#202c5a",robeLight:"#4a5da0",inner:"#e8e4d8",hak:"#4a4036",hakShade:"#342c25",hakLight:"#665a4a",obi:"#8a2f2f",obiL:"#b84a3a",eye:"#1a1218",mouth:"#5a1d1d",book:"#8a3a2a",bookDark:"#5a2418",page:"#f1e6c8",line:"#a89468",gold:"#e3b341",spark:"#ffd866",bubble:"#fff",wood:"#6b4423",paper:"#efe3c2"};
function makeSage(state,t=0){
  const W=64,H=66,g=Array.from({length:H},()=>Array(W).fill(null));
  const P=(x,y,c)=>{x|=0;y|=0;if(x>=0&&y>=0&&x<W&&y<H)g[y][x]=c};
  const R=(x,y,w,h,c)=>{for(let j=0;j<h;j++)for(let i=0;i<w;i++)P(x+i,y+j,c)};
  const E=(cx,cy,rx,ry,c,clip)=>{for(let y=Math.floor(cy-ry);y<=cy+ry;y++)for(let x=Math.floor(cx-rx);x<=cx+rx;x++){const dx=(x-cx)/(rx+.35),dy=(y-cy)/(ry+.35);if(dx*dx+dy*dy<=1&&(!clip||clip(x,y)))P(x,y,c)}};
  const k=SP,hy=state==="read"?2:0,blink=(t%5)<0.15;
  const breathe=Math.sin(t*1.8)>0.3?1:0;
  // ноги, хакама (поза лотоса)
  E(32,58,29,8,k.hak,(x,y)=>y>=51);E(7,58,7,5,k.hak);E(57,58,7,5,k.hak);
  E(32,60,20,5,k.hakShade,(x,y)=>y>=57);
  for(const x of [12,20,27,37,44,52])R(x,53+(x%3),1,10,k.hakShade);
  R(20,52,7,3,k.skin);R(37,52,7,3,k.skin);R(21,52,1,3,k.skinShade);R(40,52,1,3,k.skinShade);
  // торс (кимоно)
  E(32,44+breathe*0,16,18,k.robe,(x,y)=>y>=28&&y<=54);
  E(41,44,8,16,k.robeLight,(x,y)=>y>=30&&y<=52&&x>=40);
  E(21,46,7,14,k.robeShade,(x,y)=>y>=34&&y<=54&&x<=24);
  R(27,28,10,2,k.inner);R(28,30,8,2,k.inner);R(29,32,6,3,k.inner);R(30,35,4,3,k.inner);
  R(18,50,28,4,k.obi);R(18,50,28,1,k.obiL);R(30,49,5,6,k.obi);R(31,49,3,1,k.obiL);
  // рукава
  E(13,44,8,9,k.robe);E(51,44,8,9,k.robe);E(11,47,4,5,k.robeShade);E(53,47,4,5,k.robeLight);
  // шея и голова
  R(29,24+hy,6,5,k.skinShade);
  E(32,15+hy,10,11,k.skin);E(32,15+hy,10,11,k.skinShade,(x,y)=>x>=39);
  R(21,15+hy,2,4,k.skin);R(42,15+hy,2,4,k.skin);
  R(28,6+hy,6,1,"#f6d6ae");R(27,8+hy,10,1,k.skinShade);R(28,10+hy,8,1,k.skinShade);
  R(22,9+hy,3,9,k.white);R(40,9+hy,3,9,k.white);R(22,17+hy,3,1,k.whiteShade);
  R(30,2+hy,4,3,k.white);R(31,5+hy,2,1,k.obi);
  // брови
  const ra=state==="notice"?-1:0;
  R(25,11+hy+ra,7,2,k.white);R(33,11+hy+ra,7,2,k.white);P(24,13+hy,k.white);P(40,13+hy,k.white);
  // глаза
  const closed=(state==="meditate"||state==="read"||state==="write"||blink);
  const up=state==="think";
  const eye=(x)=>{ if(closed){R(x,15+hy,4,1,k.eye);P(x-1,14+hy,k.eye);P(x+4,14+hy,k.eye)} else {R(x,14+hy,4,3,"#fff");R(x+1,(up?14:15)+hy,2,2,k.eye);P(x+1,(up?14:15)+hy,"#fff");R(x,13+hy,4,1,k.eye)} };
  eye(26);eye(35);
  P(25,17+hy,k.skinShade);P(40,17+hy,k.skinShade);R(30,16+hy,2,3,k.skinShade);
  // усы и борода
  R(24,19+hy,16,2,k.white);R(23,20+hy,3,5,k.white);R(38,20+hy,3,5,k.white);R(24,24+hy,1,1,k.whiteShade);R(39,24+hy,1,1,k.whiteShade);
  for(let y=21;y<=48;y++){const half=y<30?9-(y-21)*0.1:8-(y-30)*0.42;if(half<1)break;const h=Math.round(half);for(let x=32-h;x<=32+h;x++)P(x,y+hy*(y<30?1:0),((x%4===0)&&y>26)||x>=32+h-1?k.whiteShade:k.white)}
  if(state==="speak"){if(Math.floor(t*9)%3)R(30,22+hy,4,3,k.mouth);else R(30,22+hy,4,1,k.mouth)}
  else if(state==="notice"){R(30,22+hy,4,2,k.mouth)}
  else {R(31,22+hy,2,1,k.whiteShade)}
  // руки и предметы
  if(state==="meditate"||state==="speak"||state==="notice"){ // руки в замке на коленях
    R(17,46,7,8,k.robe);R(40,46,7,8,k.robe);R(24,52,16,4,k.skin);R(26,52,12,1,k.skinShade);R(30,50,4,2,k.skin);
  }
  if(state==="meditate"){R(24,52,16,4,k.skin)}
  if(state==="speak"){ R(46,24,8,16,k.robe);R(46,22,9,3,k.robeLight);R(48,12,7,11,k.skin);R(49,9,2,4,k.skin);R(52,10,2,4,k.skin);R(55,13,2,6,k.skin);P(58,10,k.spark);P(59,14,k.spark);P(58,18,k.spark); }
  if(state==="notice"){ R(46,26,8,14,k.robe);R(47,14,8,12,k.skin);R(47,12,2,3,k.skin);R(50,11,2,3,k.skin);R(53,12,2,3,k.skin);P(58,10,k.spark);P(59,14,k.spark);P(57,6,k.spark);P(14,6,k.spark);R(11,6,2,6,k.spark);R(11,14,2,2,k.spark);}
  if(state==="think"){ R(17,46,7,8,k.robe);R(24,52,16,4,k.skin);R(44,34,8,14,k.robe);R(41,32,8,8,k.robe);R(37,26,7,7,k.skin);R(36,28,2,3,k.skin);
    R(50,6,4,4,k.bubble);R(55,2,7,5,k.bubble);P(52,8,"#1a1218");P(57,4,"#1a1218");P(59,4,"#1a1218");P(61,4,"#1a1218");}
  if(state==="read"){
    R(12,35,40,18,k.book);R(14,37,17,14,k.page);R(33,37,17,14,k.page);R(31,35,2,18,k.bookDark);
    for(let i=0;i<5;i++){R(16,39+i*2,13,1,k.line);R(35,39+i*2,13,1,k.line)}
    R(10,46,6,6,k.skin);R(48,46,6,6,k.skin);R(11,41,5,6,k.robe);R(48,41,5,6,k.robe);
  }
  if(state==="write"){
    R(14,48,36,8,k.paper);R(14,48,36,1,k.line);R(14,55,36,1,k.line);R(12,47,3,10,k.bookDark);R(49,47,3,10,k.bookDark);
    for(let i=0;i<4;i++){R(18+i*8,50,2,4,"#1a1218")}
    R(17,46,7,8,k.robe);R(40,44,7,10,k.robe);R(44,46,6,5,k.skin);
    // кисть: рука держит её наклонно, кончик водит по бумаге (чуть качается со временем)
    const sw=[0,1,2,1,0,-1][Math.floor(t*6)%6];
    for(let i=0;i<14;i++){const bx=55-i+(i>9?sw:0),by=33+Math.round(i*1.23);P(bx,by,i>10?"#1a1218":k.wood);P(bx+1,by,i>10?"#1a1218":"#8f6236")}
    R(44,46,6,5,k.skin);
  }
  return g;
}
function drawGrid(ctx,g,ox,oy,s,out){const H=g.length,W=g[0].length;
  for(let y=-1;y<=H;y++)for(let x=-1;x<=W;x++){if(g[y]?.[x])continue;let n=false;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])if(g[y+dy]?.[x+dx])n=true;if(n){ctx.fillStyle=out;ctx.fillRect(ox+x*s,oy+y*s,s,s)}}
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const c=g[y][x];if(c){ctx.fillStyle=c;ctx.fillRect(ox+x*s,oy+y*s,s,s)}}}
export function drawSage(ctx,state,ox,oy,s,t=0){drawGrid(ctx,makeSage(state,t),ox,oy,s,SP.outline)}

const bay=(x,y)=>[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]][y&3][x&3]/16;
const rc=(x,X,Y,w,h,c)=>{x.fillStyle=c;x.fillRect(X,Y,w,h)};
function ell(x,cx,cy,rx,ry,c){for(let y=Math.floor(cy-ry);y<=cy+ry;y++)for(let X=Math.floor(cx-rx);X<=cx+rx;X++){const dx=(X-cx)/(rx+.35),dy=(y-cy)/(ry+.35);if(dx*dx+dy*dy<=1)rc(x,X,y,1,1,c)}}
function armor(x,X,Y){ // доспех самурая на стойке (~20x52)
  rc(x,X+9,Y+38,2,14,"#3a2a1a");rc(x,X+3,Y+50,14,2,"#3a2a1a");rc(x,X+4,Y+49,12,1,"#6b4423");
  // шлем
  ell(x,X+10,Y+9,7,6,"#23232e");rc(x,X+1,Y+12,18,2,"#15151c");rc(x,X+2,Y+11,16,1,"#4a4a5a");
  rc(x,X+9,Y,2,8,"#e3b341");rc(x,X+4,Y+1,2,6,"#e3b341");rc(x,X+14,Y+1,2,6,"#e3b341");rc(x,X+5,Y+6,1,1,"#e3b341");rc(x,X+14,Y+6,1,1,"#e3b341");
  rc(x,X+8,Y+6,4,1,"#e3b341");
  // шея-защита
  rc(x,X+2,Y+14,16,6,"#a02a2a");for(let i=0;i<8;i++)rc(x,X+3+i*2,Y+14,1,6,"#6a1a1a");rc(x,X+2,Y+17,16,1,"#e3b341");
  // маска
  rc(x,X+6,Y+13,8,7,"#7a1f1f");rc(x,X+7,Y+15,2,1,"#0a0a0a");rc(x,X+11,Y+15,2,1,"#0a0a0a");rc(x,X+8,Y+18,4,1,"#0a0a0a");rc(x,X+7,Y+17,1,1,"#d9c9a0");rc(x,X+12,Y+17,1,1,"#d9c9a0");
  // плечи
  rc(x,X,Y+20,5,11,"#a02a2a");rc(x,X+15,Y+20,5,11,"#a02a2a");for(let i=0;i<5;i++){rc(x,X,Y+21+i*2,5,1,"#e3b341");rc(x,X+15,Y+21+i*2,5,1,"#e3b341")}
  // кираса
  rc(x,X+5,Y+20,10,15,"#5a1818");for(let i=0;i<7;i++){rc(x,X+5,Y+21+i*2,10,1,i%2?"#e3b341":"#22222a")}rc(x,X+9,Y+20,2,15,"#a02a2a");
  rc(x,X+6,Y+20,2,1,"#e3b341");
  // юбка
  for(let i=0;i<5;i++){rc(x,X+5+i*2,Y+35,2,9,i%2?"#a02a2a":"#22222a");rc(x,X+5+i*2,Y+43,2,1,"#e3b341")}
}
function swords(x,X,Y){ // стойка с катаной и вакидзаси (~30 ширина)
  rc(x,X+3,Y+8,2,6,"#6b4423");rc(x,X+25,Y+8,2,6,"#6b4423");rc(x,X+2,Y+7,4,1,"#8a5a30");rc(x,X+24,Y+7,4,1,"#8a5a30");
  rc(x,X,Y,26,3,"#16161c");rc(x,X,Y,26,1,"#4a4a58");rc(x,X+25,Y,5,3,"#e8e4d8");for(let i=0;i<3;i++)rc(x,X+25+i*2,Y,1,3,"#2a2a3a");rc(x,X+23,Y-1,2,5,"#e3b341");rc(x,X-1,Y,1,3,"#e3b341");
  rc(x,X+4,Y+4,20,2,"#5a1818");rc(x,X+4,Y+4,20,1,"#8a2a2a");rc(x,X+23,Y+3,5,3,"#e8e4d8");rc(x,X+21,Y+3,2,4,"#e3b341");
}
function scroll(x,X,Y,w,h){ rc(x,X,Y,w,2,"#5a3a22");rc(x,X,Y+h,w,2,"#5a3a22");rc(x,X+1,Y+2,w-2,h-2,"#efe3c2");rc(x,X+1,Y+2,w-2,1,"#d9c9a0");
  for(let i=0;i<5;i++){rc(x,X+w/2-1,Y+5+i*(h/6|0),2+(i%2),(h/9|0)+1,"#1a1218")}rc(x,X+w-4,Y+h-6,3,3,"#c83a3a");}
function lantern(x,X,Y,t){ for(let y=Y-12;y<Y+26;y++)for(let XX=X-16;XX<X+18;XX++){const d=Math.hypot(XX-X-1,y-Y-6)/(17+Math.sin(t*7)*1);if(d<1&&bay(XX,y)>d){x.fillStyle="rgba(255,190,90,.35)";x.fillRect(XX,y,1,1)}}
  rc(x,X-3,Y,8,1,"#2a1a12");rc(x,X-4,Y+1,10,1,"#4a2a1a");rc(x,X-3,Y+2,8,10,"#ffd98a");rc(x,X-1,Y+4,4,6,"#fff2c0");rc(x,X-3,Y+2,1,10,"#e0a040");rc(x,X+4,Y+2,1,10,"#e0a040");rc(x,X-3,Y+7,8,1,"#2a1a12");rc(x,X-4,Y+12,10,1,"#4a2a1a");rc(x,X-2,Y+13,6,1,"#2a1a12");}
function books(x,X,Y,n,seed,spread){ const cols=["#8a3a2a","#2f5d3a","#3e6bb5","#e3b341","#6a2a5c","#c0733a","#1b6a6a","#a8a8b8"];let yy=Y;for(let i=0;i<n;i++){const w=14+((seed*7+i*5)%7),h=3+((seed+i*3)%2),off=((seed*3+i*7)%spread)-(spread>>1);const c=cols[(seed+i*3)%8];rc(x,X+off,yy-h,w,h,c);rc(x,X+off,yy-h,w,1,"#ffffff40");rc(x,X+off+w-2,yy-h+1,2,h-1,"#f1e6c8");rc(x,X+off+2,yy-h+1,3,1,"#e3b341");yy-=h}}
function bookFlat(x,X,Y,c,w=12){rc(x,X,Y,w,4,c);rc(x,X,Y,w,1,"#ffffff40");rc(x,X+w-2,Y+1,2,3,"#f1e6c8")}
function bookTilt(x,X,Y,c){for(let i=0;i<10;i++){rc(x,X+i,Y-(i>>1),1,4,c)}rc(x,X,Y,10,1,"#ffffff30")}
function tatami(x,Y0,W,H){ for(let y=Y0;y<Y0+H;y++)for(let X=0;X<W;X++){const k=bay(X,y);rc(x,X,y,1,1,(y%2? (k<.4?"#b6b068":"#a9a45e") : (k<.5?"#b6b068":"#bdb870")))}
  for(let X=0;X<W;X+=52){rc(x,X,Y0,1,H,"#3a3a22");rc(x,X+1,Y0,1,H,"#6a6a3a")}
  for(let y=Y0+24;y<Y0+H;y+=24){rc(x,0,y,W,1,"#3a3a22");rc(x,0,y+1,W,1,"#6a6a3a")}}
function mountain(x,X,Y,w,h,body,snow){for(let i=0;i<w;i++){const d=Math.abs(i-w/2)/(w/2);const hh=Math.round(h*(1-d)**1.1);rc(x,X+i,Y+h-hh,1,hh,body);if(hh>h*.62&&snow)rc(x,X+i,Y+h-hh,1,Math.round(hh-h*.62)+(i%3===0?1:0),snow)}}
function pine(x,X,Y,c){rc(x,X+2,Y+8,1,3,"#3a2a1a");rc(x,X+2,Y,1,2,c);rc(x,X+1,Y+2,3,2,c);rc(x,X,Y+4,5,2,c);rc(x,X-1,Y+6,7,2,c)}
function windowView(x,X,Y,w,h,variant,t){
  const pal={day:["#7ab6ea","#bfe0f4","#f8e8c0"],night:["#10163a","#2a2c62","#6a4a82"],mist:["#a8b8c4","#c9d3d8","#e6e8e0"]}[variant];
  for(let y=0;y<h;y++)for(let i=0;i<w;i++){const k=y/h+(bay(i,y)-.5)*.4;rc(x,X+i,Y+y,1,1,k<.45?pal[0]:k<.8?pal[1]:pal[2])}
  if(variant==="day"){ell(x,X+w-8,Y+7,4,4,"#fff4c0")}
  if(variant==="night"){ell(x,X+w-8,Y+7,3,3,"#fff2c8");ell(x,X+w-7,Y+6,2,2,pal[0]);for(let i=0;i<8;i++)rc(x,X+2+(i*7)%(w-4),Y+1+(i*5)%10,1,1,"#fff")}
  const m1=variant==="night"?"#2a2850":variant==="mist"?"#8a9aa6":"#6a86b0",m2=variant==="night"?"#1a1840":variant==="mist"?"#6a7a86":"#4a6690";
  mountain(x,X-2,Y+h-26,w*.8,26,m1,variant==="night"?"#c0c8e8":"#f4f6fa");mountain(x,X+w*.35,Y+h-18,w*.7,18,m2,variant==="night"?"#a0a8d0":"#e0e6f0");
  rc(x,X,Y+h-9,w,9,variant==="night"?"#14162e":variant==="mist"?"#7a8a88":"#3f6a48");
  pine(x,X+3,Y+h-14,variant==="night"?"#0e1a22":"#1f4a34");pine(x,X+w-9,Y+h-16,variant==="night"?"#0e1a22":"#1f4a34");
  if(variant==="mist"){for(let i=0;i<3;i++){const o=Math.sin(t*.5+i)*3;rc(x,X+o+3,Y+h-14+i*4,w-8,2,"rgba(255,255,255,.5)")}}
  if(variant==="night"){for(let i=0;i<14;i++){const sx=X+((i*9+t*6)%w),sy=Y+((i*7+t*10)%h);rc(x,sx,sy,1,1,"#fff")}}
  // рама сёдзи
  rc(x,X-2,Y-2,w+4,2,"#4a2a18");rc(x,X-2,Y+h,w+4,2,"#4a2a18");rc(x,X-2,Y,2,h,"#4a2a18");rc(x,X+w,Y,2,h,"#4a2a18");rc(x,X+w/2-1,Y,2,h,"#4a2a18");rc(x,X,Y+h/2,w,1,"#4a2a18");
}
function teaSet(x,X,Y,t){rc(x,X,Y+3,8,5,"#2a2a32");rc(x,X+1,Y+1,6,2,"#2a2a32");rc(x,X+7,Y+3,3,1,"#2a2a32");rc(x,X-2,Y+4,2,3,"#2a2a32");rc(x,X+3,Y,2,1,"#5a5a6a");rc(x,X+1,Y+3,2,1,"#5a5a6a");
  rc(x,X+12,Y+5,5,3,"#e8e4d8");rc(x,X+12,Y+5,5,1,"#fff");
  for(let i=0;i<4;i++)rc(x,X+4+Math.round(Math.sin(t*2+i)*1.5),Y-2-i*2,1,1,"rgba(255,255,255,.6)")}
function incense(x,X,Y,t){rc(x,X,Y+4,6,2,"#3a2a1a");rc(x,X+2,Y,1,5,"#8a5a30");rc(x,X+2,Y-1,1,1,"#ff6a3a");for(let i=0;i<9;i++)rc(x,X+2+Math.round(Math.sin(t*1.6+i*.7)*(1+i*.18)),Y-3-i*2,1,1,"rgba(230,230,240,"+(0.7-i*.06)+")")}
function bonsai(x,X,Y){rc(x,X,Y+7,10,4,"#c9805a");rc(x,X+1,Y+7,8,1,"#e0a070");rc(x,X+4,Y+3,2,5,"#4a2a18");ell(x,X+3,Y+2,3,2,"#3f7a48");ell(x,X+8,Y+1,3,2,"#4f9a58");ell(x,X+5,Y-1,3,2,"#5fb068");}

export function drawScene(x,t,variant,state){
  const night=variant==="night";
  // стена (штукатурка + деревянные балки)
  for(let y=0;y<70;y++)for(let X=0;X<130;X++){const k=bay(X,y);rc(x,X,y,1,1,night?(k<.5?"#4a3a3a":"#42332f"):(k<.5?"#d9c9a0":"#cfbd92"))}
  for(let X=0;X<130;X+=2)if((X*7)%5===0)rc(x,X,((X*13)%60)+4,1,1,night?"#3a2c2a":"#bfae84");
  rc(x,0,0,130,6,"#3a2412");rc(x,0,5,130,1,"#6b4423");rc(x,0,60,130,4,"#3a2412");rc(x,0,60,130,1,"#6b4423");rc(x,0,0,5,64,"#3a2412");rc(x,125,0,5,64,"#3a2412");rc(x,1,6,1,54,"#6b4423");rc(x,126,6,1,54,"#6b4423");
  for(let X=30;X<100;X+=34){rc(x,X,6,3,54,"#4a2e18");rc(x,X,6,1,54,"#6b4423")}
  // окно с горами (сёдзи)
  windowView(x,86,12,34,34,variant,t);
  // свиток и мечи
  scroll(x,12,9,13,26);
  swords(x,32,16);
  rc(x,32,24,32,2,"#4a2a18");rc(x,32,24,32,1,"#6b4423");
  // доспех на стойке (за мудрецом слева)
  // пол — татами
  tatami(x,64,130,48);
  rc(x,0,64,130,2,"#2a1a0e");rc(x,0,66,130,1,"#4a3018");
  armor(x,7,37);
  // книги хаотично
  books(x,100,100,9,3,8);books(x,112,100,6,5,6);books(x,100,92,4,1,4);bookTilt(x,102,82,"#3e6bb5");
  books(x,10,100,7,2,6);books(x,24,100,4,6,6);bookFlat(x,18,96,"#e3b341",14);bookFlat(x,4,95,"#1b6a6a",12);bookTilt(x,24,92,"#c0733a");
  bookFlat(x,78,98,"#6a2a5c",14);bookFlat(x,82,94,"#8a3a2a",12);bookFlat(x,48,100,"#2f5d3a",13);bookFlat(x,6,88,"#a8a8b8",10);
  rc(x,70,96,12,4,"#f1e6c8");rc(x,70,96,6,4,"#e8dcb8");rc(x,75,96,1,4,"#8a3a2a"); // раскрытая книга
  // чайный набор, благовония, бонсай
  teaSet(x,92,92,t);incense(x,66,98,t);bonsai(x,116,76);
  // фонарь на полу
  rc(x,75,6,1,6,"#2a1a12");lantern(x,75,12,t);
  // мудрец
  drawSage(x,state,33,40,1,t);
  // атмосферные частицы
  for(let i=0;i<16;i++){const px=(i*37+t*4)%130,py=10+(i*23)%90+Math.sin(t+i)*2;rc(x,px,py,1,1,night?"#fff0b0":"#fff8d8")}
}

export const SCENE_W = 130;
export const SCENE_H = 112;
export type SageState = "meditate" | "notice" | "speak" | "think" | "read" | "write";
export type SceneVariant = "day" | "night" | "mist";

// Время суток: утром туман, днём светло, вечером и ночью звёзды.
export function sceneVariant(d = new Date()): SceneVariant {
  const h = d.getHours();
  if (h >= 5 && h < 9) return "mist";
  if (h >= 9 && h < 18) return "day";
  return "night";
}

// Голова мудреца в круглой рамке чата.
export function drawSageHead(ctx: CanvasRenderingContext2D, state: SageState, t: number) {
  ctx.fillStyle = "#2a1f1c";
  ctx.fillRect(0, 0, 28, 28);
  // окно 28×28 с лицом по центру: от макушки до рта и верха бороды (в круге обрезаются только углы)
  drawSage(ctx, state, -18, 1, 1, t);
}
