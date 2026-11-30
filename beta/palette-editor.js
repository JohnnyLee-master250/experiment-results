(() => {
 const $=s=>document.querySelector(s), byId=id=>document.getElementById(id);
 const store=paletteStore;
 let state=store.read(),group='models',selected=new Set(['Astra 6.2']),mode='HSB',chart='results';
 let draft={},undo=null,invalid=false,value=[0,0,1],notice='';
 const base=()=>store.colors(state), scheme=()=>state.schemes.find(p=>p.id===state.active);
 const chosen=()=>picker.hex(picker.rgb(value));
 function current(){
   const out=base();
   for(const g of ['models','methods'])Object.assign(out[g],draft[g]);
   return out;
 }
 function dirty(){return Object.values(draft).some(g=>Object.keys(g).length)}
 function button(text,fn){
   const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b;
 }
 function save(next,remember=true){
   try{store.write(next)}catch{$('#draft-status').textContent='本地存储不可用，修改尚未保存';return false}
   if(remember)undo=structuredClone(state);state=next;store.apply(base());syncPaletteMenu();return true;
 }
 function ask(title,name){
   const dlg=$('#ask'), input=$('#ask-name');$('#ask-title').textContent=title;
   input.hidden=name===undefined;input.required=!input.hidden;input.value=name??'';
   function validate(){
     const duplicate=!input.hidden && state.schemes.some(s=>s.name===input.value.trim() && !(title==='重命名方案'&&s.id===state.active));
     const reserved=!input.hidden && input.value.trim()==='默认方案';
     input.setCustomValidity(duplicate||reserved?'方案名已存在':'');
     $('#confirm').disabled=!input.hidden&&!input.value.trim();
   }
   validate();input.oninput=validate;
   dlg.returnValue='';dlg.showModal();if(!input.hidden){input.focus();input.select()}
   return new Promise(resolve=>dlg.addEventListener('close',()=>resolve(dlg.returnValue==='ok'?(input.hidden?true:input.value.trim()):false),{once:true}));
 }
 const discard=async()=>!dirty()||await ask('放弃未应用的颜色？');
 function refreshSelection(){
   const c=current()[group][[...selected][0]];
   if(c)value=picker.hsv(picker.parse(c),value[0]);invalid=false;
 }
 let pendingCard=null;
 function animateCard(el,frames){
   const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:190;
   return el.animate(frames,{duration,easing:'ease-out'}).finished.catch(()=>{});
 }
 function positions(){
   const list=$('#schemes');
   const cards=new Map([...list.children].map(el=>[el.dataset.schemeId||el.id,el.getBoundingClientRect()]));
   return {cards,height:getComputedStyle(list).height};
 }
 function slideCards(before){
   for(const el of $('#schemes').children){
     const old=before.cards.get(el.dataset.schemeId||el.id);
     if(!old)continue;
     const now=el.getBoundingClientRect(),x=old.left-now.left,y=old.top-now.top;
     if(x||y)animateCard(el,[{transform:'translate('+x+'px,'+y+'px)'},{transform:'none'}]);
   }
   const list=$('#schemes'),height=getComputedStyle(list).height;
   if(before.height!==height)animateCard(list,[{height:before.height},{height}]);
 }
 function enterCard(el){animateCard(el,[{opacity:0,transform:'translateY(4px) scale(.96)'},{opacity:1,transform:'none'}])}
 function nameCard(){
   if(pendingCard){pendingCard.el.querySelector('input')?.focus();return Promise.resolve(false)}
   const form=document.createElement('form'),input=document.createElement('input');
   form.className='scheme scheme-entry';input.maxLength=40;input.value=uniqueName();
   input.setAttribute('aria-label','新配色方案名称');
   const submit=button('✓',()=>{});submit.type='submit';submit.setAttribute('aria-label','保存方案名称');
   form.append(input,submit);
   const before=positions();$('#add').before(form);slideCards(before);enterCard(form);input.focus();input.select();
   return new Promise(resolve=>{
     let closing=false;
     async function finish(name,immediate=false){
       if(closing&&!immediate)return;
       closing=true;
       if(!immediate&&!name)await animateCard(form,[{opacity:1},{opacity:0,transform:'scale(.96)'}]);
       if(pendingCard?.el!==form)return;
       const before=positions();pendingCard=null;form.remove();
       if(!name){slideCards(before);if(document.activeElement===document.body)$('#add').focus()}
       resolve(name);
     }
     pendingCard={el:form,cancel:immediate=>finish(false,immediate)};
     input.oninput=()=>input.setCustomValidity('');
     form.onsubmit=e=>{
       e.preventDefault();
       const name=input.value.trim();
       if(!name||name==='默认方案'||state.schemes.some(s=>s.name===name)){
         input.setCustomValidity(name?'方案名已存在':'请输入方案名称');input.reportValidity();return;
       }
       finish(name);
     };
   });
 }
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&pendingCard&&!e.isComposing){e.preventDefault();pendingCard.cancel(false)}});
 document.addEventListener('pointerdown',e=>{
   if(pendingCard&&!pendingCard.el.contains(e.target)&&!e.target.closest('#add,#delete'))pendingCard.cancel(false);
 });
 function focusSelected(){const el=$('.scheme[aria-pressed=true]');if(el){enterCard(el);el.focus()}}
 function renderSchemes(){
   pendingCard?.cancel(true);
   const items=[{id:'default',name:'默认方案'},...state.schemes];
   $('#schemes').replaceChildren(...items.map(p=>{
     const b=button('',async()=>{if(p.id===state.active||!await discard())return;
       const next=structuredClone(state);next.active=p.id;if(!save(next))return;draft={};refreshSelection();render()});
     b.dataset.schemeId=p.id;b.className='scheme';b.setAttribute('aria-pressed',String(state.active===p.id));const title=document.createElement('strong');title.textContent=p.name;
     const dots=document.createElement('span');dots.className='dots';
     const colors=store.colors({...state,active:p.id});for(const c of [...Object.values(colors.models).slice(0,3),colors.methods.B1,colors.methods.KL]){const dot=document.createElement('i');dot.style.background=c;dots.append(dot)}
     b.append(title,dots);return b;
   }));const add=button('',create);add.innerHTML='<svg aria-hidden="true" viewBox="0 0 20 20" width="20" height="20"><path d="M4 10h12M10 4v12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';add.id='add';add.title='复制为新方案';add.setAttribute('aria-label',add.title);$('#schemes').append(add);
   $('#rename').disabled=$('#delete').disabled=!scheme();
 }
 function uniqueName(){let n=1;while(state.schemes.some(s=>s.name==='自定义 '+n))n++;return '自定义 '+n}
 async function create(){
   const name=await nameCard();if(!name)return;
   const next=structuredClone(state),colors=current(),overrides={models:{},methods:{}};
   for(const g of ['models','methods'])for(const [k,v] of Object.entries(colors[g]))if(v.toLowerCase()!==store.defaults[g][k].toLowerCase())overrides[g][k]=v;
   next.active=crypto.randomUUID();next.schemes.push({id:next.active,name,colors:overrides});
   if(save(next)){draft={};invalid=false;render();focusSelected()}
 }
 $('#rename').onclick=async()=>{const name=await ask('重命名方案',scheme().name);if(!name)return;const next=structuredClone(state);next.schemes.find(s=>s.id===next.active).name=name;if(save(next))render()};
 $('#delete').onclick=()=>{
   const card=$('.scheme[aria-pressed=true]'),id=state.active;
   if(!scheme()||pendingCard)return;
   const title=card.querySelector('strong'),original=card.onclick;
   card.classList.add('confirm-delete');
   card.setAttribute('aria-label','确认删除 '+scheme().name);
   title.textContent='确认删除？';enterLabel();
   function enterLabel(){animateCard(title,[{opacity:.25},{opacity:1}])}
   let removing=false;
   function cancel(immediate){
     if(removing&&!immediate)return;
     pendingCard=null;card.classList.remove('confirm-delete');card.removeAttribute('aria-label');
     title.textContent=scheme()?.name||'';card.onclick=original;if(!immediate)enterLabel();
   }
   pendingCard={el:card,cancel};card.focus();
   card.onclick=async()=>{
     if(removing)return;removing=true;
     await animateCard(card,[{opacity:1},{opacity:0,transform:'scale(.94)'}]);
     if(pendingCard?.el!==card||state.active!==id)return;
     const before=positions(),next=structuredClone(state);
     next.schemes=next.schemes.filter(x=>x.id!==id);next.active='default';
     cancel(true);if(save(next)){draft={};refreshSelection();render();slideCards(before);$('.scheme[aria-pressed=true]').focus()}
   };
 };
 function renderTargets(){
   const cs=current()[group];$('#targets').replaceChildren(...Object.keys(cs).map(name=>{
     const b=button(name,()=>{if(selected.has(name))selected.delete(name);else selected.add(name);refreshSelection();render()});
     const text=document.createElement('span');text.textContent=name;b.replaceChildren(text);b.className='target';b.dataset.name=name;b.setAttribute('aria-pressed',String(selected.has(name)));const dot=document.createElement('i');dot.style.background=cs[name];b.prepend(dot);return b;
   }));
   $('#all').textContent=selected.size===Object.keys(cs).length?'取消全选':'全选';
 }
 $('#all').onclick=()=>{const names=Object.keys(current()[group]);selected=new Set(selected.size===names.length?[]:names);refreshSelection();render()};
 for(const b of document.querySelectorAll('[data-group]'))b.onclick=()=>{if(group===b.dataset.group)return;group=b.dataset.group;selected.clear();refreshSelection();render()};
 function change(next){
   if(!selected.size)return;value=next;invalid=false;notice='';const c=chosen(),saved=base()[group];draft[group]??={};
   for(const k of selected){if(c===saved[k].toUpperCase())delete draft[group][k];else draft[group][k]=c}
   renderTargets();renderColor();previewSeries();queuePreview();
 }
 function fromRGB(rgb){change(picker.hsv(rgb,value[0]))}
 function renderColor(skip){
   const c=chosen(),rgb=picker.rgb(value),hsb=[Math.round(value[0])%360,Math.round(value[1]*100),Math.round(value[2]*100)];
   const targets=[...new Set([...selected].map(k=>current()[group][k]))];$('#mixed').textContent=targets.length>1?'多种颜色':'';
   $('#selection').textContent='已选 '+selected.size+' 项';$('#color-chip').style.background=targets.length>1?'linear-gradient(90deg,'+targets.map((v,i)=>v+' '+(100*i/targets.length)+'% '+(100*(i+1)/targets.length)+'%').join(',')+')':c;
   if(!invalid&&skip!=='hex')$('#hex').value=c;
   $('#hex').disabled=!selected.size;$('#error').textContent=invalid?'请输入有效的颜色值':'';
   $('#apply').disabled=!dirty()||invalid;$('#undo').disabled=!undo&&!dirty();$('#draft-status').textContent=invalid?'输入未完成':dirty()?(notice.startsWith('其他标签页')?notice:'未应用'):notice;
   picker.render(value);$('#wheel').style.opacity=selected.size?'1':'.45';
   const vals=mode==='RGB'?rgb:hsb;
   for(let i=0;i<3;i++){
     const range=byId('slide'+i),num=byId('num'+i);range.value=vals[i];if(skip!==num)num.value=vals[i];
     range.disabled=num.disabled=!selected.size;
     function stop(n){if(mode==='RGB'){const a=[...rgb];a[i]=n;return picker.hex(a)}
       const a=[...value];a[i]=i===0?n:n/100;return picker.hex(picker.rgb(a))}
     range.style.background=i===0&&mode==='HSB'?'linear-gradient(90deg,red,yellow,lime,cyan,blue,magenta,red)':'linear-gradient(90deg,'+stop(0)+','+stop(+range.max)+')';
   }
 }
 function channels(){
   $('#sliders').replaceChildren(...[...(mode==='RGB'?'RGB':'HSB')].map((label,i)=>{
     const row=document.createElement('label');row.className='channels-row';const span=document.createElement('span');span.textContent=label;
     const max=mode==='RGB'?255:i===0?360:100;
     for(const type of ['range','number']){const el=document.createElement('input');el.type=type;el.min=0;el.max=max;el.step=1;el.id=(type==='range'?'slide':'num')+i;el.setAttribute('aria-label',mode+' '+label+(type==='range'?' 滑杆':' 数值'));
       el.oninput=()=>{if(!el.value||!el.validity.valid){invalid=true;$('#error').textContent='范围 0–'+max+'，请输入整数';$('#apply').disabled=true;return}
         const n=Number(el.value);if(mode==='RGB'){const a=picker.rgb(value);a[i]=n;fromRGB(a)}else{const a=[...value];a[i]=i===0?n%360:n/100;change(a)}};row.append(el)}
     row.prepend(span);return row;
   }));
 }
 for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{mode=b.dataset.mode;invalid=false;channels();render()};
 $('#hex').oninput=e=>{const typed=e.target.value;if(!/^#?[0-9a-f]{6}$/i.test(typed)){invalid=true;$('#error').textContent='请输入 6 位十六进制色值';$('#apply').disabled=true;return}fromRGB(picker.parse('#'+typed.replace('#','')))};
 $('#copy').onclick=async()=>{try{await navigator.clipboard.writeText(chosen());$('#copy').textContent='已复制';setTimeout(()=>$('#copy').textContent='复制',1000)}catch{$('#hex').select()}};
 function history(){const h=$('#history');h.replaceChildren(...state.history.map(c=>{const b=button('',()=>fromRGB(picker.parse(c)));b.title=c;b.setAttribute('aria-label',c);b.style.background=c;b.disabled=!selected.size;return b}));$('#clear').disabled=!state.history.length}
 $('#clear').onclick=()=>{const next=structuredClone(state);next.history=[];if(save(next))render()};
 $('#apply').onclick=async()=>{if(!dirty()||invalid)return;
   const next=structuredClone(state);let entry=next.schemes.find(s=>s.id===next.active);
   if(!entry){const name=await nameCard();if(!name)return;entry={id:crypto.randomUUID(),name,colors:{}};next.active=entry.id;next.schemes.push(entry)}
   const edited=[];
   for(const g of ['methods','models']){entry.colors[g]??={};for(const [k,c] of Object.entries(draft[g]||{})){edited.push(c);if(c===store.defaults[g][k].toUpperCase())delete entry.colors[g][k];else entry.colors[g][k]=c}}
   next.history=[...new Set([...edited.reverse(),...next.history])].slice(0,12);
   if(save(next)){draft={};notice='已应用';render();if(!undo?.schemes.some(s=>s.id===entry.id))focusSelected()}
 };
 $('#undo').onclick=()=>{if(dirty()){draft={};refreshSelection();render();return}if(undo&&save(undo,false)){undo=null;notice='已撤销';refreshSelection();render()}};
 const measureContext=document.createElement('canvas').getContext('2d');
 const muted={models:new Set(),methods:new Set()};
 function previewSeries(){
   const colors=current()[group];
   const names=group==='models'?['Astra 6.2','Sol 6.2','DeepSeek']:chart==='results'?['B1','B2','B3','V1','V1-no-arch']:['B1','B2','B3','V1','V1-no-arch','KL','CAKE'];
   const host=$('#preview-series'), curves=chart==='results';
   host.className=curves?'chips':'comparison-pills';
   const signature=JSON.stringify([group,chart,names]);
   if(host.dataset.signature!==signature){
     host.dataset.signature=signature;
     host.replaceChildren(...names.map(name=>{
       const el=document.createElement(curves?'label':'button');
       el.className=curves?'chip beta-pill':'comparison-toggle';
       el.dataset.name=name;
       if(curves){
         const input=document.createElement('input');input.type='checkbox';input.setAttribute('aria-label',name+' 曲线');
         el.append(input,document.createTextNode(name));
         if(group==='models'){
           const effort=document.createElement('small');effort.textContent={'Astra 6.2':'high','Sol 6.2':'medium',DeepSeek:'max'}[name];el.append(effort);
         }
         input.onchange=()=>toggle(input.checked);
       }else{el.type='button';el.textContent=name;el.onclick=()=>toggle(muted[group].has(name));}
       const suppressed=curves?'beta-hover-suppressed':'hover-muted';
       function toggle(on){
         if(on)muted[group].delete(name);else muted[group].add(name);
         el.classList.toggle(suppressed,!on&&el.matches(':hover'));
         previewSeries();queuePreview();
       }
       el.onpointerleave=()=>el.classList.remove(suppressed);
       return el;
     }));
   }
   for(const el of host.children){
     const name=el.dataset.name,on=!muted[group].has(name);
     el.style.setProperty('--color',colors[name]);el.style.setProperty('--series-fill',colors[name]);
     if(curves){el.firstElementChild.checked=on;el.classList.toggle('active',on)}
     else el.setAttribute('aria-pressed',String(on));
   }
   if(curves){
     const ctx=measureContext;
     const widths=[...host.children].map(el=>{const css=getComputedStyle(el);ctx.font=css.font;let textWidth=ctx.measureText(el.dataset.name).width;
       const effort=el.querySelector('small');if(effort){ctx.font=getComputedStyle(effort).font;textWidth+=ctx.measureText(effort.textContent).width+(parseFloat(css.columnGap)||0)}
       return textWidth+parseFloat(css.paddingLeft)+parseFloat(css.paddingRight)+parseFloat(css.borderLeftWidth)+parseFloat(css.borderRightWidth)+2});
     host.style.setProperty('--curve-pill-width',Math.ceil(Math.max(56,...widths)/4)*4+'px');
   }
 }
 function queuePreview(){palettePreview.paint({chart,group,colors:current(),hidden:muted[group]})}
 for(const b of document.querySelectorAll('[data-chart]'))b.onclick=()=>{if(chart===b.dataset.chart)return;chart=b.dataset.chart;render()};
 window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
 window.addEventListener('storage',e=>{if(e.key!==store.key)return;if(dirty()){
   notice='其他标签页已更新；当前草稿可复制为新方案';
   const incoming=store.read(), snapshot=current();
   state=incoming;undo=null;draft={models:{},methods:{}};
   const incomingColors=base();
   for(const g of ['models','methods'])for(const [k,v] of Object.entries(snapshot[g]))if(v!==incomingColors[g][k])draft[g][k]=v;
 }else{state=store.read();undo=null;notice='已同步其他标签页的方案'}
 syncPaletteMenu();refreshSelection();render()});
 const switches=document.querySelectorAll('.studio .switch.segments');
 const segmentResize=new ResizeObserver(entries=>entries.forEach(entry=>syncSegmentControl(entry.target)));
 switches.forEach(el=>segmentResize.observe(el));
 function render(){
   for(const [key,val] of [['group',group],['mode',mode],['chart',chart]])for(const b of document.querySelectorAll('[data-'+key+']'))b.setAttribute('aria-pressed',String(b.dataset[key]===val));
   switches.forEach(syncSegmentControl);
   renderSchemes();renderTargets();history();renderColor();previewSeries();queuePreview();
 }
 channels();refreshSelection();picker.bind(()=>value,change);render();
})();
(() => {
 const header=document.querySelector('.beta-header'),trigger=header.querySelector('[data-beta-nav=colors]');
 const menu=document.querySelector('#beta-menu-colors'),surface=menu.parentElement,backdrop=document.querySelector('#beta-backdrop');
 let timer,wasOpen=false;
 function show(on){
   clearTimeout(timer);trigger.setAttribute('aria-expanded',String(on));menu.inert=!on;menu.setAttribute('aria-hidden',String(!on));
   surface.style.setProperty('--beta-menu-height',menu.firstElementChild.offsetHeight+'px');
   menu.classList.toggle('open',on);surface.classList.toggle('open',on);backdrop.hidden=!on;
 }
 for(const el of header.querySelectorAll('[data-page]')){
   el.onclick=()=>location.assign('./?view='+el.dataset.page);el.onpointerenter=el.onfocus=()=>show(false);
 }
 trigger.onpointerenter=e=>{if(e.pointerType!=='touch')show(true)};
 trigger.onpointerdown=()=>{wasOpen=!menu.inert};trigger.onfocus=()=>show(true);
 trigger.onclick=e=>show(e.detail===0||!wasOpen);
 trigger.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();show(true);menu.querySelector('a').focus()}};
 header.onpointerleave=e=>{if(e.pointerType!=='touch')timer=setTimeout(()=>show(false),160)};
 header.onpointerenter=()=>clearTimeout(timer);header.onfocusout=()=>setTimeout(()=>{if(!header.contains(document.activeElement))show(false)},0);
 backdrop.onclick=()=>show(false);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.inert){trigger.focus();show(false)}});
 function jump(hash){
   const id=hash.slice(1);let dest;
   if(id==='new'||id.startsWith('scheme=')){
     history.replaceState(null,'',location.pathname+location.search);
     if(id==='new')document.querySelector('#add').click();
     else [...document.querySelectorAll('#schemes [data-scheme-id]')].find(b=>encodeURIComponent(b.dataset.schemeId)===id.slice(7))?.click();
     return;
   }
   if(['models','methods'].includes(id)){document.querySelector('[data-group="'+id+'"]').click();dest='.objects'}
   else if(['results','comparison'].includes(id)){document.querySelector('[data-chart="'+id+'"]').click();dest='.preview'}
   else if(id==='schemes')dest='.scheme-zone';
   if(dest)document.querySelector(dest).scrollIntoView({block:'nearest'});
 }
 document.addEventListener('palette-menu-create',()=>{show(false);jump('#new')});
 menu.onclick=e=>{const link=e.target.closest('a');if(!link)return;e.preventDefault();show(false);history.replaceState(null,'',link.hash);jump(link.hash)};
 jump(location.hash);
})();

(() => {
 const banner=document.querySelector('#beta-live-banner');
 let loading=false,lastHTML=null;
 async function refreshBanner(){
   if(document.hidden||loading)return;
   loading=true;
   try{
     const response=await fetch('./api/v1/index.json?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(20000)});
     if(!response.ok)throw Error(response.status);
     const runs=manifestRunningRuns(await response.json());
     const html=runningBannerHTML(runs);
     if(lastHTML!==html){
       banner.innerHTML=html;
       for(const link of banner.querySelectorAll('a'))link.href='./'+link.getAttribute('href');
       lastHTML=html;
     }
     if(banner.hidden&&runs.length)banner.classList.add('beta-banner-intro');
     banner.hidden=false;
   }catch{
     if(!lastHTML){
       banner.innerHTML='运行状态暂不可用 <a href="./?view=queue">查看队列 ↗</a>';
       banner.hidden=false;
     }
   }finally{loading=false}
 }
 refreshBanner();
 setInterval(refreshBanner,60000);
 document.addEventListener('visibilitychange',refreshBanner);
})();
