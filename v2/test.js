/* Kiểm thử lõi V2. Chạy: node v2/test.js
   Thêm số liệu thật (không để trong repo): FCO_REC=duong/dan/records.json node v2/test.js   (records = FCOStats.buildRecords()) */
const V=require('./core.js'),fs=require('fs'),path=require('path');
let bad=0,n=0;const ok=(ten,c,x)=>{n++;if(!c)bad++;console.log((c?'  ĐẠT  ':'  HỎNG ')+ten+(x!==undefined?' → '+x:''))},muc=t=>console.log('\n'+t);
const near=(a,b,e=1e-9)=>Math.abs(a-b)<e,eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const rate=l=>({5:.26,6:.15}[l]||.5);
let ord=0;const T0=new Date(2026,0,1,20).getTime(),H=3600e3;
// k: '3' = xịt hồi 3, '7' = lên, 'c' đứng trước = kèo chính
const mk=(s,o)=>s.split(' ').map(t=>{const main=t[0]==='c',d=+t.slice(-1);return Object.assign({acc_id:'a',cap_hien_tai:6,cap_muc_tieu:7,so_vach:3.5,loai:main?'chinh':'moi',ket_qua:d===7?1:0,ve_cap:d===7?null:d,timestamp:T0,thu_tu:ord++,dong:1,thay_dep:0,bao_vo:0},o||{})});

muc('1. Phân phiên, phân dây');
{const r=[...mk('3 4'),...mk('3 7',{timestamp:T0+H}),...mk('2 2',{timestamp:T0+25*H})],W=V.walk(r,rate);
 ok('mỗi ngày + giờ là một phiên',W.blocks.length===3&&eq(W.rows.map(x=>x.blk),[0,0,1,1,2,2]));
 ok('đầu phiên mới không mang đuôi của phiên trước',W.rows[2].runL===0&&W.rows[4].runL===0&&!W.rows[2].has);
 const s=V.walk([...mk('3 4',{session_id:'x'}),...mk('3',{session_id:'x',timestamp:T0+H}),...mk('3',{session_id:'y'})],rate);
 ok('có session_id thì session_id quyết định phiên',s.blocks.length===2&&eq(s.rows.map(x=>x.blk),[0,0,0,1]));
 const c=V.walk(mk('3 4 c2 5 5'),rate);ok('sau kèo chính là dây mới, cùng phiên',c.blocks.length===1&&c.rows[2].main&&c.rows[2].runL===2&&c.rows[3].runL===0&&!c.rows[3].has&&c.rows[4].runL===1);
 const v=V.walk([...mk('3 4'),...mk('5 5',{so_vach:4})],rate);ok('đổi vạch mồi là dây mới',v.rows[2].runL===0&&!v.rows[2].has);
 const g=V.groups([...mk('3 4'),...mk('3',{cap_hien_tai:5}),...mk('3',{acc_id:'b'})]);ok('tách riêng từng acc và từng cấp',eq(Object.keys(g).sort(),['a|5','a|6','b|6']));
 const m=mk('3 4 5');const g2=V.groups([m[2],m[0],m[1]])['a|6'];ok('giữ đúng thứ tự ghi',eq(g2.map(x=>x.ve_cap),[3,4,5]))}

muc('2. Đặc trưng, tính tay từng ca');
{const W=V.walk(mk('3 4 7 3 4 7 3 4 3 3 4 2'),rate).rows; // đuôi 34: lên, lên, xịt(3), rồi 34 lần nữa
 ok('đuôi chỉ gồm các con xịt sau lần lên gần nhất',eq(W[2].run,[3,4])&&W[3].runL===0&&eq(W[8].run,[3,4]));
 ok('lần đầu gặp đuôi 34 là "mới"',W[2].s2==='moi'&&W[2].x.duoi2_len===0&&W[2].x.duoi2_xit===0);
 ok('gặp lại sau khi từng lên là "từng lên", lặp lần đầu',W[5].s2==='len'&&W[5].x.duoi2_dau===1);
 ok('lặp lần hai (sau một lần xịt) không còn là lặp lần đầu',W[11].s2==='len'&&W[11].x.duoi2_dau===0,W[11].run.join(''));
 const X=V.walk(mk('3 4 5 3 4 5 3 4'),rate).rows;ok('đuôi chỉ toàn xịt',X[5].s2==='xit'&&X[5].x.duoi2_xit===1&&X[5].x.duoi2_len===0);
 ok('xịt liền tính bằng log(1+số con)',near(W[2].x.xitlien,Math.log(3)));
 const Y=V.walk(mk('1 2 3 5'),rate).rows[3],Z=V.walk(mk('5 3 1 5'),rate).rows[3],K=V.walk(mk('3 2 3 3 5'),rate).rows;
 ok('hồi tăng / giảm / xen kẽ / lặp',Y.x.xuhuong===1&&Z.x.xuhuong===-1&&K[3].x.xenke===1&&K[4].x.laplai===1);
 ok('lên trong 10 lượt gần nhất',W[6].w10===2&&W[6].n10===6);
 const D=V.walk([...mk('3 4 7'),...mk('3 4 5',{timestamp:T0+H})],rate).rows;ok('đuôi từng lên ở phiên TRƯỚC không tính là từng lên trong phiên này',D[5].s2==='moi')}

muc('3. Co ít mẫu, không nhân đôi bằng chứng');
{const tab={'1:4':{n:100,w:10,E:10},'2:34':{n:2,w:2,E:.2}};const c=V.chain(tab,[3,4]);ok('đuôi 2/2 lên không thành ×10',c.lift<2.1&&c.lift>1,'×'+c.lift.toFixed(2));
 const d=V.chain(tab,[5,3,4]);ok('đuôi dài chưa có mẫu thì lấy đúng của đuôi ngắn hơn',near(d.lift,c.lift));
 const g=V.chain({'1:4':{n:100,w:20,E:10},'2:34':{n:100,w:20,E:10}},[3,4]);ok('đuôi 1 và đuôi 2 cùng ×2 thì ra gần ×2, không ra ×4',g.lift<2.01,'×'+g.lift.toFixed(2))}

// dữ liệu ngẫu nhiên có khung giống thật cho các bài dưới (cấp hồi chia gần như dây thật: 1 ít, 3 nhiều nhất)
const hoi=u=>u<.12?1:u<.42?2:u<.79?3:4;
function fake(seed,B=24,N=60){const R=V.rng(seed),out=[];let o=0;for(let b=0;b<B;b++)for(let i=0;i<N;i++){const main=R()<.02,y=R()<.105?1:0;out.push({acc_id:'a',cap_hien_tai:6,so_vach:main?3.8:3.5,loai:main?'chinh':'moi',ket_qua:y,ve_cap:y?null:hoi(R()),timestamp:T0+b*30*H,thu_tu:o++,dong:1+b,thay_dep:0,bao_vo:0})}return out}
muc('4. Chống rò rỉ dữ liệu');
{const A=fake(1),full=V.walk(A,rate).rows,F=V.walkForward(A,rate,{reps:50}),pick=r=>[r.i,r.p0,r.x,r.s2,r.s3,r.pV2,r.pV1];
 let c1=true,c2=true,c3=true;for(const k of [200,611,777,1100,1399]){const B=A.map((r,i)=>i<k?r:Object.assign({},r,{ket_qua:r.ket_qua?0:1,ve_cap:r.ket_qua?2:null}));const w=V.walk(B,rate).rows;for(let i=0;i<k;i++)if(!eq([w[i].x,w[i].p0,w[i].s2],[full[i].x,full[i].p0,full[i].s2]))c1=false;
   if(!eq([w[k].x,w[k].p0],[full[k].x,full[k].p0]))c2=false;
   const f=V.walkForward(B,rate,{reps:50}).rows.filter(r=>r.i<=k),g=F.rows.filter(r=>r.i<=k);if(!eq(f.map(pick),g.map(pick)))c3=false}
 ok('đảo ngược mọi kết quả SAU một lượt: đặc trưng trước đó không đổi',c1);ok('đảo kết quả của CHÍNH lượt đó: đặc trưng của nó không đổi',c2);ok('dự đoán V1 và V2 của mọi lượt tới lượt đó cũng không đổi',c3);
 const cut=A.slice(0,900),fc=V.walkForward(cut,rate,{reps:50}).rows;ok('cắt cụt dữ liệu tương lai: dự đoán cũ y nguyên',eq(fc.map(pick),F.rows.filter(r=>r.i<900).map(pick)));
 const fl=A.map((r,i)=>Object.assign({},r,{thay_dep:i%3?0:1,bao_vo:i%2}));ok('đổi app_bao_vo, thay_dep: V2 không đổi một số nào',eq(V.walkForward(fl,rate,{reps:50}).rows.map(r=>r.pV2),F.rows.map(r=>r.pV2)));
 const src=fs.readFileSync(path.join(__dirname,'core.js'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'').replace(/bao_vo:0,thay_dep:0/g,'');ok('mã lõi V2 không đọc hai cột đó',!/thay_dep|bao_vo/.test(src));
 ok('phiên được đoán luôn nằm sau mọi phiên đã học',F.rows.every(r=>r.blk>=10)&&F.rows[0].hoc===full.filter(r=>r.blk<10&&!r.main&&r.has).length);
 // "Lúc này" phải trùng với dự đoán cuốn chiếu của đúng lượt đó
 const j=F.rows.find(r=>!r.main&&r.blk===15&&r.runL>=3).i,nw=V.now(A.slice(0,j),rate,{lv:6,v:3.5,vm:3.8,newBlock:false});ok('dự đoán trực tiếp = dự đoán khi kiểm chứng lại',near(nw.moi.p2,F.rows.find(r=>r.i===j).pV2,1e-12),nw.moi.p2.toFixed(6));
 const fz=JSON.stringify(A);V.walk(A,rate);V.hypotheses(A,rate);V.now(A,rate,{lv:6,v:3.5,vm:3.8});ok('không sửa dữ liệu gốc truyền vào',JSON.stringify(A)===fz)}

muc('5. Thước đo');
{ok('AUC đoán đúng hết = 1, ngược hết = 0, bằng nhau = 0,5',V.auc([.1,.2,.9],[0,0,1])===1&&V.auc([.9,.8,.1],[0,0,1])===0&&V.auc([.5,.5,.5],[0,1,0])===.5);
 const s=V.score([{y:1,p:.8},{y:0,p:.3}],r=>r.p);ok('Brier tính tay',near(s.brier,(.04+.09)/2));ok('Log loss tính tay',near(s.ll,(-Math.log(.8)-Math.log(.7))/2));
 const w=V.wilson(21,173);ok('Wilson 21/173',near(w[0],.0808,5e-4)&&near(w[1],.1784,5e-4),w.map(x=>(x*100).toFixed(1)+'%').join('–'));
 const b=V.pbTail([.5,.5,.5],2);ok('đuôi Bernoulli khác xác suất: P(≥2)=1/2, P(≤2)=7/8',near(b.hi,.5)&&near(b.lo,.875));
 ok('hiệu chỉnh nhiều giả thuyết (BH)',eq(V.bhq([.01,.04,.03,.5]).map(x=>+x.toFixed(4)),[.04,.0533,.0533,.5]))}

muc('6. Không bịa tín hiệu, và tìm ra khi có thật (dữ liệu giả)');
{let v2=0,hy=0,N=40;for(let s=1;s<=N;s++){const A=fake(100+s);if(V.walkForward(A,rate,{reps:200}).verdict.ok)v2++;if(V.hypotheses(A,rate).some(h=>h.st==='xanh'))hy++}
 ok(`${N} bộ hoàn toàn ngẫu nhiên: V2 xanh tối đa 2 bộ`,v2<=2,v2+' bộ');ok('giả thuyết xanh tối đa 4 bộ',hy<=4,hy+' bộ');
 let f=0,g=0,M=15;for(let s=1;s<=M;s++){const A=V.synth(fake(500+s),rate,900+s,r=>r.won2?3:1),st=V.hypotheses(A,rate).find(h=>h.id==='duoi2_len').st;if(st==='xanh')f++;if(st==='xanh'||st==='vang')g++}ok(`cài quy luật "đuôi từng lên thì ×3": tìm ra ít nhất 12/${M}`,f>=12,f+'/'+M);ok('các bộ còn lại ít nhất cũng báo vàng, không bỏ lọt',g===M,g+'/'+M);
 ok('ít dữ liệu thì nói chưa đủ',V.walkForward(fake(3,12,20),rate,{reps:50}).verdict.st==='trang')}

muc('7. Bản nhúng trong app');
{const html=path.join(__dirname,'..','index.html');if(fs.existsSync(html)){const h=fs.readFileSync(html,'utf8');ok('lõi trong index.html giống hệt v2/core.js',h.includes(fs.readFileSync(path.join(__dirname,'core.js'),'utf8').trimEnd()))}else console.log('  (bỏ qua)')}

if(process.env.FCO_REC){muc('8. Đối chiếu số liệu trong yêu cầu (chỉ để kiểm cách xử lý dữ liệu)');const G=V.groups(JSON.parse(fs.readFileSync(process.env.FCO_REC,'utf8'))),k=Object.keys(G).filter(x=>x.endsWith('|6')).sort((a,b)=>G[b].length-G[a].length)[0],W=V.walk(G[k],rate),T=W.rows.filter(r=>!r.main&&r.has),c=f=>{const s=T.filter(f);return s.reduce((a,r)=>a+r.y,0)+'/'+s.length};
 ok('1.548 lượt mồi có mồi đi trước',T.length===1548);ok('29 phiên',W.blocks.length===29);ok('tỷ lệ 10,34%',(100*T.reduce((a,r)=>a+r.y,0)/T.length).toFixed(2)==='10.34');ok('đuôi 2 từng lên 21/173',c(r=>r.s2==='len')==='21/173');ok('đuôi 3 từng lên 6/36',c(r=>r.s3==='len')==='6/36');ok('đuôi 2 lặp lần đầu sau khi lên 8/79',c(r=>r.x.duoi2_dau===1)==='8/79')}
console.log(bad?`\n${bad}/${n} mục HỎNG`:`\nTất cả ${n} mục đạt`);process.exit(bad?1:0);
