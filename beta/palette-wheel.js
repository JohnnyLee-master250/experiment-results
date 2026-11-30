const picker = (() => {
  function rgb([h,s,v]) {
    const k=n=>(n+h/60)%6;
    return [5,3,1].map(n=>Math.round(255*v*(1-s*Math.max(0,Math.min(k(n),4-k(n),1)))));
  }
  function hsv([r,g,b],oldHue=0){
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
    const h=!d?oldHue:((max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360;
    return [h,max?d/max:0,max/255];
  }
  const hex=c=>'#'+c.map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();
  const parse=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
  const disc=document.querySelector('#disc'),ctx=disc.getContext('2d');
  let lastHue=null,lastSize=0;
  // Smooth square-to-disc mapping, with its inverse for picking and painting.
  function coordinate(x,y){
    const t=2+x*x-y*y, d=2*Math.SQRT2*x;
    return (Math.sqrt(Math.max(0,t+d))-Math.sqrt(Math.max(0,t-d)))/2;
  }
  function render(value){
    const [h,s,v]=value, size=Math.max(1,Math.round(disc.clientWidth*Math.min(devicePixelRatio,2)));
    if(h!==lastHue||size!==lastSize){
      disc.width=disc.height=size;
      const r=size/2;
      const wheel=ctx.createConicGradient(0,r,r);
      for(let i=0;i<=6;i++)wheel.addColorStop(i/6,'hsl('+((360-i*60)%360)+' 90% 57%)');
      ctx.beginPath();ctx.arc(r,r,r*.88,0,Math.PI*2);ctx.lineWidth=r*.22;ctx.strokeStyle=wheel;ctx.stroke();
      const pixels=ctx.getImageData(0,0,size,size),hue=rgb([h,1,1]);
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const dx=(x+.5-r)/(r*.70),dy=(y+.5-r)/(r*.70),len=Math.hypot(dx,dy);
        if(len>1)continue;
        const sat=(1+coordinate(dx,dy))/2, val=(1-coordinate(dy,dx))/2;
        const i=(y*size+x)*4;for(let j=0;j<3;j++)pixels.data[i+j]=val*(255+(hue[j]-255)*sat);pixels.data[i+3]=Math.min(255,Math.round((1-len)*r*.7*255));
      }
      ctx.putImageData(pixels,0,0);lastHue=h;lastSize=size;
    }
    function position(id,x,y,color){
      const el=document.querySelector(id);el.style.left=(50+50*x)+'%';el.style.top=(50+50*y)+'%';el.style.background=color;
    }
    const a=h*Math.PI/180,x=2*s-1,y=1-2*v;
    position('#h-handle',.88*Math.cos(a),-.88*Math.sin(a),hex(rgb([h,1,1])));
    position('#sv-handle',.70*x*Math.sqrt(1-y*y/2),.70*y*Math.sqrt(1-x*x/2),hex(rgb(value)));
  }
  function bind(get,change){
    let region=null;
    function move(e){
      const rect=disc.getBoundingClientRect(),x=(e.clientX-rect.left)*2/rect.width-1,y=(e.clientY-rect.top)*2/rect.height-1,r=Math.hypot(x,y);
      if(e.type==='pointerdown'){
        if(r>.995||(r>.7&&r<.77))return;
        region=r>=.77?'h':'sv';disc.setPointerCapture(e.pointerId);
      }
      if(!region||!disc.hasPointerCapture(e.pointerId))return;
      const [h,s,v]=get();
      if(region==='h')change([(Math.atan2(-y,x)*180/Math.PI+360)%360,s,v]);
      else {const k=Math.max(.70,r),dx=x/k,dy=y/k;change([h,Math.min(1,Math.max(0,(1+coordinate(dx,dy))/2)),Math.min(1,Math.max(0,(1-coordinate(dy,dx))/2))]);}
    }
    disc.onpointerdown=disc.onpointermove=move;disc.onlostpointercapture=()=>{region=null};
    new ResizeObserver(()=>render(get())).observe(disc);
  }
  return {rgb,hsv,hex,parse,render,bind};
})();
