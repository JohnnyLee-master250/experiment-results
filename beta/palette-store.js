const paletteStore = (() => {
  const key = 'experiment-results.palettes.v1';
  const defaults = structuredClone(seriesPalette);
  const valid = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const empty = () => ({version:1, active:'default', schemes:[], history:[]});
  function read() {
    try {
      const s=JSON.parse(localStorage.getItem(key));
      if (!s || s.version!==1 || !Array.isArray(s.schemes)) return empty();
      s.schemes=s.schemes.filter(p=>p && typeof p.id==='string' && p.id!=='default' && typeof p.name==='string' && p.colors);
      if(!s.schemes.some(p=>p.id===s.active))s.active='default';
      s.history=Array.isArray(s.history)?s.history.filter(valid).slice(0,12):[];
      return s;
    } catch {return empty();}
  }
  function colors(state) {
    const out=structuredClone(defaults), entry=state.schemes.find(p=>p.id===state.active);
    for(const group of ['methods','models'])for(const name of Object.keys(out[group])){
      const value=entry?.colors?.[group]?.[name]; if(valid(value))out[group][name]=value;
    }
    return out;
  }
  function apply(palette) {
    for(const group of ['methods','models']) Object.assign(seriesPalette[group],palette[group]);
  }
  apply(colors(read()));
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  window.addEventListener('storage',event=>{if(event.key===key && !document.body.classList.contains('palette-editor'))location.reload()});
  return {key, defaults, read, colors, apply, write:s=>localStorage.setItem(key,JSON.stringify(s))};
})();

function syncPaletteMenu(){
  const menu=document.querySelector('#beta-menu-colors');if(!menu)return;
  const state=paletteStore.read(),list=menu.querySelector('[data-scheme-list]');
  list.replaceChildren(...[{id:'default',name:'默认方案'},...state.schemes].map(s=>{
    const link=document.createElement('a');link.href=menu.dataset.editor+'#scheme='+encodeURIComponent(s.id);
    link.textContent=(s.id===state.active?'✓ ':'')+s.name;
    link.setAttribute('aria-current',String(s.id===state.active));return link;
  }));
}
syncPaletteMenu();
document.querySelector('[data-new-scheme]')?.addEventListener('click',()=>{
  const menu=document.querySelector('#beta-menu-colors');
  if(document.body.classList.contains('palette-editor'))document.dispatchEvent(new Event('palette-menu-create'));
  else location.assign(menu.dataset.editor+'#new');
});
