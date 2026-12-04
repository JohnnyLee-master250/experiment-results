'use strict';
let klData=null,klRun=null,klApply=null,klSequence=0;
const klRunChoices=new Map();
// Continuations confirmed by the workspace index or native batch launch records.
const klTraceSegments=[
 ['kl-20261202-astra-based','kl-based-plus2-20261204-astra-based'],
 ['kl-flashkda-20261204-sol-flashkda','kl-flashkda-plus3-20261204-sol-flashkda'],
 ['kl-astra-sonny-20261204-astra-sonny','kl-astra-sonny-switch-20261204-astra-sonny'],
 ['kl-20261202-sol-mqa','kl-resume-sol-mqa-20261205-sol-mqa'],
 ['kl-20261202-sol-fa3','kl-resume-sol-fa3-20261205-sol-fa3'],
 ['upload-hel19-b1b64104145b4950d85fbd57'],
 ['upload-hel19-f1e31a8c28b82a4bab6f369c','upload-hel19-3856ca75dc2b1cbf17c5b160','upload-hel19-44d97c4d44922d6aa6ff9688','upload-hel19-64fbfbc004c63c7f2e9f7717']
];
const klCasesCache=new WeakMap();
function joinKLTrace(parts){
 if(parts.length===1)return parts[0];
 const applies=[],points=[],seen=new Set();
 let count=0,best=null,elapsed=0,tokens=0;
 for(const part of parts){
  const numbers=new Map(),local=new Map();
  const axes=a=>a&&({...a,elapsed_s:Number.isFinite(a.elapsed_s)&&elapsed!=null?a.elapsed_s+elapsed:null,tokens:Number.isFinite(a.tokens)&&tokens!=null?a.tokens+tokens:null});
  for(const a of part.applies)numbers.set(a.apply,applies.length+numbers.size+1);
  for(const p of part.aligned.points){
   const identity=p.trace_evaluation_id||p.job_id||p.evaluation_id;
   if(identity&&seen.has(identity))continue;
   if(identity)seen.add(identity);
   const round=p.counted?++count:null;
   const value=p.counted?klBudgetLatency(p):null;
   if(value>0)best=Math.min(best??value,value);
   const q={...p,round,evaluation_round:round,apply:numbers.get(p.apply),best_ms:p.counted?best:null,source_run_id:part.id,axes:axes(p.axes)};
   points.push(q);local.set(p.apply+':'+p.inner_sequence,q);
  }
  for(const a of part.applies){
   const candidates=a.candidates.map(c=>{
    const q=local.get(a.apply+':'+c.sequence);
    return {...c,counted:!!q?.counted,evaluation_round:q?.round??null,axes:axes(c.axes)};
   });
   applies.push({...a,apply:numbers.get(a.apply),candidates,evaluations:candidates.filter(c=>c.counted).length,axes:axes(a.axes)});
  }
  const end=part.applies.at(-1)?.axes;
  elapsed=elapsed!=null&&Number.isFinite(end?.elapsed_s)?elapsed+end.elapsed_s:null;
  tokens=tokens!=null&&Number.isFinite(end?.tokens)?tokens+end.tokens:null;
 }
 const first=parts[0],last=parts.filter(r=>r.started_at).at(-1)||first;
 const delivered=applies.filter(a=>a.delivered?.accepted||a.status==='completed').length;
 return {...last,id:first.id,started_at:first.started_at,applies,aligned:{...first.aligned,points,count},
  budget:Math.max(applies.length,...parts.map(r=>r.budget||0)),valid_rounds:last.external_source?delivered:last.valid_rounds,apply_execution_count:applies.length,applies_delivered:delivered,trace_ids:parts.map(r=>r.id)};
}
function klCaseRuns(data){
 if(!data)return [];
 if(klCasesCache.has(data))return klCasesCache.get(data);
 const groups=new Map();
 for(const r of data.runs){
  const k=[r.dataset,r.model,r.effort].join('|');
  if(!groups.has(k))groups.set(k,[]);
  groups.get(k).push(r);
 }
 const cases=[...groups.values()].map(group=>{
  const chain=data.case_traces?.find(ids=>Array.isArray(ids)&&ids.some(id=>group.some(r=>r.id===id)))||klTraceSegments.find(ids=>group.some(r=>ids.includes(r.id)));
  if(chain)return joinKLTrace(chain.map(id=>group.find(r=>r.id===id)).filter(Boolean));
  // Prefer settled, populated traces, then coverage; never pick by latency.
  const quality=r=>(r.aligned?.count>0?4:0)+(['complete','ended'].includes(r.status)?2:0);
  return group.sort((a,b)=>quality(b)-quality(a)||(b.aligned?.count||0)-(a.aligned?.count||0)||a.id.localeCompare(b.id))[0];
 });
 klCasesCache.set(data,cases);return cases;
}
function selectedKL(runs){
 const wanted=new URL(location).searchParams.get('run')||klRunChoices.get(datasetId);
 return runs.find(r=>r.id===wanted)||runs[0];
}
function selectKLRun(id){
 klRun=klCaseRuns(klData).find(r=>r.id===id&&r.dataset===datasetId)||klData.runs.find(r=>r.id===id&&r.dataset===datasetId);
 if(!klRun)return;
 klRunChoices.set(datasetId,id);klApply=klRun.applies.at(-1)?.apply??null;
 const url=new URL(location);url.searchParams.set('run',id);url.searchParams.delete('apply');history.replaceState(null,'',url);renderKL();
}
function klBudgetLatency(point){
 if(point.budget_reason)return point.budget_reason==='candidate_p50'?point.latency_ms:null;
 return point.accepted&&point.eligible!==false?point.latency_ms:null;
}
function klBudgetLabel(point){
 const labels={candidate_p50:'计入 · 候选 P50',candidate_output_mismatch:'计入 · 候选输出错误',candidate_source_diagnostic:'计入 · 候选源码诊断',infrastructure_error:'排除 · 基础设施错误',attribution_pending:'排除 · 归因未定',reused:'复用，不新增评测'};
 return labels[point.budget_reason]||(point.reused?'复用，不新增评测':'新记录');
}
function klAxisAnnotations(run){
 const applies=new Map(),candidates=new Map();
 if(!run?.aligned)return {applies,candidates};
 const aligned=new Map(run.aligned.points.map(p=>[`${p.apply}:${p.inner_sequence}`,p]));
 let round=0,elapsed=0,timeKnown=true;
 for(const a of [...run.applies].sort((a,b)=>a.apply-b.apply)){
  const ordered=[...a.candidates],ticks=new Map();
  if(ordered.length&&ordered.every(c=>c.recorded_at))ordered.sort((a,b)=>Date.parse(a.recorded_at)-Date.parse(b.recorded_at)||a.sequence-b.sequence);
  for(const c of ordered){
   const p=aligned.get(`${a.apply}:${c.sequence}`);
   if(p?.counted)round=Math.max(round,p.round);
   ticks.set(c.sequence,{text:`${c.sequence}(r${round})`,detail:`内部候选 ${c.sequence} · 累计 r${round}${c.reused?' · 复用，不增加轮次':!p?.counted?' · 本条不计轮次':''}`});
  }
  candidates.set(a.apply,ticks);
  const duration=a.elapsed_seconds??a.elapsed_s;
  if(Number.isFinite(a.axes?.elapsed_s)){elapsed=a.axes.elapsed_s;timeKnown=true;}
  else if(timeKnown&&Number.isFinite(duration)&&duration>=0)elapsed+=duration;else timeKnown=false;
  if(a.status==='completed')applies.set(a.apply,{
   text:`${a.apply}(r${round} ${timeKnown?Math.round(elapsed/60)+'min':'时间未知'})`,
   detail:`Apply ${a.apply} 完成 · 累计 r${round} · ${timeKnown?'累计用时 '+fmt(elapsed/60,2)+' 分钟（已扣除记录的暂停）':'累计用时缺失'}`
  });
 }
 return {applies,candidates};
}
const KL_LABELS={not_run:'未开始',running:'运行中',complete:'已完成',ended:'已结束 · 未独立验收',waiting:'等待中',blocked:'已暂停',paused:'已暂停',completed:'已交付',failed:'失败',interrupted:'中断',awaiting_audit:'待验收',unknown:'待核对',passed:'通过',infrastructure_error:'基础设施异常'};
function klStatus(s){return KL_LABELS[s]||'待核对';}
function setCategory(id){
 category=id==='all-with-b01'?'all':['kl','aligned','all'].includes(id)?id:'bv';axisControls();
 $('#bv-panel').hidden=category!=='bv';$('#kl-panel').hidden=category!=='kl';$('#aligned-panel').hidden=!isComparison();
 $$('[data-category]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===category)));
}
async function chooseCategory(id){
 setCategory(id);initialRun=null;
 return category==='kl'?loadKL(datasetId):isComparison()?loadAligned(datasetId,null,category):loadDataset(datasetId,true);
}
async function loadKL(id,focusRun=null,focusModel=null){
 const seq=++klSequence;++loadSeq;++alignedSequence;setCategory('kl');datasetId=id;
 const request=beginResultRequest('kl',id,focusRun);
 try{
  const nextKL=await publishedKL(manifest.updated_at);
  if(seq!==klSequence||category!=='kl')return;
  if(nextKL.updated_at!==manifest.updated_at)throw Error('发布版本尚在同步');
  klData=nextKL;
  const runs=klCaseRuns(klData).filter(r=>r.dataset===id);const requested=focusRun||initialRun;klRun=runs.find(r=>r.id===requested||r.trace_ids?.includes(requested))||klData.runs.find(r=>r.dataset===id&&r.id===requested)||(focusModel&&runs.find(r=>r.model===focusModel))||selectedKL(runs);if(klRun)klRunChoices.set(id,klRun.id);
  const wanted=Number(new URL(location).searchParams.get('apply'));
  if(!klRun?.applies.some(a=>a.apply===klApply))klApply=klRun?.applies.at(-1)?.apply??null;
  if(wanted&&klRun?.applies.some(a=>a.apply===wanted))klApply=wanted;
  const url=new URL(location);url.searchParams.set('category','kl');url.searchParams.set('dataset',id);if(klRun)url.searchParams.set('run',klRun.id);url.searchParams.delete('apply');if(focusRun)url.hash='';
  history.replaceState(null,'',url);renderNav();renderKL();showNotice('');finishResultRequest(request);
  if(focusRun)window.scrollTo({top:0,left:0,behavior:'instant'});
  $('#updated').textContent=date(manifest.updated_at);$('#updated').dateTime=manifest.updated_at;
 }catch(e){if(seq===klSequence&&category==='kl'){finishResultRequest(request,e);$('#connection').classList.add('stale');showNotice(`KL 数据读取失败，保留上次快照 · ${e.message}`);}}
}
function selectApply(index){
 klApply=Number(index);const url=new URL(location);url.searchParams.set('category','kl');url.searchParams.set('dataset',datasetId);url.searchParams.set('apply',String(index));url.hash='kl-inner';history.replaceState(null,'',url);renderKL();
}
function klPlotHeight(el,fallback){
 const h=typeof getComputedStyle==='function'?parseFloat(getComputedStyle(el).getPropertyValue('--kl-plot-height')):NaN;
 return Number.isFinite(h)&&h>=200?h:fallback;
}
function klEpochs(points){
 let protocol=null,epoch=0;
 return points.map(point=>{
  const next=point.protocol;
  if(next&&next!=='device_event_reported'){
   if(protocol&&protocol!==next)epoch++;
   protocol=next;
  }
  return {...point,epoch};
 });
}
function klChart(target,points,label,maxX,selectable=false,axisTicks=new Map()){
 points=klEpochs(points);
 let epoch,bestInEpoch=null;
 for(const p of points){
  if(epoch!==p.epoch){bestInEpoch=null;epoch=p.epoch;}
  if(p.eligible!==false&&Number.isFinite(p.y)&&p.y>0)bestInEpoch=Math.min(bestInEpoch??p.y,p.y);
  p.best=bestInEpoch;
 }
 const el=$(target);configureRoundBrush(el,null);
 const values=points.filter(p=>Number.isFinite(p.y)&&p.y>0);
 if(axisMode!=='round'){
  let readout=el.parentNode.querySelector('.cost-readout');
  if(!readout){readout=document.createElement('div');readout.className='cost-readout';readout.setAttribute('aria-live','polite');el.after(readout);}
  readout.hidden=false;
  const series={id:klRun.id,name:'KL',color:methodSeriesColor('KL'),points:points.map(p=>({...p,
   name:selectable?'Apply '+p.x:'Apply '+klApply+' · 内部 '+(axisTicks.get(p.x)?.text||p.x),
   applyButton:selectable?p.x:null,selected:selectable&&p.x===klApply}))};
  costChart(el,[series],{readout,both:true,scope:'kl',viewKey:klRun.id+(selectable?'':':apply'+klApply),redraw:renderKL});
  return;
 }
 const costReadout=el.parentNode.querySelector('.cost-readout');if(costReadout)costReadout.hidden=true;
 if(!points.length){bindMeasurementChart(el,[],'kl',renderKL);el.innerHTML='<div class="kl-empty">暂无有效测量<br><small>结果保存后自动更新，缺失值不补成 0。</small></div>';return;}
 const w=Math.max(el.clientWidth||600,300),h=klPlotHeight(el,330);
 const longest=Math.max(1,...[...axisTicks.values()].map(t=>t.text.length))*6;
 const rotate=longest>(w-110)/Math.max(1,maxX-1)-6;
 const pad={l:rotate?82:58,r:24,t:24,b:rotate?115:45};
 const domainValues=[...values.flatMap(p=>[p.y,...bandValues(p.timing,'kl')]),...points.map(p=>p.best)].filter(Number.isFinite);
 const scale=latencyScale(el,'kl',[0,Math.max(.001,...domainValues)*1.12],domainValues,pad.t,h-pad.b),{min:ymin,max:ymax}=scale;
 const x=v=>pad.l+(v-1)/Math.max(1,maxX-1)*(w-pad.l-pad.r),y=scale.project;
 let grid='',line='',bestLine='',last=null,lastBest=null;
 for(const v of scale.ticks){grid+=`<line data-chart-key="y-grid:${v}" x1="${pad.l}" x2="${w-pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#edf0f4"/><text data-chart-key="y-tick:${v}" x="${pad.l-8}" y="${y(v)+4}" text-anchor="end">${latencyTick(v)}</text>`;}
 for(let i=1;i<=maxX;i++){
  if(maxX>25&&i!==1&&i!==maxX&&i%5)continue;
  const tick=axisTicks.get(i),yy=h-pad.b+20;
  grid+=`<text data-chart-key="x-tick:${i}" class="kl-axis-tick" data-x="${i}" x="${x(i)}" y="${yy}" text-anchor="${rotate?'end':i===1?'start':i===maxX?'end':'middle'}" ${rotate?`transform="rotate(-60 ${x(i)} ${yy})"`:''}>${esc(tick?.text||String(i))}<title>${esc(tick?.detail||`${label} ${i}`)}</title></text>`;
 }
 let protocol;
 for(const p of points){
  if(p.epoch!==protocol){last=null;lastBest=null;}protocol=p.epoch;
  if(scale.valid(p.y)){line+=(last?' L':'M')+`${x(p.x)},${y(p.y)}`;last=p;}else last=null;
  if(scale.valid(p.best)){bestLine+=(lastBest?` H${x(p.x)} V${y(p.best)}`:`M${x(p.x)},${y(p.best)}`);lastBest=p;}
 }
 let markup=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}"><text data-chart-key="y-label" x="12" y="16">ms ↓${scale.log?' · log':''}</text>${grid}${sampleBandSVG(points,x,y,methodSeriesColor('KL'),'kl',el.id,false)}<path data-chart-key="kl-best" d="${bestLine}" fill="none" stroke="${methodSeriesColor('KL')}" stroke-width="2" stroke-dasharray="5 3"/><path data-chart-key="kl-measurements" d="${line}" fill="none" stroke="${methodSeriesColor('KL')}" stroke-width="2"/>${values.map(p=>`<circle${measurementMarker(p.measurement)} cx="${x(p.x)}" cy="${y(p.y)}" r="${selectable&&p.x===klApply?6:4}" fill="${methodSeriesColor('KL')}" ${selectable?`data-apply-point="${p.x}" role="button" tabindex="0" aria-label="选择 Apply ${p.x}，${fmt(p.y)} 毫秒"`:''}><title>${esc(label)} ${p.x}: ${fmt(p.y)} ms</title></circle>`).join('')}<text data-chart-key="x-label" x="${w/2}" y="${h-1}" text-anchor="middle">${esc(label)}</text>`;
 for(const p of points)if(!scale.valid(p.y))markup+=emptyMeasurementMark({...p,round:p.round??p.x},x(p.x),h-pad.b-6,methodSeriesColor('KL'));
 renderChartMarkup(el,markup+'</svg>');
 el._inspectionScale={min:1,max:maxX,ymin,ymax,logY:scale.log,invertY:scale.invert,width:w,height:h,left:pad.l,right:w-pad.r,top:pad.t,bottom:h-pad.b};
 bindMeasurementChart(el,values.map(p=>({...p.measurement,color:methodSeriesColor('KL')})),'kl',renderKL);
 el.querySelectorAll('[data-apply-point]').forEach(p=>{p.onclick=()=>selectApply(p.dataset.applyPoint);p.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectApply(p.dataset.applyPoint);}};});
}
function renderKL(){
 if(!manifest)return;
 const queue=$('#kl-queue');if(queue)queue.innerHTML='<table><thead><tr><th>顺序</th><th>测试集</th><th>模型</th><th>状态</th></tr></thead><tbody>'+(manifest.kl.queue||[]).map(q=>`<tr><td>${q.position}</td><td><a href="?category=kl&dataset=${encodeURIComponent(q.dataset)}&run=${encodeURIComponent(q.id)}#kl-panel">${esc(q.dataset)}</a></td><td>${esc(q.model)} / ${esc(q.effort)}</td><td>${klStatus(q.status)}</td></tr>`).join('')+'</tbody></table>';
 if(category!=='kl'||!manifest)return;
 renderNav();
 const options=klCaseRuns(klData).filter(r=>r.dataset===datasetId).map(r=>klRun?.model===r.model&&klRun.effort===r.effort?klRun:r);
 const selector=$('#kl-run-select');if(selector){selector.innerHTML=options.map(r=>`<option value="${esc(r.id)}" data-no-results="${!r.applies.some(a=>a.delivered?.accepted||(a.candidates||[]).length)}" ${r.id===klRun?.id?'selected':''}>${esc(r.model+' / '+r.effort+' · '+klStatus(r.status))}</option>`).join('');selector.value=klRun?.id||'';selector.onchange=e=>selectKLRun(e.target.value);}
 const meta=manifest.datasets.find(d=>d.id===datasetId);$('#kl-name').textContent=(meta?.title||datasetId)+' · KL';
 if(!klData){$('#kl-body').hidden=true;$('#kl-state').textContent='正在读取 KL 数据…';return;}
 if(!klRun){$('#kl-body').hidden=true;$('#kl-state').textContent='此测试集尚未登记 KL 实验';return;}
 $('#kl-body').hidden=false;const r=klRun,done=r.valid_rounds??r.applies.filter(a=>a.status==='completed').length;
 let provenance=$('#kl-source-details');if(!provenance){provenance=document.createElement('details');provenance.id='kl-source-details';provenance.className='data-section';$('#kl-body').append(provenance);}provenance.hidden=!r.external_source;if(r.external_source){provenance.innerHTML=`<summary>来源与计时</summary><div class="table-wrap"><p>${esc(r.model_id)} · ${esc(r.method_version)} · ${esc([...new Set((r.aligned?.points||[]).filter(p=>p.accepted).map(p=>p.protocol==='device_event_reported'?'协议未知':p.protocol||'协议未知'))].join(' / '))}</p><p>${r.apply_execution_count} 次执行 · ${r.applies_delivered} 次交付 · ${r.aligned.count} 次有效评测</p><p>Apply 图显示交付结果；候选图保留每次评测。累计时间取自运行成本记录 · ${r.data_quality?.missing_token_calls??"未知"} 次调用缺 token 总量</p><p>${r.independently_complete?'独立验收已记录':'独立验收未记录'} · 卡号映射未核验 · 工作区路径未公开</p><p>${esc(r.comparison_note)}</p></div>`;}
 $('#kl-state').textContent=`${r.model} / ${r.effort} · ${klStatus(r.status)} · ${'P50'}`;
 $('#kl-budget').textContent=`${r.valid_rounds!=null?'有效':'已交付'} ${done} / ${r.budget} Apply · 每 Apply ${r.apply_timeout_seconds==null?'未知':r.apply_timeout_seconds/60} 分钟 · 额外重试 ${r.max_retries??'未知'} · 单次评测/诊断 ${r.evaluation_timeout_seconds==null?'未知':r.evaluation_timeout_seconds/60} 分钟`;
 $('#kl-run-info').textContent=`开始 ${date(r.started_at)} · ${r.independently_complete?'独立完成':'结束'} ${date(r.finished_at)} · 候选评测 ${r.applies.reduce((n,a)=>n+a.evaluations,0)} 次${r.aligned?.budget_definition?` · 基础设施错误 ${r.aligned.infrastructure_errors} 次 · 归因未定 ${r.aligned.attribution_pending} 次`:''}`;
 $('#kl-apply').innerHTML=r.applies.map(a=>`<option value="${a.apply}" ${a.apply===klApply?'selected':''}>Apply ${a.apply} · ${a.round_outcome==='attribution_pending'?'待归因':klStatus(a.status)}${a.delivery_number?' · 第 '+a.delivery_number+' 次交付':''}</option>`).join('')||'<option value="">暂无 Apply</option>';
 $('#kl-apply').disabled=!r.applies.length;$('#kl-apply').value=klApply==null?'':String(klApply);$('#kl-apply').onchange=e=>selectApply(e.target.value);
 let best=null;const points=r.applies.map(a=>{const v=a.delivered?.accepted?a.delivered.latency_ms:null;if(v!=null)best=best==null?v:Math.min(best,v);return {x:a.apply,y:v,best,protocol:a.delivered?.protocol,status:a.status,timing:a.delivered?.timing,measurement:measurementInfo({...r,method:'KL'},{apply:a.apply,round:Math.max(0,...(r.aligned?.points||[]).filter(p=>p.counted&&p.apply<=a.apply).map(p=>p.round)),y:v,timing:a.delivered?.timing,protocol:a.delivered?.protocol}),axes:a.axes};});
 const axes=klAxisAnnotations(r);
 klChart('#kl-overview',points,r.external_source?'Apply 执行序号':'Apply',Math.max(r.budget||0,...r.applies.map(a=>a.apply)),true,axes.applies);
 for(const which of ['overview','candidates'])chartResetButton($('#kl-'+which),'kl-'+which,()=>{clearCostWindows('kl');if(which==='candidates')klApply=klRun.applies.at(-1)?.apply??null;renderKL();});
 const a=r.applies.find(a=>a.apply===klApply),inner=a?.candidates||[];best=null;
 const hasBudget=!!r.aligned?.budget_definition;
 const chartCandidates=hasBudget?inner.filter(c=>c.counted).sort((l,r)=>l.evaluation_round-r.evaluation_round):inner;
 const budgetTicks=new Map(chartCandidates.map((c,i)=>[i+1,{text:(i+1)+'(r'+c.evaluation_round+')',detail:'累计有效评测 '+c.evaluation_round+' · 原始候选 '+c.sequence}]));
 klChart('#kl-candidates',chartCandidates.map((c,i)=>{const v=klBudgetLatency(c);return {...c,x:hasBudget?i+1:c.sequence,y:v,best,timing:c.timing,measurement:measurementInfo({...r,method:'KL'},{apply:klApply,inner_sequence:c.sequence,round:r.aligned?.points.find(p=>p.apply===klApply&&p.inner_sequence===c.sequence)?.round,y:v,timing:c.timing,protocol:c.protocol}),axes:c.axes,eligible:v!=null,status:c.status};}),hasBudget?'本次 Apply 有效评测序号':'内部候选序号',Math.max(1,chartCandidates.length),false,hasBudget?budgetTicks:axes.candidates.get(klApply));
 $('#kl-inner-status').textContent=a?`${a.round_outcome==='attribution_pending'?'待归因':klStatus(a.status)} · 已用 ${(a.elapsed_seconds??a.elapsed_s)==null?'未知':fmt((a.elapsed_seconds??a.elapsed_s)/60,1)+' 分钟'} · ${a.evaluations} 次有效评测 · ${a.infrastructure_errors??"未知"} 次基础设施异常 · ${a.attribution_pending??"未知"} 次归因未定 · ${a.reused_snapshots??"未知"} 份结果复用快照`:'尚未启动；候选次数没有预设上限，受 Apply 时限约束。';
 $('#kl-candidate-rows').innerHTML=inner.map(c=>`<tr><td>${c.sequence}</td><td>${klStatus(c.status)}</td><td>${({compile:'编译失败',correctness:'正确性失败',performance:'正确，未过性能门槛'})[c.stage]||'—'}</td><td>${c.accepted?'通过':c.correctness_passed?'正确性通过':'—'}</td><td class="num">${fmt(c.latency_ms)}</td><td class="num">${fmt((c.reference_latency_ms??c.reference_ms))}</td><td>${klBudgetLabel(c)}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">暂无候选评测记录</td></tr>';
 $('#kl-apply-rows').innerHTML=r.applies.map(a=>`<tr><td><button data-apply-row="${a.apply}">Apply ${a.apply}</button></td><td>${a.round_outcome==='attribution_pending'?'待归因':klStatus(a.status)}</td><td>${a.evaluations}</td><td>${a.infrastructure_errors??"未知"}</td><td class="num">${fmt(a.delivered?.latency_ms)}</td><td class="num">${(a.elapsed_seconds??a.elapsed_s)==null?'—':fmt((a.elapsed_seconds??a.elapsed_s)/60,1)}</td><td>${date(a.ended_at)}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">已登记任务，等待正式启动</td></tr>';
 $$('[data-apply-row]').forEach(b=>b.onclick=()=>selectApply(b.dataset.applyRow));
 $('#kl-events').innerHTML=(klData.task_events||[]).filter(e=>e.run_id===r.id).map(e=>`<li class="task-event kl-task-event"><time datetime="${esc(e.at)}">${date(e.at)}</time><span class="event-tag ${esc(e.kind)}">${({started:'开始',paused:'暂停',resumed:'恢复',completed:'独立完成',ended:'已结束'})[e.kind]||'待核对'}</span><p>${esc(e.reason)}</p></li>`).join('')||'<li class="empty">尚未开始，启动后自动记录。</li>';
 $('#kl-json').onclick=()=>download(`kl-${datasetId}.json`,JSON.stringify(r,null,2),'application/json');
 $('#kl-csv').onclick=()=>{const lines=['apply,candidate,status,p50_ms,reference_p50_ms,accepted,reused,counted,evaluation_round,budget_reason,elapsed_seconds,reported_tokens,missing_responses,disputed,tokens_complete'];for(const a of r.applies)for(const c of a.candidates)lines.push([a.apply,c.sequence,c.status,c.latency_ms??'',(c.reference_latency_ms??c.reference_ms)??'',c.accepted,c.reused,c.counted,c.evaluation_round,c.budget_reason,c.axes?.elapsed_s,c.axes?.tokens,c.axes?.missing_responses,c.axes?.disputed,c.axes?.tokens_complete].join(','));download(`kl-${datasetId}-candidates.csv`,lines.join('\n'),'text/csv');};
}

// A shared view: only reads published numeric results, never changes experiments.
let alignedSequence=0,alignedDataset=null,alignedRun=null;
const alignedViews=new Map();
function alignedViewKey(dataset){return (dataset.comparison_scope||'aligned')+':'+dataset.id+':'+axisMode;}
function alignedView(dataset,series){
 const key=alignedViewKey(dataset);
 if(!alignedViews.has(key))alignedViews.set(key,{visible:new Set(series.filter(r=>axisMode!=='round'||r.model.startsWith('Astra 6.2')).map(r=>r.id)),mode:'best',zoom:false,compressed:false,visualScale:1});
 return alignedViews.get(key);
}
function alignedPeers(dataset){return klCaseRuns(klData).filter(r=>r.dataset===dataset.id);}
function alignedSeries(dataset,run){
 const series=dataset.runs.filter(r=>r.method!=='B0'&&showBVRun(r,dataset.comparison_scope)&&(comparisonHasB(dataset.comparison_scope)||isVSeries(r))).map(r=>({
  id:r.id,edition:r.edition,model:r.model,effort:r.effort,method:methodLabel(r),baseMethod:r.method,available:r.search.length>0,color:comparisonColor(r,dataset.comparison_scope||'aligned'),dash:seriesDash(r),
  points:r.search.map(p=>({...p,round:p.round,y:value(p),status:p.status,axes:p.axes,recorded_at:p.recorded_at,timing:p.timing,measurement:measurementInfo(r,{...p,y:p.timing?.p50_ms})}))
 }));
 for(const r of alignedPeers(dataset,run))series.push({id:r.id,model:r.model,effort:r.effort,method:'Aligned KL',baseMethod:'KL',available:(r.aligned?.points||[]).some(p=>p.counted),color:comparisonColor({...r,baseMethod:'KL'},dataset.comparison_scope||'aligned'),dash:DASH[r.model]||'',
  points:(r.aligned?.points||[]).filter(p=>p.counted).map(p=>({...p,y:klBudgetLatency(p),eligible:klBudgetLatency(p)!=null,measurement:measurementInfo({...r,method:'KL'},{...p,y:p.latency_ms})}))});
 for(const r of dataset.cakeRuns||[]){
  const line=window.cannbotDashboard.toSeries(r,comparisonColor({...r,baseMethod:'CannBot'},dataset.comparison_scope||'all'));
  series.push({...line,points:line.points.map(p=>({...p,round:p.index}))});
 }
 for(const line of series)if(line.baseMethod==='KL')line.points=klEpochs(line.points);
 return series;
}
async function loadAligned(id,focusRun=null,scope=isComparison()?category:'aligned',push=false){
 scope=isComparison(scope)?scope:'aligned';
 const seq=++alignedSequence;++klSequence;++loadSeq;setCategory(scope);
 const meta=manifest.datasets.find(d=>d.id===id)||manifest.datasets[0];datasetId=meta.id;
 const request=beginResultRequest(scope,meta.id,focusRun,push);
 try{
  const [d,k,cake]=await Promise.all([
   datasetJSON(meta),
   publishedKL(),
   comparisonHasB(scope)&&manifest.cannbot?getJSON("./api/v1/"+manifest.cannbot.url+"?v="+encodeURIComponent(manifest.updated_at)):null
  ]);
  if(seq!==alignedSequence||category!==scope)return;
  if(d.updated_at!==manifest.updated_at||k.updated_at!==manifest.updated_at||(cake&&cake.updated_at!==manifest.updated_at))throw Error('发布版本尚在同步');
  cache.set(meta.id,d);klData=k;const cakeRows=(cake?.runs||[]).filter(r=>r.dataset===d.id);
  const cakeRuns=cakeRows.filter((r,i)=>!cake.slots?.includes(r)||!cakeRows.some(other=>other.model===r.model&&!cake.slots?.includes(other))&&cakeRows.findIndex(other=>other.model===r.model)===i);
  alignedDataset={...d,comparison_scope:scope,cakeRuns};alignedRun=klCaseRuns(k).find(r=>r.dataset===meta.id);needsReload=false;
  const series=alignedSeries(alignedDataset,alignedRun),view=alignedView(alignedDataset,series);
  if(focusRun&&series.some(r=>r.id===focusRun)){view.visible.add(focusRun);focusedRun=focusRun;}else if(focusRun)focusedRun=null;
  const url=new URL(location);url.searchParams.set('category',scope);url.searchParams.set('dataset',meta.id);url.searchParams.delete('apply');url.searchParams.delete('edition');
  if(focusRun)url.searchParams.set('run',focusRun);else if(!series.some(r=>r.id===url.searchParams.get('run')))url.searchParams.delete('run');
  if(focusRun)url.hash='';history.replaceState(null,'',url);
  $('#aligned-name').textContent=`${d.title} · ${comparisonHasB(scope)?'All':'V/Aligned KL'}`;
  renderNav();renderAligned('#aligned-content',alignedDataset,alignedRun);showNotice('');finishResultRequest(request);
  $('#updated').textContent=date(manifest.updated_at);$('#updated').dateTime=manifest.updated_at;
  if(focusRun)window.scrollTo({top:0,left:0,behavior:'instant'});
 }catch(e){if(seq===alignedSequence&&category===scope){finishResultRequest(request,e);needsReload=true;showNotice(`对比数据读取失败，保留上次快照 · ${e.message}`);}}
}
function animateAlignedCompression(view,host,key){
 cancelAnimationFrame(view.compressionFrame);const from=view.visualScale??1,to=view.compressed?2/3:1;
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){view.visualScale=to;view.paintCompression?.(to);return;}
 const start=performance.now();
 function frame(now){
  if(!host.isConnected||host.dataset.comparisonKey!==key)return;
  const t=Math.min(1,(now-start)/520),eased=t*t*(3-2*t);view.visualScale=from+(to-from)*eased;view.paintCompression?.(view.visualScale);
  if(t<1)view.compressionFrame=requestAnimationFrame(frame);
 }
 view.compressionFrame=requestAnimationFrame(frame);
}
function renderAligned(target,dataset,run,previewIds=[]){
 const host=$(target);if(!host||!dataset)return;
 const series=alignedSeries(dataset,run);
 const all=series,key=alignedViewKey(dataset),view=alignedView(dataset,series);
 host.dataset.comparisonKey=key;
 const selected=all.filter(r=>view.visible.has(r.id)||previewIds.includes(r.id)),peers=alignedPeers(dataset,run);
 const points=peers.flatMap(r=>(r.aligned?.points||[]).map(p=>({...p,run_id:r.id,model:r.model,effort:r.effort})));
 const records=dataset.runs.filter(r=>showBVRun(r,dataset.comparison_scope)&&(comparisonHasB(dataset.comparison_scope)||isVSeries(r)));
 const redraw=()=>renderAligned(target,dataset,run);
 const retainedControls=host.querySelector(':scope > .aligned-controls'),retainedCard=host.querySelector(':scope > .aligned-card'),retainedChart=host.querySelector('.aligned-chart'),retainedRange=host.querySelector('.comparison-range');
 const recordKey=(dataset.comparison_scope||'aligned')+':'+dataset.id;
 const retainedRecords=new Map(host.dataset.recordsKey===recordKey?[...host.querySelectorAll(':scope > details[data-record-panel]')].map(d=>[d.dataset.recordPanel,d]):[]);host.dataset.recordsKey=recordKey;
 const scaffold=`<p class="kl-caption aligned-note">延迟 · P50</p>
 <div class="aligned-controls"></div>
 <section class="chart-card aligned-card"><div class="chart-title"><h3>速度曲线</h3></div><div class="plot-options"><div class="segments" aria-label="曲线指标"><button data-aligned-mode="best" aria-pressed="${view.mode==='best'}" class="${view.mode==='best'?'selected':''}">搜索最优</button><button data-aligned-mode="raw" aria-pressed="${view.mode==='raw'}" class="${view.mode==='raw'?'selected':''}">逐次测量</button></div><label><input data-aligned-zoom type="checkbox" ${view.zoom?'checked':''}> 收敛放大</label><span class="mark-key">● 测量 · — 最优阶梯 · × 失败</span><button data-aligned-csv>CSV ↓</button></div>
 <div class="chart aligned-chart" tabindex="0" role="img" aria-label="${comparisonHasB(dataset.comparison_scope)?'全部结果':'V 与 Aligned KL'} 按有效评测次数对比"></div><div class="readout aligned-readout" aria-live="polite"></div></section>
 <details class="data-section" data-record-panel="kl"><summary>KL 展开记录 · ${points.length} 条</summary><div class="table-wrap rounds-wrap"><table><thead><tr><th>模型 / effort</th><th>累计轮次</th><th>Apply</th><th>内部序号</th><th>结果</th><th>延迟 ms</th><th>记录时间 SGT</th></tr></thead><tbody>${points.map(p=>`<tr><td>${esc(p.model)} / ${esc(p.effort)}</td><td>${p.counted?'r'+p.round:'不计轮次'}</td><td>${p.apply}</td><td>${p.inner_sequence}</td><td>${klStatus(p.status)}</td><td>${fmt(p.latency_ms)}</td><td>${date(p.recorded_at)}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">暂无 KL 内部评测；保存后自动更新</td></tr>'}</tbody></table></div></details>
 <details class="data-section" data-record-panel="bv"><summary>${comparisonHasB(dataset.comparison_scope)?'B/V':'V'} 实验记录</summary><div class="table-wrap"><table><thead><tr><th>模型 / effort</th><th>方法</th><th>状态</th><th>轮次</th><th>搜索最优 ms</th><th>正式结果 ms</th><th>完成 SGT</th></tr></thead><tbody>${records.map(r=>`<tr><td>${esc(r.model)} / ${esc(r.effort)}</td><td>${esc(methodDisplayLabel(r))}</td><td>${badge(r.status)}</td><td>${r.reported_attempts}/${r.budget}</td><td>${r.method==='B0'?'正确性 · '+(r.accepted===true?'通过':r.accepted===false?'未接受':'待定'):fmt(r.search_best_ms)}</td><td>${fmt(r.formal?.p50_ms)}</td><td>${date(r.finished_at)}</td></tr>`).join('')}</tbody></table></div></details>`;
 // Preserve the actual slider node while dragging; detaching a native range ends its gesture.
 const template=document.createElement('template');template.innerHTML=scaffold;
 for(const child of [...host.children])if(child!==retainedCard&&child!==retainedControls)child.remove();
 let afterChart=false;
 for(const child of [...template.content.children]){
  if(child.classList.contains('aligned-controls')&&retainedControls)continue;
  if(child.classList.contains('aligned-card')){if(!retainedCard)host.append(child);afterChart=true;}
  else if(!afterChart&&retainedCard)host.insertBefore(child,retainedControls||retainedCard);
  else if(child.matches('details[data-record-panel]')&&retainedRecords.has(child.dataset.recordPanel)){
   const saved=retainedRecords.get(child.dataset.recordPanel);
   if(saved.innerHTML!==child.innerHTML){const scroll=saved.querySelector('.table-wrap')?.scrollTop||0;saved.innerHTML=child.innerHTML;if(saved.querySelector('.table-wrap'))saved.querySelector('.table-wrap').scrollTop=scroll;}
   host.append(saved);
  }else host.append(child);
 }
 renderComparisonControls(host.querySelector('.aligned-controls'),all,view.visible,dataset.comparison_scope||'aligned',redraw);
 chartResetButton(host.querySelector('.aligned-chart'),'comparison',()=>{roundWindows.delete((dataset.comparison_scope||'aligned')+':'+dataset.id);clearLatencyWindows(dataset.comparison_scope||'aligned',dataset.id);clearCostWindows(dataset.comparison_scope||'aligned',dataset.id);view.zoom=false;view.compressed=false;view.visualScale=1;redraw();});
 host.querySelector('[data-aligned-zoom]').checked=view.zoom;
 host.querySelectorAll('[data-aligned-mode]').forEach(button=>{const active=button.dataset.alignedMode===view.mode;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));});
 host.querySelectorAll('[data-aligned-mode]').forEach(el=>el.onclick=()=>{view.mode=el.dataset.alignedMode;redraw();});
 host.querySelector('[data-aligned-zoom]').onchange=e=>{clearLatencyWindows(dataset.comparison_scope||'aligned',dataset.id);view.zoom=e.target.checked;redraw();};
 host.querySelector('[data-aligned-csv]').onclick=()=>{
  const rows=all.filter(r=>view.visible.has(r.id)).flatMap(r=>r.points.map(p=>[r.id,r.model,r.effort,r.baseMethod,p.round,p.apply,p.inner_sequence??p.candidate,p.status,p.counted??true,p.y,p.job_id,p.stage,p.recorded_at??p.finished_at,p.axes?.elapsed_s,p.axes?.tokens]));
  download('aligned-'+dataset.id+'.csv',['run_id,model,effort,method,evaluation_index,apply,candidate,status,counted,p50_ms,job_id,stage,recorded_at,elapsed_seconds,reported_tokens',...rows.map(row=>row.map(csvCell).join(','))].join('\n'),'text/csv');
 };
 if(axisMode!=='round'){
  if(retainedRange)retainedRange.hidden=true;
  const chart=host.querySelector('.aligned-chart');configureRoundBrush(chart,null);chart.setAttribute('aria-label','Aligned KL · '+axisText());
  costChart(chart,selected.map(r=>({...r,name:r.model+' '+r.method,points:r.points.map(p=>({...p,name:'r'+p.round+(p.apply?' · Apply '+p.apply:'' )}))})),{best:view.mode==='best',zoom:view.zoom,scope:dataset.comparison_scope||'aligned',redraw,readout:host.querySelector('.aligned-readout')});
  return;
 }
 const chart=host.querySelector('.aligned-chart'),w=Math.max(320,chart.clientWidth||800),h=klPlotHeight(chart,340),pad={l:66,r:20,t:26,b:45},maxX=Math.max(30,...selected.flatMap(r=>r.points.map(p=>p.round*(r.baseMethod==='KL'?(view.visualScale??1):1))));
 const [minRound,maxRound]=comparisonWindow(dataset.comparison_scope||'aligned',maxX);
 renderRoundRange(chart,dataset.comparison_scope||'aligned',maxX,redraw);
 const displayed=r=>{let best=null,epoch;return r.points.map(p=>{if(epoch!==p.epoch){best=null;epoch=p.epoch;}if(Number.isFinite(p.y)&&p.y>0)best=best==null?p.y:Math.min(best,p.y);return {...p,viewY:view.mode==='best'?best:p.y,viewX:p.round*(r.baseMethod==='KL'?(view.visualScale??1):1)};});};
 const inRange=p=>p.viewX>=minRound&&p.viewX<=maxRound;
 let values=selected.flatMap(r=>displayed(r).filter(p=>inRange(p)&&p.viewY!=null).flatMap(p=>[p.viewY,p.y,...bandValues(p.timing,dataset.comparison_scope||'aligned')]).filter(Number.isFinite)),ymin=0,ymax=Math.max(.001,...values)*1.08;
 if(view.zoom&&values.length){const tails=selected.map(r=>Math.min(...displayed(r).filter(p=>inRange(p)&&p.viewY!=null).map(p=>p.viewY))).filter(Number.isFinite);if(tails.length){const lo=Math.min(...tails),hi=Math.max(...tails),space=Math.max((hi-lo)*.15,hi*.035,.000001);ymin=Math.max(0,lo-space);ymax=hi+space;}}
 const bandDomain=selected.flatMap(r=>bandPoints(r.points,view.mode==='best').filter(p=>{const v=p.round*(r.baseMethod==='KL'?(view.visualScale??1):1);return v>=minRound&&v<=maxRound;})).flatMap(p=>bandValues(p.bandTiming,dataset.comparison_scope||'aligned'));
 if(bandDomain.length){ymin=Math.min(ymin,Math.min(...bandDomain)*.98);ymax=Math.max(ymax,Math.max(...bandDomain)*1.04);}
 const scale=latencyScale(chart,dataset.comparison_scope||'aligned',latencyWindow(chart,dataset.comparison_scope||'aligned',[ymin,ymax]),[...values,...bandDomain],pad.t,h-pad.b);
 [ymin,ymax]=[scale.min,scale.max];
 const x=n=>pad.l+(n-minRound)/Math.max(1,maxRound-minRound)*(w-pad.l-pad.r),y=scale.project,clip='aligned-clip-'+target.replace(/[^a-z]/g,'');
 let svg=`<svg viewBox="0 0 ${w} ${h}" role="img"><title>Aligned KL，横轴为有效评测序号，纵轴为延迟毫秒</title><defs><clipPath id="${clip}"><rect x="${pad.l}" y="${pad.t}" width="${w-pad.l-pad.r}" height="${h-pad.t-pad.b}"/></clipPath></defs>`;
 for(const v of scale.ticks)svg+=`<line data-chart-key="y-grid:${v}" x1="${pad.l}" x2="${w-pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#edf0f4"/><text data-chart-key="y-tick:${v}" x="${pad.l-8}" y="${y(v)+4}" text-anchor="end">${latencyTick(v)}</text>`;
 for(const v of [...new Set([minRound,...ticks(minRound,maxRound,w<500?4:8).filter(Number.isInteger),maxRound])])svg+=`<text data-chart-key="x-tick:${v}" x="${x(v)}" y="${h-22}" text-anchor="middle">${v}</text>`;
 svg+=`<text data-chart-key="y-label" x="12" y="16">ms ↓${scale.log?' · log':''}</text><text data-chart-key="x-label" x="${w/2}" y="${h-3}" text-anchor="middle">轮次${view.compressed?' · KL r ÷ 1.5':''}</text><g clip-path="url(#${clip})">`;
 function curvePath(r,ratio=1){let best=null,path='',last=false,protocol;for(const p of r.points){if(p.epoch!==protocol){last=false;best=null;}protocol=p.epoch;if(Number.isFinite(p.y)&&p.y>0)best=best==null?p.y:Math.min(best,p.y);const v=view.mode==='best'?best:p.y;if(!scale.valid(v)){last=false;continue;}path+=last?(view.mode==='best'?` H${x(p.round*ratio)} V${y(v)}`:` L${x(p.round*ratio)},${y(v)}`):` M${x(p.round*ratio)},${y(v)}`;last=true;}return path;}
 const compression=view.visualScale??(view.compressed?2/3:1);
 for(const r of selected){const kl=r.baseMethod==='KL',ratio=kl?compression:1;
  svg+=`<g data-comparison-series="${esc(r.id)}">`+sampleBandSVG(r.points.map(p=>({...p,x:p.round*ratio})),x,y,r.color,dataset.comparison_scope||'aligned',r.id,view.mode==='best')+`<path data-aligned-curve="${esc(r.id)}" d="${curvePath(r,ratio)}" fill="none" stroke="${r.color}" stroke-width="${kl?2.6:1.8}" stroke-dasharray="${r.dash}"/>`;
  for(const p of r.points){const pos=x(p.round*ratio);if(scale.valid(p.y))svg+=`<circle${measurementMarker(p.measurement)} data-real-round="${p.round}" cx="${pos}" cy="${y(p.y)}" r="3" fill="${r.color}"><title>${esc(r.model+' '+r.method)} r${p.round}${p.apply?' · Apply '+p.apply+' / 内部 '+p.inner_sequence:''}: ${fmt(p.y)} ms</title></circle>`;else svg+=emptyMeasurementMark(p,pos,h-pad.b-6,r.color);}
  svg+='</g>';
 }
 svg+='</g></svg>';renderChartMarkup(chart,svg);
 bindMeasurementChart(chart,selected.flatMap(r=>r.points.filter(p=>p.y!=null).map(p=>({...p.measurement,color:r.color}))),dataset.comparison_scope||'aligned',redraw);
 configureRoundBrush(chart,{scope:dataset.comparison_scope||'aligned',maximum:maxX,min:minRound,max:maxRound,ymin,ymax,logY:scale.log,invertY:scale.invert,width:w,height:h,left:pad.l,right:w-pad.r,top:pad.t,bottom:h-pad.b,redraw});
 view.paintCompression=ratio=>{
  for(const r of selected.filter(r=>r.baseMethod==='KL')){
   const group=[...chart.querySelectorAll('[data-comparison-series]')].find(el=>el.dataset.comparisonSeries===r.id);if(!group)continue;
   group.querySelector('[data-aligned-curve]').setAttribute('d',curvePath(r,ratio));
   group.querySelectorAll('[data-real-round]').forEach(el=>el.setAttribute('cx',x(+el.dataset.realRound*ratio)));
   group.querySelectorAll('[data-failed-round]').forEach(el=>el.setAttribute('d',`M${x(+el.dataset.failedRound*ratio)-3},${h-pad.b-9}l6 6m0 -6l-6 6`));
  }
  inspect(cursor);
 };
 const readout=host.querySelector('.aligned-readout');
 function inspect(n){readout.innerHTML=`<strong>r${n}</strong>`+selected.map(r=>{const actual=r.baseMethod==='KL'?Math.round(n/(view.visualScale||1)):n,p=r.points.find(p=>p.round===actual);return `<span style="--color:${r.color}"><i class="swatch"></i>${esc(r.model+' '+r.method)} r${actual} ${p?.apply?'Apply '+p.apply+' · ':''}<strong>${fmt(p?.y)}</strong>${p?.y!=null?' ms':p?' · '+pointStatus(p):' · 无记录'}</span>`;}).join('');}
 let cursor=Math.round((run?.aligned?.count||1)*(view.visualScale||1));inspect(cursor);
 chart.onpointermove=e=>{cursor=Math.min(maxRound,Math.max(minRound,Math.round(minRound+(e.clientX-chart.getBoundingClientRect().left-pad.l)/(w-pad.l-pad.r)*(maxRound-minRound))));inspect(cursor);};
 chart.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();cursor=Math.max(minRound,Math.min(maxRound,cursor+(e.key==='ArrowRight'?1:-1)));inspect(cursor);}};
 if(!values.length)readout.insertAdjacentHTML('afterbegin','<span>所选曲线暂无有效计时</span>');
 if(view.zoom)readout.insertAdjacentHTML('afterbegin',`<span>放大范围 ${fmt(ymin)}–${fmt(ymax)} ms，范围外测量已裁剪</span>`);
}
