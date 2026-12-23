// Spherical scale and rotation for a fictional valley, entirely in memory.
// Keep the coordinates inside this closure. Reports receive only summary().
function gpsReference(base,target){
  const rad=Math.PI/180,radius=6371008.8;
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  function direction({lat,lon}){
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)
      throw Error("Check the latitude and longitude ranges.");
    const p=lat*rad,q=lon*rad;
    return [Math.cos(p)*Math.cos(q),Math.cos(p)*Math.sin(q),Math.sin(p)];
  }
  const a=direction(base),b=direction(target),axis=cross(a,b);
  const sine=Math.hypot(...axis),cosine=dot(a,b);
  if(sine<1e-12)throw Error(cosine>0?"The delivery point must differ from base.":
    "Opposite points have no unique bearing. Choose a closer point.");
  const arc=Math.atan2(sine,cosine);
  const left=axis.map(v=>v/sine),forward=cross(left,a);
  const east=[-Math.sin(base.lon*rad),Math.cos(base.lon*rad),0],north=cross(a,east);
  const bearing=(360+Math.atan2(dot(forward,east),dot(forward,north))/rad)%360;

  function project(course,s){
    const x=course.target.x-course.start.x,y=course.target.y-course.start.y;
    const u=s.x-course.start.x,v=s.y-course.start.y,length2=x*x+y*y;
    if(!length2||![x,y,u,v].every(Number.isFinite))return null;
    // Rotate along the great circle first, then by signed cross-track angle.
    // Unit vectors avoid interpolating the long way across the date line.
    const along=arc*(x*u+y*v)/length2,offset=arc*(x*v-y*u)/length2;
    const point=a.map((value,i)=>Math.cos(offset)*(value*Math.cos(along)+forward[i]*Math.sin(along))+
      Math.sin(offset)*left[i]);
    return {lat:Math.atan2(point[2],Math.hypot(point[0],point[1]))/rad,
      lon:Math.atan2(point[1],point[0])/rad};
  }
  return {distance_m:arc*radius,bearing_deg:bearing,project};
}

// Accept one receiver-provided position only. Estimated and simulator-only
// records are unsuitable for setting a measured base position.
function parseGPSFix(line){
  const match=/^\$(G[PN]GGA,[ -~]+)\*([\da-fA-F]{2})$/.exec(line.trim());
  if(!match)throw Error("Paste a GPGGA or GNGGA sentence ending in * and two checksum digits.");
  let checksum=0;
  for(const char of match[1])checksum^=char.charCodeAt(0);
  if(checksum!==parseInt(match[2],16))throw Error("The receiver checksum failed.");
  const fields=match[1].split(",");
  if(fields.length!==15||!(/^[1245]$/).test(fields[6]))throw Error("Use a complete GGA sentence with a valid satellite fix.");
  function angle(text,direction,latitude){
    const digits=latitude?/^\d{4}(?:\.\d+)?$/:/^\d{5}(?:\.\d+)?$/;
    const hemispheres=latitude?["N","S"]:["E","W"];
    const split=latitude?2:3;
    const minutes=Number(text.slice(split)),value=Number(text.slice(0,split))+minutes/60;
    if(!digits.test(text)||!hemispheres.includes(direction)||minutes>=60||value>(latitude?90:180))
      throw Error("The receiver coordinates are invalid.");
    return direction===hemispheres[0]?value:-value;
  }
  return {lat:angle(fields[2],fields[3],true),lon:angle(fields[4],fields[5],false)};
}

function createGPSPlan(onChange){
  const fields=["gpsBaseLat","gpsBaseLon","gpsTargetLat","gpsTargetLon"].map(id=>ui(id));
  const message=ui("gpsMessage"),source=ui("gpsSource"),locate=ui("gpsLocate");
  let active=null,baseSource="manual",accuracy=null,request=0;
  const summary=()=>active?{...active.meta}:null;
  function cancelFix(){
    request++;locate.disabled=false;
  }
  function edited(){
    message.textContent=active?"Changes pending. The previous route remains active until you apply.":"";
  }
  fields.forEach((field,index)=>{
    field.oninput=()=>{
      if(index<2){
        cancelFix();baseSource="manual";accuracy=null;source.textContent="";
      }
      edited();
    };
  });
  function fillBase(lat,lon,kind,precision=null){
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)
      throw Error("Invalid position. Enter the base manually.");
    fields[0].value=lat.toFixed(7);fields[1].value=lon.toFixed(7);
    baseSource=kind;accuracy=precision;
    source.textContent=kind==="nmea"?"Receiver fix loaded. Check its age before applying.":
      "Device location loaded"+(precision===null?".":" · Accuracy ±"+Math.ceil(precision)+" m");
    edited();
  }
  ui("gpsParse").onclick=()=>{
    try{
      const pos=parseGPSFix(ui("gpsNmea").value);
      cancelFix();fillBase(pos.lat,pos.lon,"nmea");ui("gpsNmea").value="";
    }catch(error){message.textContent=error.message}
  };
  locate.onclick=()=>{
    const current=++request;
    locate.disabled=true;
    message.textContent="Waiting for device location…";
    function unavailable(){
      if(current!==request)return;
      cancelFix();
      message.textContent="Location unavailable. Enter a base manually or paste a receiver fix.";
    }
    try{
      navigator.geolocation.getCurrentPosition(({coords})=>{
        if(current!==request)return;
        cancelFix();
        try{
          fillBase(coords.latitude,coords.longitude,"device",
            Number.isFinite(coords.accuracy)&&coords.accuracy>=0?coords.accuracy:null);
        }catch(error){message.textContent=error.message}
      },unavailable,{enableHighAccuracy:true,maximumAge:0,timeout:12000});
    }catch{unavailable()}
  };
  ui("drawer").addEventListener("close",()=>{
    if(locate.disabled){cancelFix();edited()}
  });
  ui("gpsApply").onclick=()=>{
    let route;
    try{
      const [lat,lon,lat2,lon2]=fields.map(field=>{
        const text=field.value.trim().replace(/^−/,"-");
        if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))
          throw Error("Enter all four coordinates in decimal degrees.");
        return Number(text);
      });
      route=gpsReference({lat,lon},{lat:lat2,lon:lon2});
    }catch(error){
      message.textContent=error.message+(active?" Previous route retained.":"");
      return;
    }
    cancelFix();
    const {distance_m,bearing_deg}=route;
    active={project:route.project,meta:{distance_m,bearing_deg,base_source:baseSource,accuracy_m:accuracy}};
    ui("gpsDistance").textContent=distance_m>=1000?(distance_m/1000).toFixed(2)+" km":distance_m.toFixed(1)+" m";
    ui("gpsHeading").textContent=(Math.round(bearing_deg*10)%3600/10).toFixed(1)+"°";
    ui("gpsNeedle").style.setProperty("--azimuth",bearing_deg+"deg");
    ui("gpsMetrics").hidden=false;
    message.textContent=accuracy!==null&&accuracy>=distance_m?
      "Applied. The location uncertainty covers the delivery point.":"Route applied to this simulation.";
    onChange(summary());
  };
  ui("gpsClear").onclick=()=>{
    cancelFix();
    for(const field of fields)field.value="";
    ui("gpsNmea").value="";ui("gpsPosition").textContent="";
    source.textContent="";message.textContent="Route cleared.";
    active=null;accuracy=null;baseSource="manual";ui("gpsMetrics").hidden=true;
    onChange(null);
  };
  return {summary,project:(course,s)=>active?active.project(course,s):null};
}
