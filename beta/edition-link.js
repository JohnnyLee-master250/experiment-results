/* Edition links carry the current route and resolve run IDs against the other manifest. */
(()=>{
 const link=document.querySelector('[data-edition-link]');
 if(!link)return;
 const destination=new URL(link.getAttribute('href'),location);
 const toArchive=destination.pathname.split('/').includes('archive');
 const api=new URL((destination.pathname.endsWith('/beta/')?'../':'./')+'api/v1/index.json',destination);
 let target=null;
 const family=name=>String(name||'').split(' ')[0];
 function update(){
  const url=new URL(destination),source=new URL(location);
  url.search=source.search;url.hash=source.hash;
  const q=url.searchParams,view=typeof betaView==='string'?betaView:q.get('view')||'queue';
  const returnGenerations=!toArchive&&view==='comparison'&&q.get('compare_origin')==='generations';
  q.set('view',returnGenerations?'generations':view==='generations'?'comparison':view);
  if(toArchive&&view==='generations')q.set('compare_origin','generations');else q.delete('compare_origin');
  if(!toArchive&&q.get('category')==='all-with-b01')q.set('category','all');
  if(!toArchive)q.delete('edition');
  if(!toArchive&&q.has('ws'))q.set('ws',q.get('ws').replace(/-r\d+$/,''));
  const id=q.get('run');
  if(id&&target){
   const rows=target.workspaces?.rows||[],from=manifest?.workspaces?.rows.find(r=>r.id===id);
   let match=rows.find(r=>r.id===id);
   if(!match&&from){
    const candidates=rows.filter(r=>r.dataset===from.dataset&&r.method===from.method&&family(r.model)===family(from.model));
    match=candidates.find(r=>r.method_version===from.method_version)||candidates.find(r=>r.method_version===from.method+'-r1')||candidates[0];
   }
   if(match)q.set('run',match.id);else q.delete('run');
   if(match?.id!==id){q.delete('apply');if(url.hash.includes(id))url.hash='';}
  }
  if(target&&q.get('dataset')&&!target.datasets.some(d=>d.id===q.get('dataset')))q.delete('dataset');
  if(view==='logs')for(const id of ['category','dataset','kind'])q.set('log_'+id,document.querySelector('#beta-log-'+id).value);
  if(['comparison','generations'].includes(view)&&window.resultComparison){
   const {round,layout,group}=window.resultComparison.state;
   for(const [key,value] of Object.entries({round,layout,group}))q.set('bar_'+key,value);
  }
  link.href=url.href;
 }
 const ready=fetch(api).then(r=>r.ok?r.json():null).then(value=>{target=value;update();}).catch(()=>{});
 for(const event of ['pointerenter','focus','contextmenu','pointerdown'])link.addEventListener(event,update);
 link.addEventListener('click',async event=>{
  update();if(target||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();await ready;update();location.assign(link.href);
 });
 const route=new URL(location).searchParams;
 if(['comparison','generations'].includes(route.get('view'))){
  const restoreComparison=()=>{
  if(!window.resultComparison?.state.version)return false;
  for(const field of ['group','layout']){
   const choice=route.get('bar_'+field);
   if(['task','model','kernel'].includes(choice))document.querySelector('[data-bar-'+field+'="'+choice+'"]')?.click();
  }
  const slider=document.querySelector('#comparison-round'),n=Number(route.get('bar_round'));
  if(slider&&Number.isInteger(n)&&n>=5&&n<=50){slider.value=n;slider.dispatchEvent(new Event('input'));}
  return true;};
  if(!restoreComparison()){const watcher=new MutationObserver(()=>{if(window.resultComparison?.state.version){watcher.disconnect();restoreComparison();}});watcher.observe(document.querySelector('#comparison-grid'),{childList:true});}
 }
 if(route.get('view')==='logs'){
  const restore=()=>{let waiting=false;for(const field of ['category','dataset','kind']){
   const value=route.get('log_'+field),el=document.querySelector('#beta-log-'+field);if(!value||el.value===value)continue;
   if([...el.options].some(option=>option.value===value)){el.value=value;el.dispatchEvent(new Event('change'));}else waiting=true;
  }return !waiting;};
  if(!restore()){const observer=new MutationObserver(()=>{if(restore())observer.disconnect();});observer.observe(document.querySelector('#beta-log-dataset'),{childList:true});setTimeout(()=>observer.disconnect(),10000);}
 }
 window.addEventListener('popstate',update);
 update();
})();
