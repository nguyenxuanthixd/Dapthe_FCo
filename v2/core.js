/* ---------- V2: lõi tính toán (FCOV2) ----------
   Độc lập với V1: không đọc app_bao_vo, thay_dep; không đụng giao diện; không ghi hay sửa dữ liệu gốc.
   Quy ước phiên: acc × cấp × (session_id nếu có, không thì ngày + giờ ghi ở đầu dây). Dây mới sau mỗi kèo chính hoặc khi đổi vạch mồi.
   Mọi đặc trưng của một lượt chỉ dùng các lượt TRƯỚC nó; bảng lịch sử chỉ cập nhật khi phiên đã khép. */
(function(root,make){const M=make();if(typeof module==='object'&&module.exports)module.exports=M;else root.FCOV2=M})(typeof window!=='undefined'?window:this,function(){
const VER='2.0.0',MIN_N=30,K_LIFT=3,K_BASE=200,MIN_BLOCKS=10,MIN_TRAIN=150,LAMS=[30,100,300,1000,3000],MAXL=5;
const clip=(x,a,b)=>Math.max(a,Math.min(b,x)),lgt=p=>Math.log(p/(1-p)),sig=z=>1/(1+Math.exp(-z)),PC=p=>clip(p,1e-4,1-1e-4);
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
const sd=a=>{if(a.length<2)return 0;const m=mean(a);return Math.sqrt(a.reduce((s,x)=>s+(x-m)*(x-m),0)/a.length)};
function wilson(k,n,z=1.959964){if(!n)return[0,1];const p=k/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return[Math.max(0,c-h),Math.min(1,c+h)]}
function pbTail(ps,w){ // P(X>=w), P(X<=w) chính xác của tổng Bernoulli khác xác suất
  let P=new Float64Array(w+2);P[0]=1;let top=0; // P[w+1] gộp mọi giá trị > w
  for(const p of ps){for(let i=Math.min(top+1,w+1);i>=0;i--){const stay=i===w+1?P[i]:P[i]*(1-p),up=i>0?P[i-1]*p:0;P[i]=stay+up}top++}
  let lo=0;for(let i=0;i<=w;i++)lo+=P[i];return{hi:clip(1-lo+P[w],0,1),lo:clip(lo,0,1)}}
function bhq(ps){const m=ps.length,ix=ps.map((p,i)=>[p,i]).sort((a,b)=>a[0]-b[0]),q=new Array(m);let mn=1;for(let r=m;r>=1;r--){const [p,i]=ix[r-1];mn=Math.min(mn,p*m/r);q[i]=mn}return q}
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/* ===== 1. Phân phiên, phân dây ===== */
const gOf=r=>r.acc_id+'|'+r.cap_hien_tai;
function blockKey(r){if(r.session_id)return 's'+r.session_id;if(r.timestamp!=null){const d=new Date(r.timestamp),z=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())} ${z(d.getHours())}h`}return '?'+(r.gio==null?'':r.gio)}
function newSeg(){return{n:0,run:[],mem:{},v:null}}
function newBlock(key,ts,prev){return{key,ts,n:0,w:0,E:0,ys:[],es:[],drops:[],streaks:[],cur:0,seg:newSeg(),segNo:0,prevLift:prev}}
const tk=(run,L)=>run.length>=L?L+':'+run.slice(-L).join(''):null;
// Tỷ số lên/kỳ vọng, co dần: đuôi dài kéo về đuôi ngắn hơn, đuôi 1 con kéo về 1. Nhờ vậy đuôi dài ít mẫu không tự thành "đẹp".
function chain(tab,run,upto=MAXL){let r=1;const out=[];for(let L=1;L<=Math.min(upto,run.length);L++){const c=tab[tk(run,L)];if(c)r=(c.w+K_LIFT*r)/(c.E+K_LIFT);out.push({L,key:run.slice(-L).join(''),n:c?c.n:0,w:c?c.w:0,E:c?c.E:0,lift:r})}return{lift:r,steps:out}}
const status=(seg,L)=>{const k=tk(seg.run,L);if(!k)return null;const m=seg.mem[k];return !m?'moi':m.w>0?'len':'xit'};
const FEATS=['duoi2_len','duoi2_xit','duoi2_dau','duoi3_len','duoi3_xit','lichsu','xitlien','xit_sophien','len10','len20','hoi3','phantan5','doihoi','xuhuong','xenke','laplai','phienhen','vitri','phientruoc'];
const FEAT_LB={duoi2_len:'Đuôi 2 con từng lên trong dây này',duoi2_xit:'Đuôi 2 con mới chỉ toàn xịt',duoi2_dau:'Đuôi 2 con lặp lần đầu sau khi lên',duoi3_len:'Đuôi 3 con từng lên trong dây này',duoi3_xit:'Đuôi 3 con mới chỉ toàn xịt',lichsu:'Đuôi 1–5 con ở các phiên trước (đã co)',xitlien:'Số con đang xịt liền',xit_sophien:'Dây đang dài hay ngắn so với phiên này',len10:'Số lần lên trong 10 lượt gần nhất',len20:'Số lần lên trong 20 lượt gần nhất',hoi3:'Cấp hồi 3 lượt gần nhất so với cả phiên',phantan5:'Độ phân tán cấp hồi 5 lượt',doihoi:'Cấp hồi 3 lượt so với 10 lượt',xuhuong:'Chuỗi hồi tăng / giảm dần',xenke:'Chuỗi hồi xen kẽ',laplai:'Hai con cuối trùng nhau',phienhen:'Phiên này đang lên nhiều / ít hơn mức cơ sở',vitri:'Đã đập bao lâu trong phiên',phientruoc:'Phiên trước hên hay xui'};
function featOf(B,p0){const S=B.seg,run=S.run,s2=status(S,2),s3=status(S,3),m2=S.mem[tk(run,2)],d=B.drops,d3=d.slice(-3),d5=d.slice(-5),d10=d.slice(-10),n=B.ys.length;
  const lastN=k=>{const a=B.ys.slice(-k),e=B.es.slice(-k);return a.length?a.reduce((x,y)=>x+y,0)-e.reduce((x,y)=>x+y,0):0};
  const avg=B.streaks.length?mean(B.streaks):null,r3=run.slice(-3);
  return{duoi2_len:s2==='len'?1:0,duoi2_xit:s2==='xit'?1:0,duoi2_dau:m2&&m2.w>0&&m2.since===0?1:0,duoi3_len:s3==='len'?1:0,duoi3_xit:s3==='xit'?1:0,lichsu:0,xitlien:Math.log1p(run.length),xit_sophien:avg==null?0:clip((B.cur-avg)/(avg+3),-3,3),
    len10:lastN(10),len20:lastN(20),hoi3:d.length>=5?mean(d3)-mean(d):0,phantan5:d5.length>=3?sd(d5):0,doihoi:d.length>=6?mean(d3)-mean(d10):0,
    xuhuong:r3.length===3?(r3[0]<r3[1]&&r3[1]<r3[2]?1:r3[0]>r3[1]&&r3[1]>r3[2]?-1:0):0,xenke:r3.length===3&&r3[0]===r3[2]&&r3[0]!==r3[1]?1:0,laplai:run.length>=2&&run[run.length-1]===run[run.length-2]?1:0,
    phienhen:Math.log((B.w+2)/(B.E+2)),vitri:Math.log1p(n),phientruoc:Math.log(B.prevLift||1)}}
// Giả thuyết khai báo sẵn (không thêm bớt theo dữ liệu): mỗi dòng là một câu hỏi có/không trước lượt ép
const HYP=[
 ['A','duoi2_len','Đuôi 2 con từng lên trong dây này',r=>r.s2==='len'],['A','duoi2_dau','Đuôi 2 con lặp lần đầu sau khi lên',r=>r.x.duoi2_dau===1],['A','duoi2_xit','Đuôi 2 con mới chỉ toàn xịt',r=>r.s2==='xit'],
 ['A','duoi3_len','Đuôi 3 con từng lên trong dây này',r=>r.s3==='len'],['A','duoi3_xit','Đuôi 3 con mới chỉ toàn xịt',r=>r.s3==='xit'],['A','duoi45_len','Đuôi 4–5 con từng lên trong dây này',r=>r.s4==='len'||r.s5==='len'],
 ['A','lichsu_cao','Đuôi hay lên ở các phiên trước (đã co, từ ×1,15)',r=>r.x.lichsu>=Math.log(1.15)],['A','lichsu_thap','Đuôi ít lên ở các phiên trước (đã co, dưới ×0,87)',r=>r.x.lichsu<=-Math.log(1.15)],
 ['B','xit13','Đã xịt liền 1–3 con',r=>r.runL>=1&&r.runL<=3],['B','xit49','Đã xịt liền 4–9 con',r=>r.runL>=4&&r.runL<=9],['B','xit10','Đã xịt liền từ 10 con',r=>r.runL>=10],['B','nong10','Lên từ 2 lần trong 10 lượt gần nhất',r=>r.n10===10&&r.w10>=2],['B','lanh20','Chưa lên lần nào trong 20 lượt gần nhất',r=>r.n20===20&&r.w20===0],['B','daihon','Dây đang dài hơn trung bình của phiên',r=>r.avg!=null&&r.cur>r.avg],
 ['C','tang','Ba con hồi tăng dần',r=>r.x.xuhuong===1],['C','giam','Ba con hồi giảm dần',r=>r.x.xuhuong===-1],['C','xenke','Ba con hồi xen kẽ (a-b-a)',r=>r.x.xenke===1],['C','trung','Hai con cuối trùng nhau',r=>r.x.laplai===1],['C','hoisau','Ba lượt gần nhất hồi sâu hơn cả phiên',r=>r.nd>=5&&r.x.hoi3<=-0.5],['C','hoinong','Ba lượt gần nhất hồi nông hơn cả phiên',r=>r.nd>=5&&r.x.hoi3>=0.5],
 ['D','phien_hen','Phiên này đang hên (từ 15 lượt, từ ×1,3)',r=>r.bn>=15&&r.bw/Math.max(.01,r.bE)>=1.3],['D','phien_xui','Phiên này đang xui (từ 15 lượt, dưới ×0,7)',r=>r.bn>=15&&r.bw/Math.max(.01,r.bE)<=0.7],['D','sau_hen','Phiên trước hên',r=>r.x.phientruoc>=Math.log(1.15)],['D','dau_phien','10 lượt đầu phiên',r=>r.bn<10]
].map(([nhom,id,ten,f])=>({nhom,id,ten,f}));

/* Duyệt một nhóm acc × cấp theo đúng thứ tự ghi; trả về từng lượt kèm đặc trưng có TRƯỚC lượt đó */
function walk(recs,rate,next){
  const rows=[],HT={},BS={},blocks=[];let B=null,prevLift=1;
  const p0Of=(r,main)=>{const v=r.so_vach!=null?Math.min(5,r.so_vach):5,t=clip(rate(r.cap_hien_tai)*v/5,.0005,.9995),c=BS[(main?'c':'m')+v];return{t,p:c?(c.w+K_BASE*t)/(c.n+K_BASE):t,k:(main?'c':'m')+v}};
  const close=()=>{if(!B)return;Object.entries(B.tail||{}).forEach(([k,c])=>{const h=HT[k]||(HT[k]={n:0,w:0,E:0});h.n+=c.n;h.w+=c.w;h.E+=c.E});Object.entries(B.bs||{}).forEach(([k,c])=>{const h=BS[k]||(BS[k]={n:0,w:0});h.n+=c.n;h.w+=c.w});if(B.n>=10)prevLift=(B.w+2)/(B.E+2)};
  const open=(key,ts)=>{close();B=newBlock(key,ts,prevLift);B.tail={};B.bs={};B.i=blocks.length;blocks.push(B)};
  const describe=(r,main)=>{const P=p0Of(r,main),S=B.seg,x=featOf(B,P.p),c=chain(HT,S.run);x.lichsu=Math.log(c.lift);const a10=B.ys.slice(-10),a20=B.ys.slice(-20),sum=a=>a.reduce((p,q)=>p+q,0);
    return{blk:B.i,key:B.key,seg:B.segNo,ts:B.ts,ts_giay:r.ts_giay||null,main,v:r.so_vach,p0:P.p,tb:P.t,has:S.n>0,runL:S.run.length,run:S.run.slice(-8),x,s2:status(S,2),s3:status(S,3),s4:status(S,4),s5:status(S,5),n10:a10.length,w10:sum(a10),n20:a20.length,w20:sum(a20),avg:B.streaks.length?mean(B.streaks):null,cur:B.cur,nd:B.drops.length,bn:B.n,bw:B.w,bE:B.E,chain:c.steps}};
  recs.forEach((r,i)=>{const key=blockKey(r);if(!B||B.key!==key)open(key,r.timestamp);const main=r.loai==='chinh';
    if(!main){if(B.seg.v!=null&&r.so_vach!==B.seg.v){B.seg=newSeg();B.segNo++}B.seg.v=r.so_vach}
    const row=describe(r,main);row.i=i;row.y=r.ket_qua;row.drop=r.ve_cap;rows.push(row);
    // --- từ đây mới dùng kết quả của lượt này ---
    const bs=B.bs[(main?'c':'m')+(r.so_vach!=null?Math.min(5,r.so_vach):5)]||(B.bs[(main?'c':'m')+(r.so_vach!=null?Math.min(5,r.so_vach):5)]={n:0,w:0});bs.n++;bs.w+=r.ket_qua;
    if(main){B.seg=newSeg();B.segNo++;return}
    const S=B.seg;for(let L=1;L<=MAXL;L++){const k=tk(S.run,L);if(!k)break;const m=S.mem[k]||(S.mem[k]={n:0,w:0,since:0});m.n++;if(r.ket_qua){m.w++;m.since=0}else m.since++;const t=B.tail[k]||(B.tail[k]={n:0,w:0,E:0});t.n++;t.w+=r.ket_qua;t.E+=row.p0}
    S.n++;B.n++;B.w+=r.ket_qua;B.E+=row.p0;B.ys.push(r.ket_qua);B.es.push(row.p0);
    if(r.ket_qua){S.run=[];B.streaks.push(B.cur);B.cur=0}else{S.run=S.run.concat(r.ve_cap);B.drops.push(r.ve_cap);B.cur++}});
  let now=null;
  if(next){if(!B||next.newBlock)open('(phiên mới)',null);const mk=(v,main)=>{const keep=B.seg;if(!main&&keep.v!=null&&v!==keep.v)B.seg=newSeg();const r=describe({cap_hien_tai:next.lv,so_vach:v},main);B.seg=keep;return r};
    now={moi:mk(next.v,false),chinh:mk(next.vm,true),block:{key:B.key,n:B.n,w:B.w,E:B.E,streaks:B.streaks.slice(),cur:B.cur,drops:B.drops.slice(),segNo:B.segNo},mem:B.seg.mem,run:B.seg.run.slice(),blkNew:!!next.newBlock}}
  return{rows,blocks:blocks.map(b=>({i:b.i,key:b.key,ts:b.ts,n:b.n,w:b.w,E:b.E})),now}}
function groups(records){const G={};records.forEach(r=>{if(r.cap_hien_tai==null||r.ket_qua==null||(r.loai!=='moi'&&r.loai!=='chinh'))return;(G[gOf(r)]||(G[gOf(r)]=[])).push(r)});Object.values(G).forEach(a=>a.sort((x,y)=>(x.thu_tu??0)-(y.thu_tu??0)));return G}

/* ===== 2. Mô hình: logistic có phạt L2, học phần LỆCH so với mức cơ sở (offset = logit(p0)) ===== */
function solve(A,b){const n=b.length;for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;[A[c],A[p]]=[A[p],A[c]];[b[c],b[p]]=[b[p],b[c]];const d=A[c][c]||1e-12;for(let r=c+1;r<n;r++){const f=A[r][c]/d;if(!f)continue;for(let k=c;k<n;k++)A[r][k]-=f*A[c][k];b[r]-=f*b[c]}}for(let c=n-1;c>=0;c--){for(let k=c+1;k<n;k++)b[c]-=A[c][k]*b[k];b[c]/=A[c][c]||1e-12}return b}
function fit(rows,lam,wantCov){const d=FEATS.length,mu=new Array(d).fill(0),sg=new Array(d).fill(0),n=rows.length;
  rows.forEach(r=>FEATS.forEach((f,j)=>mu[j]+=r.x[f]/n));rows.forEach(r=>FEATS.forEach((f,j)=>{const z=r.x[f]-mu[j];sg[j]+=z*z/n}));for(let j=0;j<d;j++)sg[j]=Math.sqrt(sg[j])||0;
  const X=rows.map(r=>{const v=new Float64Array(d+1);v[0]=1;FEATS.forEach((f,j)=>v[j+1]=sg[j]>1e-9?(r.x[f]-mu[j])/sg[j]:0);return v}),off=rows.map(r=>lgt(PC(r.p0)));
  let b=new Array(d+1).fill(0);
  for(let it=0;it<12;it++){const H=Array.from({length:d+1},()=>new Array(d+1).fill(0)),g=new Array(d+1).fill(0);
    for(let i=0;i<n;i++){const v=X[i];let z=off[i];for(let j=0;j<=d;j++)z+=b[j]*v[j];const p=sig(z),w=p*(1-p),e=rows[i].y-p;for(let j=0;j<=d;j++){g[j]+=e*v[j];const wv=w*v[j];for(let k=j;k<=d;k++)H[j][k]+=wv*v[k]}}
    for(let j=0;j<=d;j++){const l=j?lam:10;g[j]-=l*b[j];H[j][j]+=l;for(let k=0;k<j;k++)H[j][k]=H[k][j]}
    const s=solve(H,g);let mx=0;for(let j=0;j<=d;j++){b[j]+=s[j];mx=Math.max(mx,Math.abs(s[j]))}if(mx<1e-6)break}
  let cov=null;if(wantCov){const H=Array.from({length:d+1},(_,j)=>{const a=new Array(d+1).fill(0);a[j]=j?lam:10;return a});for(let i=0;i<n;i++){const v=X[i];let z=off[i];for(let j=0;j<=d;j++)z+=b[j]*v[j];const p=sig(z),w=p*(1-p);for(let j=0;j<=d;j++)for(let k=0;k<=d;k++)H[j][k]+=w*v[j]*v[k]}
    cov=Array.from({length:d+1},(_,j)=>{const e=new Array(d+1).fill(0);e[j]=1;return solve(H.map(r=>r.slice()),e)})}
  return{b,mu,sg,lam,n,cov}}
function predCI(m,r){const v=[1].concat(FEATS.map((f,j)=>m.sg[j]>1e-9?clip((r.x[f]-m.mu[j])/m.sg[j],-4,4):0));let z=lgt(PC(r.p0)),q=0;for(let j=0;j<v.length;j++){z+=m.b[j]*v[j];for(let k=0;k<v.length;k++)q+=v[j]*v[k]*m.cov[j][k]}const se=Math.sqrt(Math.max(0,q));return[sig(z-1.96*se),sig(z+1.96*se)]}
function pred(m,r){let z=lgt(PC(r.p0))+m.b[0];FEATS.forEach((f,j)=>{if(m.sg[j]>1e-9)z+=m.b[j+1]*clip((r.x[f]-m.mu[j])/m.sg[j],-4,4)});return sig(z)}
const llOf=(p,y)=>{p=PC(p);return y?-Math.log(p):-Math.log(1-p)};
const trainable=r=>!r.main&&r.has;
function train(rows,wantCov){ // chọn độ phạt bằng 30% phiên CUỐI của chính tập học, rồi học lại trên toàn tập học
  const T=rows.filter(trainable);if(T.length<MIN_TRAIN)return null;const bs=[...new Set(T.map(r=>r.blk))],cut=bs[Math.max(1,Math.floor(bs.length*.7))],a=T.filter(r=>r.blk<cut),v=T.filter(r=>r.blk>=cut);
  let best=LAMS[LAMS.length-1],bl=Infinity;if(a.length>=80&&v.length>=30)LAMS.forEach(l=>{const m=fit(a,l),s=mean(v.map(r=>llOf(pred(m,r),r.y)));if(s<bl-1e-9){bl=s;best=l}});
  return fit(T,best,wantCov)}

/* ===== 3. V1 chạy lại đúng luật "Dây đẹp – vô được" để so (chỉ đọc) ===== */
function v1Replay(recs,rate,o){o=Object.assign({N:10,R:1.5,P:.15,WN:15,WR:1.3,MIN:20},o||{});
  const pois=(k,m)=>{if(k<=0)return 1;let p=Math.exp(-m),c=p;for(let i=1;i<k;i++){p*=m/i;c+=p}return Math.max(0,1-c)};
  const tails=t=>{const a=[];for(const n of[2,3,4])if(t.length>=n)a.push(t.slice(-n).join(','));return a},keys=t=>{const a=tails(t);for(const n of[2,3])if(t.length>=n+1)a.push('F'+t[0]+'|'+t.slice(-n).join(','));return a};
  const G={},ATT=[];let tw=0,tE=0,good=[],weak=[],tail=[],dong=null,snapDone=false;const out=[];
  const learn=()=>{const R=tE?tw/tE:1;good=Object.values(G).map(g=>({k:g.k,n:g.n,w:g.w,raw:g.w/Math.max(.01,g.E)/R,p:pois(g.w,g.E*R)})).filter(g=>g.n>=o.N&&g.raw>=o.R&&g.p<o.P).sort((x,y)=>x.p-y.p);
    const gt=new Set(good.filter(g=>g.k[0]!=='F').map(g=>g.k)),FG={};let t=[];ATT.forEach(a=>{if(a.L0)t=[];if(t.length&&tails(t).some(k=>gt.has(k))){const g=FG[t[0]]||(FG[t[0]]={n:0,w:0,E:0});g.n++;g.w+=a.y;g.E+=a.e}t=a.y?[]:t.concat(a.d)});
    weak=Object.entries(FG).filter(([k,g])=>g.n>=o.WN&&g.w/Math.max(.01,g.E)/R<o.WR).map(([k])=>k)};
  const EB={};let eCur=0;const erfc=x=>{const t=1/(1+.5*x);return t*Math.exp(-x*x-1.26551223+t*(1.00002368+t*(.37409196+t*(.09678418+t*(-.18628806+t*(.27886807+t*(-1.13520398+t*(1.48851587+t*(-.82215223+t*.17087277)))))))))};
  // mốc "dây quá dài" của V1: 10% dây kéo dài tới đó, theo tỷ lệ thật của số vạch nếu đủ 30 lượt
  const pbNow=v=>{const tr=rate(recs[0]?recs[0].cap_hien_tai:6),vv=Math.min(5,v||5),base=Math.min(.95,tr*vv/5),g=EB[Math.round(vv*2)/2];if(g&&g.n>=30)return Math.min(.95,(g.s+10*base)/(g.n+10));
    const n=ATT.length;if(n>=50){const vr=Math.max(1e-9,tE*(1-Math.min(.95,tE/n))),z=Math.abs(tw-tE)/Math.sqrt(vr);if(erfc(z/Math.SQRT2)<.1)return Math.min(.95,base*clip(tw/tE,.7,1.5))}return Math.min(.95,base*clip((tw+3)/Math.max(.01,tE-eCur+3),.8,1.2))};
  const look=v=>{const cL=tail.length,pb=clip(pbNow(v),.001,.95),Lmax=Math.ceil(Math.log(.1)/Math.log(1-pb));
    if(cL===0||cL>=Lmax||ATT.length<o.MIN)return{go:false,hit:null};const ck=keys(tail),c=cL>2?good.find(g=>g.k[0]==='F'&&ck.includes(g.k)):null,t=cL>1?good.find(g=>g.k[0]!=='F'&&ck.includes(g.k)):null;
    const hit=c||(t&&!c&&weak.includes(String(tail[0]))?null:t)||null;return{go:!!hit,hit}};
  let started=false;
  recs.forEach(r=>{if(r.dong!==dong){dong=r.dong;tail=[];eCur=0}if(!started){learn();started=true}
    out.push(look(r.so_vach));const e=rate(r.cap_hien_tai)*Math.min(5,r.so_vach!=null?r.so_vach:5)/5,y=r.ket_qua;
    keys(tail).forEach(k=>{const g=G[k]||(G[k]={k,n:0,w:0,E:0});g.n++;g.w+=y;g.E+=e});ATT.push({L0:tail.length===0,y,e,d:r.ve_cap});tw+=y;tE+=e;{const k=Math.round(Math.min(5,r.so_vach!=null?r.so_vach:5)*2)/2,g=EB[k]||(EB[k]={n:0,s:0});g.n++;g.s+=y}
    if(y){tail=[];eCur=0;learn()}else{tail=tail.concat(r.ve_cap);eCur+=e}});
  if(o.next){if(o.next.newLine)tail=[];out.next=look(o.next.v)}return out}

/* ===== 4. Đánh giá ===== */
function auc(ps,ys){const n1=ys.reduce((a,b)=>a+b,0),n0=ys.length-n1;if(!n1||!n0)return NaN;const ix=ps.map((p,i)=>i).sort((a,b)=>ps[a]-ps[b]);let s=0;for(let i=0;i<ix.length;){let j=i;while(j<ix.length&&ps[ix[j]]===ps[ix[i]])j++;const rk=(i+j+1)/2;for(let k=i;k<j;k++)if(ys[ix[k]])s+=rk;i=j}return(s-n1*(n1+1)/2)/(n1*n0)}
function score(rows,f){const ps=rows.map(f),ys=rows.map(r=>r.y),n=rows.length;if(!n)return null;const w=ys.reduce((a,b)=>a+b,0);
  const ix=ps.map((p,i)=>i).sort((a,b)=>ps[a]-ps[b]),bins=[],Q=5;for(let q=0;q<Q;q++){const s=ix.slice(Math.floor(n*q/Q),Math.floor(n*(q+1)/Q));if(s.length)bins.push({n:s.length,p:mean(s.map(i=>ps[i])),y:mean(s.map(i=>ys[i]))})}
  return{n,w,rate:w/n,pbar:mean(ps),auc:auc(ps,ys),brier:mean(ps.map((p,i)=>(p-ys[i])**2)),ll:mean(ps.map((p,i)=>llOf(p,ys[i]))),bins,ece:bins.reduce((a,b)=>a+b.n/n*Math.abs(b.p-b.y),0)}}
function boot(rows,fa,fb,reps=1000,seed=7){ // bootstrap theo PHIÊN: mức giảm log loss của A so với B
  const by={};rows.forEach(r=>{const g=by[r.blk]||(by[r.blk]={n:0,d:0});g.n++;g.d+=llOf(fb(r),r.y)-llOf(fa(r),r.y)});const K=Object.values(by),R=rng(seed),v=[];if(K.length<3)return null;
  for(let i=0;i<reps;i++){let n=0,d=0;for(let j=0;j<K.length;j++){const k=K[Math.floor(R()*K.length)];n+=k.n;d+=k.d}v.push(d/n)}v.sort((a,b)=>a-b);const N=rows.length,D=K.reduce((a,k)=>a+k.d,0);
  return{d:D/N,lo:v[Math.floor(reps*.025)],hi:v[Math.floor(reps*.975)],win:K.filter(k=>k.d>0).length,blocks:K.length}}
function bootAuc(rows,f,reps=300,seed=9){const by={};rows.forEach(r=>(by[r.blk]||(by[r.blk]=[])).push(r));const K=Object.values(by),R=rng(seed),v=[];if(K.length<3)return null;for(let i=0;i<reps;i++){const s=[];for(let j=0;j<K.length;j++)s.push(...K[Math.floor(R()*K.length)]);const a=auc(s.map(f),s.map(r=>r.y));if(Number.isFinite(a))v.push(a)}v.sort((a,b)=>a-b);return[v[Math.floor(v.length*.025)],v[Math.floor(v.length*.975)]]}
/* Cuốn chiếu: học các phiên trước, đoán trọn phiên kế; không bao giờ dùng kết quả của phiên đang đoán để chỉnh mô hình */
function walkForward(recs,rate,o){o=Object.assign({minBlocks:MIN_BLOCKS,reps:1000},o||{});const W=walk(recs,rate),V1=v1Replay(recs,rate),out=[],lams=[];
  for(let k=o.minBlocks;k<W.blocks.length;k++){const tr=W.rows.filter(r=>r.blk<k),m=train(tr);W.rows.forEach(r=>{if(r.blk!==k||!r.has)return;const g=V1[r.i];out.push(Object.assign({},r,{pB:r.p0,pV2:m?pred(m,r):r.p0,pV1:g.go?clip(g.hit.w/g.hit.n,.001,.95):r.p0,v1go:g.go,hoc:tr.filter(trainable).length}))});if(m)lams.push(m.lam)}
  const pack=rows=>rows.length?{base:score(rows,r=>r.pB),v1:score(rows,r=>r.pV1),v2:score(rows,r=>r.pV2),d2:boot(rows,r=>r.pV2,r=>r.pB,o.reps),d1:boot(rows,r=>r.pV1,r=>r.pB,o.reps),aucCI:bootAuc(rows,r=>r.pV2)}:null;
  const bait=out.filter(r=>!r.main),main=out.filter(r=>r.main);
  const grp=(rows,f)=>{const g={};rows.forEach(r=>{const k=f(r);(g[k]||(g[k]=[])).push(r)});return Object.entries(g).map(([k,a])=>({k,n:a.length,w:a.reduce((s,r)=>s+r.y,0),E:a.reduce((s,r)=>s+r.pB,0),d2:a.reduce((s,r)=>s+llOf(r.pB,r.y)-llOf(r.pV2,r.y),0),d1:a.reduce((s,r)=>s+llOf(r.pB,r.y)-llOf(r.pV1,r.y),0)}))};
  const top=(()=>{const n=Math.round(bait.length*.2);if(n<10)return null;const s=bait.slice().sort((a,b)=>b.pV2/b.pB-a.pV2/a.pB).slice(0,n);return{n,w:s.reduce((a,r)=>a+r.y,0),E:s.reduce((a,r)=>a+r.pB,0)}})();
  const go=(()=>{const s=bait.filter(r=>r.v1go);return{n:s.length,w:s.reduce((a,r)=>a+r.y,0),E:s.reduce((a,r)=>a+r.pB,0),claim:mean(s.map(r=>r.pV1))}})();
  const moN=ts=>{if(ts==null)return'không rõ';const d=new Date(ts);return `${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`};
  const res={ver:VER,rows:out,bait:pack(bait),main:pack(main),byBlock:grp(bait,r=>String(r.blk).padStart(4,'0')+'|'+r.key),byMonth:grp(bait,r=>moN(r.ts)),top,go,lams,blocks:W.blocks.length,from:o.minBlocks};
  res.verdict=verdict(res);return res}
function verdict(R){const b=R.bait;if(!b||b.v2.n<200||!b.d2)return{st:'trang',ok:false,ten:'Chưa đủ dữ liệu',ly:`Cần ít nhất ${MIN_BLOCKS+3} phiên và 200 lượt kiểm chứng ở mức này.`};
  const ok=b.d2.lo>0&&b.aucCI&&b.aucCI[0]>.5&&b.d2.win/b.d2.blocks>=.6;
  if(ok)return{st:'xanh',ok:true,ten:'Đã vượt mức cơ sở ổn định',ly:'V2 đoán tốt hơn mức cơ sở trên các phiên chưa từng học, khoảng tin cậy không chứa 0.'};
  const near=b.d2.d>0&&b.v2.auc>.53;return{st:near?'vang':'lam',ok:false,ten:'KHÔNG ĐỦ BẰNG CHỨNG',ly:near?'V2 nhỉnh hơn mức cơ sở nhưng khoảng tin cậy còn chứa 0, có thể do may.':'Trên các phiên chưa từng học, V2 không đoán tốt hơn mức cơ sở.'}}
/* ===== 5. Chấm từng giả thuyết ===== */
function hypotheses(recs,rate){const W=walk(recs,rate),T=W.rows.filter(trainable),B=W.blocks.length;
  const H=HYP.map(h=>{const S=T.filter(h.f),n=S.length,w=S.reduce((a,r)=>a+r.y,0),E=S.reduce((a,r)=>a+r.p0,0),t=pbTail(S.map(r=>r.p0),w),up=w>=E,p=Math.min(1,2*Math.min(t.hi,t.lo));
    const part=a=>{const n=a.length,w=a.reduce((x,r)=>x+r.y,0),E=a.reduce((x,r)=>x+r.p0,0);return{n,w,E,lift:E>0?w/E:NaN}};
    const byB=[];for(let k=0;k<B;k++)byB.push(part(S.filter(r=>r.blk===k)));
    // ngoài mẫu: hướng chỉ lấy từ các phiên trước, rồi chấm trên phiên kế
    let cn=0,cw=0,cE=0,cV=0,peak=null;const oos={up:{n:0,w:0,E:0,ps:[]},dn:{n:0,w:0,E:0,ps:[]}};
    const varB=[];for(let k=0;k<B;k++)varB.push(S.filter(r=>r.blk===k).reduce((x,r)=>x+r.p0*(1-r.p0),0));
    for(let k=0;k<B;k++){if(cn>=MIN_N){const l=(cw+K_LIFT)/(cE+K_LIFT),z=(cw-cE)/Math.sqrt(cV||1);if(Math.abs(z)>=1.96&&(!peak||Math.abs(z)>Math.abs(peak.z)))peak={blk:k,z,n:cn,w:cw,E:cE};const d=l>=1.1?oos.up:l<=.91?oos.dn:null;if(d){d.n+=byB[k].n;d.w+=byB[k].w;d.E+=byB[k].E;S.forEach(r=>{if(r.blk===k)d.ps.push(r.p0)})}}cn+=byB[k].n;cw+=byB[k].w;cE+=byB[k].E;cV+=varB[k]}
    const m=Math.floor(n/2),h1=part(S.slice(0,m)),h2=part(S.slice(m)),l3=part(S.slice(Math.floor(n*2/3)));const O=up?oos.up:oos.dn,ot=O.n?pbTail(O.ps,O.w):null;
    return{id:h.id,nhom:h.nhom,ten:h.ten,n,w,E,lift:E>0?w/E:NaN,adj:(w+K_LIFT)/(E+K_LIFT),base:n?E/n:NaN,rate:n?w/n:NaN,ci:wilson(w,n),p,up,h1,h2,l3,peak,oos:{n:O.n,w:O.w,E:O.E,p:ot?(up?ot.hi:ot.lo):1}}});
  const q=bhq(H.map(h=>h.n>=MIN_N?h.p:1));H.forEach((h,i)=>{h.q=q[i];const s=x=>h.up?x.lift>1.1:x.lift<.91;
    const zEnd=(h.w-h.E)/Math.sqrt(Math.max(1e-9,h.E*(1-h.base||1))),gone=h.peak&&h.n>=MIN_N&&(Math.sign(h.peak.z)!==Math.sign(zEnd)||Math.abs(zEnd)<1.64||(h.l3.n>=15&&(h.peak.z>0?h.l3.lift<1:h.l3.lift>1)));
    h.st=h.n<MIN_N?'trang':h.q<.05&&h.oos.n>=50&&h.oos.p<.05&&s(h.h1)&&s(h.h2)&&s(h.l3)?'xanh':gone?'do':h.p<.05?'vang':'lam'});
  return H}
/* ===== 6. Dự đoán lượt kế (học từ các phiên đã khép; phiên đang chạy chỉ cung cấp đặc trưng) ===== */
function now(recs,rate,next,cache){const W=walk(recs,rate,next),cur=W.now.moi.blk,sigK=[recs.length?gOf(recs[0]):'',cur,W.rows.filter(r=>r.blk<cur).length].join('|');
  let m;if(cache&&cache.k===sigK)m=cache.m;else{m=cur>=3?train(W.rows.filter(r=>r.blk<cur),true):null;if(cache){cache.k=sigK;cache.m=m}}
  const mk=r=>({p0:r.p0,tb:r.tb,p2:m&&r.has?pred(m,r):r.p0,ci:m&&r.has?predCI(m,r):null,row:r});
  const on=HYP.filter(h=>{try{return W.now.moi.has&&h.f(W.now.moi)}catch(e){return false}}).map(h=>h.id);
  const contrib=m?FEATS.map((f,j)=>({f,c:m.sg[j]>1e-9?m.b[j+1]*clip((W.now.moi.x[f]-m.mu[j])/m.sg[j],-4,4):0})).sort((a,b)=>Math.abs(b.c)-Math.abs(a.c)):[];
  return{moi:mk(W.now.moi),chinh:mk(W.now.chinh),on,contrib,model:m?{lam:m.lam,n:m.n}:null,state:W.now,blocks:W.blocks,rows:W.rows}}
/* Dữ liệu giả để tự kiểm: giữ nguyên khung phiên và vạch thật, chỉ thay kết quả. plant(row)=hệ số nhân tỷ lệ */
function synth(recs,rate,seed,plant){const R=rng(seed),drops=recs.filter(r=>!r.ket_qua).map(r=>r.ve_cap),out=[];let S={},run=[],pk=null;
  recs.forEach(r=>{const k=blockKey(r);if(k!==pk){S={};run=[];pk=k}const t=rate(r.cap_hien_tai)*Math.min(5,r.so_vach??5)/5,key=run.length>=2?run.slice(-2).join(''):null;let f=1;if(plant&&r.loai!=='chinh')f=plant({run,won2:key&&S[key]>0});
    const y=R()<clip(t*f,0,.95)?1:0,d=y?null:drops[Math.floor(R()*drops.length)];out.push(Object.assign({},r,{ket_qua:y,ve_cap:d,bao_vo:0,thay_dep:0}));
    if(r.loai==='chinh'){S={};run=[]}else{if(key){S[key]=(S[key]||0)+y}run=y?[]:run.concat(d)}});
  let ln=1;out.forEach((r,i)=>{r.dong=ln;if(r.ket_qua||(out[i+1]&&blockKey(out[i+1])!==blockKey(r)))ln++});return out}
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)};
return{VER,predCI,llOf,mean,MIN_TRAIN,MIN_N,MIN_BLOCKS,FEATS,FEAT_LB,HYP,groups,blockKey,walk,chain,train,fit,pred,v1Replay,walkForward,hypotheses,now,verdict,score,auc,boot,wilson,pbTail,bhq,synth,hash,rng};
});
