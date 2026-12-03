const palettePreview=(()=>{
 const host=document.querySelector('#preview'),svg=host.querySelector('svg'),caption=host.querySelector('figcaption');
 const ns='http://www.w3.org/2000/svg';
 const methods=['B1','B2','B3','V1','V1-no-arch','KL','CAKE'];
 const models=['Astra 6.2','Sol 6.2','DeepSeek'];
 let runs=[],settings=null,status='loading',frame=0;
 function node(tag,attrs,text){
   const el=document.createElementNS(ns,tag);
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
   if(text!=null)el.textContent=text;return el;
 }
 async function json(name){const response=await fetch('./api/v1/'+name+'.json');if(!response.ok)throw Error(name);return response.json()}
 function series(model,method,points){
   return {model,method,points:points.filter(([x,y])=>Number.isInteger(x)&&x>=1&&x<=51&&Number.isFinite(y)&&y>0).sort((a,b)=>a[0]-b[0])};
 }
 async function load(){
   try{
     const [bv,kl,cake]=await Promise.all(['gqa','kl','cannbot'].map(json));
     runs=[
       ...bv.runs.filter(r=>r.edition==='bv-20261126').map(r=>series(r.model,r.method,r.search.filter(p=>p.status==='passed').map(p=>[p.round,p.timing?.p50_ms]))),
       ...kl.runs.filter(r=>r.dataset==='GQA').map(r=>series(r.model,'KL',(r.aligned?.points||[]).filter(p=>p.counted&&(p.budget_reason?p.budget_reason==='candidate_p50':p.accepted&&p.status==='passed')).map(p=>[p.round,p.latency_ms]))),
       ...cake.runs.filter(r=>r.dataset==='GQA').map(r=>series(r.model,'CAKE',(r.evaluations||[]).filter(p=>p.counted!==false&&p.eligible!==false&&p.outcome==='passed').map(p=>[p.evaluation_index,p.latency_ms])))
     ].filter(r=>r.points.length&&models.includes(r.model)&&methods.includes(r.method));
     status='ready';
   }catch{status='error'}schedule();
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw()})}
 function draw(){
   if(!settings)return;
   const {colors,group,hidden,chart}=settings,curve=chart==='results',W=Math.max(200,svg.clientWidth);
   const byModel=group==='models',key=r=>byModel?r.model:r.method;
   const visible=runs.filter(r=>!hidden.has(key(r))&&(!curve||!['KL','CAKE'].includes(r.method)));
   const children=document.createDocumentFragment(),add=(t,a,s)=>{const el=node(t,a,s);children.append(el);return el};
   const ink='var(--muted)',grid='var(--line)',txt=(x,y,s,anchor='start')=>add('text',{x,y,fill:ink,'font-size':10,'text-anchor':anchor},s);
   caption.textContent='GQA · '+(curve?'搜索最优':'最快有效延迟')+' · ms';
   const room=Math.max(170,host.clientHeight-caption.offsetHeight-1);
   const H=curve?room:Math.max(room,visible.length*22+12);
   if(!visible.length){txt(W/2,H/2,status==='loading'?'读取数据…':status==='error'?'数据读取失败': '当前选择暂无有效数据','middle')}
   else if(curve){
     const l=41,r=W-12,t=16,b=H-26,X=x=>l+(x-1)/50*(r-l);
     const paths=visible.map(run=>{let best=Infinity;return run.points.flatMap(([x,y])=>{if(y>=best)return [];best=y;return [[x,y]]})});
     const vals=paths.flat().map(p=>p[1]),lo=Math.min(...vals)*.95,hi=Math.max(...vals)*1.02,Y=v=>b-(v-lo)/(hi-lo)*(b-t);
     for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4,y=Y(v);add('line',{x1:l,x2:r,y1:y,y2:y,stroke:grid});txt(l-5,y+3,Number(v.toPrecision(2)),'end')}
     for(const x of [1,10,20,30,40,51])txt(X(x),b+16,x,'middle');
     visible.forEach((run,i)=>{const pts=paths[i],name=key(run),color=colors[group][name];
       const d=pts.map(([x,y],j)=>j?'H'+X(x)+'V'+Y(y):'M'+X(x)+' '+Y(y)).join(' ')+'H'+X(run.points.at(-1)[0]);
       const path=add('path',{d,fill:'none',stroke:color,'stroke-width':2,'data-series':name});
       path.append(node('title',{},run.model+' · '+run.method));for(const [x,y] of pts)add('circle',{cx:X(x),cy:Y(y),r:2,fill:color});
     });
   }else{
     const rows=visible.map(run=>({...run,best:Math.min(...run.points.map(p=>p[1]))})).sort((a,b)=>models.indexOf(a.model)-models.indexOf(b.model)||a.best-b.best);
     const max=Math.max(...rows.map(r=>r.best)),left=W<340?108:134,right=W-49;
     rows.forEach((run,i)=>{const y=8+(i+.5)*(H-16)/rows.length,end=left+run.best/max*(right-left),name=key(run);
       txt(0,y+4,run.model+' · '+run.method);add('rect',{x:left,y:y-5,width:Math.max(1,end-left),height:11,rx:2,fill:colors[group][name],'data-series':name});txt(end+4,y+4,Number(run.best.toPrecision(3)));
     });
   }
   const h=H;svg.setAttribute('viewBox','0 0 '+W+' '+h);svg.style.height=h+'px';svg.replaceChildren(children);
 }
 new ResizeObserver(schedule).observe(host);load();
 return {paint(options){settings=options;draw()}};
})();
