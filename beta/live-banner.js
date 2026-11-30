function methodLabel(run){if(run?.edition==='bv-20261126')return run.baseMethod||run.method;const label=run?.method_version||run?.method||'';return /^B[0-3]$/.test(label)?label+'-r1':label==='V0'?'V0-r2':label;}
function methodDisplayLabel(run){const label=methodLabel(run);return ['Sol 6.2','DeepSeek'].includes(run?.model)&&/^B[0-3]-r\d+$/.test(label)?label.split('-r')[0]:label;}
function runCategory(run){return run?.method==='KL'||run?.category==='kl'?'kl':run?.method==='V0'||/^V0-r/.test(run?.method_version||'')?'aligned':'bv';}
const bannerEscape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function cakeRunningLink(run,card=false){
 const href='?'+new URLSearchParams({view:'cannbot',cake_dataset:run.dataset,cake_model:run.model});
 const label=bannerEscape(run.dataset)+' · '+bannerEscape(run.model)+' '+bannerEscape(run.effort)+' · CannBot';
 const progress=run.rounds_completed==null?'':` · ${bannerEscape(run.rounds_completed)}/${bannerEscape(run.round_budget)} 轮`;
 return `<a href="${bannerEscape(href)}"${card?' class="running-link"':''}>${card?'<span class="swatch"></span>':''}<strong>${label}</strong>${progress} <span aria-hidden="true">↗</span></a>`;
}
function manifestRunningRuns(manifest){
 return [...(manifest?.running_runs||[]),...(manifest?.kl?.running_runs||[]),...(manifest?.cannbot?.running_runs||[])];
}
function runningBannerHTML(runs){
 return runs.length?'正在运行： '+runs.map(r=>r.method==='CAKE'?cakeRunningLink(r):`<a href="?view=results&category=${runCategory(r)}&dataset=${bannerEscape(r.dataset)}&run=${bannerEscape(r.id)}" data-beta-banner-run="${bannerEscape(r.id)}" data-target="${bannerEscape(r.dataset)}" data-category="${runCategory(r)}">${bannerEscape(r.dataset)} · ${bannerEscape(r.model)} ${bannerEscape(methodDisplayLabel(r))}${r.method==='KL'?` · ${r.valid_rounds!=null?'有效 '+r.valid_rounds+'/'+r.budget+' · ':''}Apply ${r.current_apply??r.reported_attempts} · r${r.internal_round??0}`:` · ${r.reported_attempts}/${r.budget} 轮`} <span aria-hidden="true">↗</span></a>`).join('<span class="beta-banner-divider" aria-hidden="true">·</span>'):'当前暂无运行任务 <a href="?view=queue" data-beta-banner-queue>查看队列 ↗</a>';
}
