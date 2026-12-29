// This is a spectator camera. Browsing a site must never relocate the fly,
// consume simulation time or silently replace a route in progress.
const tour=(()=>{
  const panel=ui("tour"),list=ui("tourList");
  let active=false,index=0,azimuth=0,elevation=0,zoomFactor=1;
  function shadows(extent){
    Object.assign(sun.shadow.camera,{left:-extent,right:extent,bottom:-extent,top:extent,far:extent===10?110:205});
    sun.shadow.camera.updateProjectionMatrix();
  }
  const number=i=>String(i+1).padStart(2,"0");
  for(const [i,site] of landmarks.entries())list.add(new Option(site.name,i));
  function center(){azimuth=0;elevation=0;zoomFactor=1}
  function select(i){
    index=(i+landmarks.length)%landmarks.length;
    const site=landmarks[index];
    list.value=String(index);
    ui("tourIndex").textContent=number(index)+" / "+landmarks.length;
    ui("tourTitle").textContent=site.name;
    ui("tourNote").textContent=site.note;
    center();
  }
  function enter(i=index){
    if(rescue.enabled)return;
    if(ui("drawer").open)ui("drawer").close();
    active=true;panel.hidden=false;drag=null;keys.clear();
    document.body.classList.add("exploring");
    shadows(53);
    select(i);
    weather();
    ui("tourNext").focus();
  }
  function exit(){
    if(!active)return;
    active=false;panel.hidden=true;drag=null;keys.clear();
    document.body.classList.remove("exploring");
    shadows(10);
    cameraReady=false;last=performance.now();weather();
  }
  function step(d){select(index+d)}
  function view(){
    const {x,y,eye:[ex,ey,ez],aim}=landmarks[index];
    const a=Math.atan2(ey,ex)+azimuth;
    const horizontal=Math.hypot(ex,ey);
    const el=clamp(Math.atan2(ez-aim,horizontal)+elevation,-.045,1.5);
    const ratio=innerWidth/innerHeight;
    const fitted=[1.31,1.01,1.06,1.06,1.19,1.12,1.02,1.23,1.14,1.12][index];
    const clean=document.body.classList.contains("clean");
    const scale=fitted*Math.max(1,1.5/ratio)*(clean?1:1.14);
    const distance=Math.hypot(horizontal,ez-aim)*zoomFactor*scale;
    const r=distance*Math.cos(el);
    focus.set(x,y,aim);
    camera.position.set(x+r*Math.cos(a),y+r*Math.sin(a),Math.max(.65,aim+distance*Math.sin(el)));
    camera.lookAt(focus);
    camera.setViewOffset(innerWidth,innerHeight,0,document.body.classList.contains("clean")?0:innerHeight*.018,innerWidth,innerHeight);
    sun.position.copy(focus).add(nextPosition.set(52,-43,62));sun.target.position.copy(focus);
  }
  ui("tourOpen").onclick=()=>enter();
  ui("mapTour").onclick=()=>enter();
  ui("tourNext").onclick=()=>step(1);
  ui("tourPrevious").onclick=()=>step(-1);
  ui("tourCenter").onclick=center;
  ui("tourClose").onclick=exit;
  list.onchange=()=>{select(+list.value);list.blur()};
  ui("tourRoute").onclick=()=>{
    exit();
    if(piloting)stopPilot("cancelled");
    waypoint=landmarkArrival(landmarks[index]);
    ui("food").value="";
    setPilot(false);
    document.querySelector(".locationName").click();
  };
  addEventListener("hashchange",exit);
  return {enter,exit,step,view,get active(){return active},
    drag(dx,dy){azimuth-=dx*.007;elevation=clamp(elevation+dy*.006,-1,1.45)},
    scale(delta){zoomFactor=clamp(zoomFactor*Math.exp(delta*.001),.54,1.55)}};
})();
