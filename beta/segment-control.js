// Position the shared selection capsule using the active button's actual bounds.
const syncSegmentControl=(()=>{
 const betaSliderPositions=new WeakMap();
 return function(group){
  const active=[...group.children].find(el=>el.tagName==='BUTTON'&&(el.classList.contains('selected')||el.getAttribute('aria-pressed')==='true'||el.getAttribute('aria-current')==='true'));
  if(!active||!group.clientWidth||!active.offsetWidth)return;
  group.classList.add('beta-sliding-selection');
  const position=[active.offsetLeft,active.offsetTop,active.offsetWidth,active.offsetHeight];
  if(position.every((v,i)=>v===betaSliderPositions.get(group)?.[i]))return;
  // Restored chart controls may have just re-entered the DOM; commit their old capsule position first.
  if(betaSliderPositions.has(group))getComputedStyle(group,'::before').transform;
  for(const [i,key] of ['x','y','width','height'].entries())group.style.setProperty('--selection-'+key,position[i]+'px');
  if(!betaSliderPositions.has(group)){
   // Establish the initial position without a fly-in from the corner.
   getComputedStyle(group,'::before').transform;
   group.classList.add('beta-slider-ready');
  }
  betaSliderPositions.set(group,position);
 };
})();
