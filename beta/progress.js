(() => {
 const board=document.querySelector('#beta-progress-view');
 const matrix=board.querySelector('.progress-grid'), tip=board.querySelector('[role=tooltip]');
 const methods=['KL','CAKE','B1','B2','B3','V1','V1-no-arch'];
 const icons={done:'<path d="m4.5 12 4.7 4.7L19.5 6.5"/>',idle:'<path d="M6 12h12"/>',issue:'<path d="m10.4 4.7-7.5 13A1.6 1.6 0 0 0 4.3 20h15.4a1.6 1.6 0 0 0 1.4-2.3l-7.5-13a1.84 1.84 0 0 0-3.2 0Z"/><path d="M12 9v4m0 3v.15"/>',live:'<circle cx="12" cy="12" r="7.5" stroke-dasharray="31 16"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>'};
 const labels={complete:'已完成',ended:'搜索已结束',running:'运行中',paused:'已暂停',waiting:'排队中',not_run:'未开始',failed:'失败',needs_reconciliation:'待对账'};
 const tones={complete:'done',ended:'done',running:'live',paused:'issue',failed:'issue',needs_reconciliation:'issue',waiting:'idle',not_run:'idle'};
 let last,details=[],active;
 const svg=t=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[t]+'</svg>';
 function hide(){if(active)active.removeAttribute('aria-describedby');active=null;tip.hidden=true;}
 function show(el){
  if(!el)return;
  const d=details[Number(el.dataset.cell)];
  hide();active=el;el.setAttribute('aria-describedby',tip.id);
  tip.innerHTML='<strong>'+esc(d.title)+'</strong><dl>'+d.rows.map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(String(v))+'</dd>').join('')+'</dl>';
  tip.hidden=false;
  const box=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.max(6,Math.min(innerWidth-w-6,box.left+(box.width-w)/2))+'px';
  tip.style.top=(box.bottom+h+12<innerHeight?box.bottom+6:Math.max(5,box.top-h-6))+'px';
 }
 const cell=e=>e.target.closest('[data-cell]');
 matrix.onpointerover=e=>{if(cell(e)&&cell(e)!==active)show(cell(e));};
 matrix.onpointermove=matrix.onpointerover;
 matrix.onpointerout=e=>{if(active&&!active.contains(e.relatedTarget))hide();};
 matrix.onfocusin=e=>show(cell(e));matrix.onfocusout=hide;
 matrix.onkeydown=e=>{if(e.key==='Escape')hide();};
 function reposition(){
  if(!active)return;
  if(active.matches(':hover,:focus-visible'))show(active);else hide();
 }
 window.addEventListener('scroll',reposition,true);window.addEventListener('resize',reposition);
 function choose(model){
  const url=new URL(location);url.searchParams.set('board_model',model);history.replaceState(null,'',url);
  render();
 }
 function render(){
  if(!manifest||board.hidden)return;
  const models=manifest.models,requested=new URL(location).searchParams.get('board_model'),model=models.includes(requested)?requested:models[0];
  const key=manifest.updated_at+'/'+model;if(last===key)return;last=key;hide();details=[];
  const list=board.querySelector('.progress-models');
  if(models.length!==list.children.length||models.some((m,i)=>m!==list.children[i].textContent)){
   list.replaceChildren(...models.map(m=>{const button=document.createElement('button');button.type='button';button.textContent=m;return button;}));
  }
  for(const button of list.children)button.setAttribute('aria-pressed',String(button.textContent===model));
  syncSegmentControl(list);
  list.onclick=e=>{if(e.target.matches('button'))choose(e.target.textContent);};
  const waiting=[...(manifest.waiting_runs||[]),...(manifest.kl?.waiting_runs||[])];
  const records=[...manifest.workspaces.rows,...manifest.campaign_runs,...manifest.running_runs,...manifest.paused_runs,...waiting];
  const runs=new Map();for(const r of records)runs.set(r.id,{...runs.get(r.id),...r});
  const datasets=manifest.datasets;
  let done=0;
  const rows=datasets.map(ds=>'<tr><th scope="row">'+esc(ds.id)+'</th>'+methods.map(method=>{
   const candidates=[...runs.values()].filter(r=>r.dataset===ds.id&&r.model===model&&(r.method==='KL'?'KL':r.method_version||r.method)===method);
   const r=candidates.sort((a,b)=>Number(b.id.startsWith('bv26--'))-Number(a.id.startsWith('bv26--'))||String(b.started_at||'').localeCompare(String(a.started_at||'')))[0];
   const review=manifest.reviewed_results?.[[ds.id,model,r?.effort,method].join('|')];
   const evidence=review?.closure;
   const closed=Boolean(evidence)&&evidence.run_id===r?.id&&['blocked','paused'].includes(r.status);
   const lifecycle=closed?evidence.status:(r?.status||'not_run');
   const belowTarget=Number.isInteger(review?.valid)&&review.valid<50;
   const state=belowTarget&&['complete','ended'].includes(lifecycle)?'below_target':lifecycle,plannedPause=state==='paused'&&model==='DeepSeek'&&r?.id.startsWith('bv26--'),label=state==='below_target'?'未达标 · 有效评测 '+review.valid+'/50':plannedPause?'按计划暂停':state==='blocked'?'受阻':labels[state]||state,tone=plannedPause?'idle':tones[state]||'issue';
   if(tone==='done')done++;
   const queued=waiting.some(q=>q.id===r?.id);
   const rows=[['状态',label],['开始',r?.started_at?date(r.started_at):'—'],['结束',r?.finished_at?date(r.finished_at):'—']];
   if(!r?.started_at||queued)rows.push(['等待队列',queued?(r.queue_position!=null?'已入队 · #'+r.queue_position:'已入队'):'未列入']);
   if(review)rows.push(['有效评测',review.valid+' / 50']);
   if(state==='below_target')rows.push(['执行记录',labels[lifecycle]]);
   if(closed)rows.push(['依据',evidence.note]);
   if(!closed&&state!=='below_target'&&r?.budget&&r.reported_attempts!=null)rows.push(['进度',r.reported_attempts+' / '+r.budget]);
   if(r?.card_id)rows.push(['设备',r.card_id]);
   const title=ds.id+' · '+model+' · '+method,i=details.push({title,rows})-1;
   const url=new URL(location.pathname,location.origin);
   if(method==='CAKE')url.search=new URLSearchParams({view:'cannbot',cake_dataset:ds.id,cake_model:model});
   else url.search=new URLSearchParams({view:'results',category:method==='KL'?'kl':'bv',dataset:ds.id,run:r?.id||''});
   const link=r?.started_at!=null,tag=link?'a':'button';
   return '<td><'+tag+(link?' href="'+esc(url.href)+'"':' type="button"')+' class="progress-cell '+tone+'" data-cell="'+i+'" aria-label="'+esc(title+' · '+label)+'">'+svg(tone)+'</'+tag+'></td>';
  }).join('')+'</tr>').join('');
  board.querySelector('.progress-total').textContent=done+' / '+(datasets.length*methods.length);
  matrix.innerHTML='<table><thead><tr><th scope="col">数据集</th>'+methods.map(m=>'<th scope="col">'+m+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>';
 }
 document.querySelectorAll('[data-board-model]').forEach(button=>button.onclick=()=>{
  betaShowView('progress',true);choose(button.dataset.boardModel);betaCloseMenu();
 });
 window.renderProgressBoard=render;
 if(typeof manifest!=='undefined')render();
})();
