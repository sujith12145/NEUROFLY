const iconPaths = {
  radio:"M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M7.5 7.5a6.36 6.36 0 0 0 0 9m9-9a6.36 6.36 0 0 1 0 9M4.6 4.6a10.5 10.5 0 0 0 0 14.8M19.4 4.6a10.5 10.5 0 0 1 0 14.8",
  kit:"M4 7h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V9q0-2 2-2zm4 0V5q0-2 2-2h4q2 0 2 2v2m-4 4v6m-3-3h6",
  split:"M4 4h16q1 0 1 1v12q0 1-1 1H4q-1 0-1-1V5q0-1 1-1zm8 0v14M8 21h8",
  compass:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 7l-3 7-7 3 3-7z",
  chart:"M3 3v18h18M7 16v-4m5 4V5m5 11V8",
  sliders:"M3 6h4m4 0h10M3 12h11m4 0h3M3 18h4m4 0h10M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0m7 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0m-7 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  present:"M3 4h18v13H3zM12 17v4m-4 0h8M10 7.5v6l5-3z",
  check:"M4 12l5 5L20 6",
  gauge:"M3 18a10 10 0 1 1 18 0H3M12 14l5-5M5 11h1m6-6v1m6 5h1",
  breeze:"M3 8h9a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M4 16h10a3 3 0 1 1-3 3",
  height:"M3 20h18M12 16V3m-5 5 5-5 5 5",
  timer:"M21 13a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 1h4m-2 8v4l3 2",
  buildings:"M2 21h20M4 21V7l6-3v17m0-11 5-2V3h4v18M7 9v1m0 3v1m6-1v1m3-3h2m-2 5h2",
  camera:"M8 5l2-2h4l2 2h4a2 2 0 0 1 2 2v12H2V7a2 2 0 0 1 2-2z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  sun:"M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5L20 20M4 20l1.5-1.5M18.5 5.5L20 4",
  pulse:"M2 12h5l3-9 4 18 3-9h5",
  expand:"M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5",
  help:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2M12 17h.01",
  pin:"M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  up:"M5 15l7-7 7 7",down:"M5 9l7 7 7-7",right:"M9 5l7 7-7 7",left:"M15 5l-7 7 7 7",
  walk:"M14 4a1.7 1.7 0 1 1-3.4 0A1.7 1.7 0 1 1 14 4M5 13V9l6-2 4 5h4m-8-5-1 7 5 3v5m-5-8-1 4-4 4",
  run:"M18 4a1.7 1.7 0 1 1-3.4 0A1.7 1.7 0 1 1 18 4M6 9l3-3 5 2 3 4 4-3M14 8l-4 6 6 2-2 6M10 14l-4 4-4-2",
  wing:"M3 20l3-8C8 6 15 4 22 3c-1 5-4 7-8 8l5 .3c-2 4-6 5-10 5L3 20Zm3-4 6-5",
  pause:"M8 5v14M16 5v14",play:"M6 4v16l13-8Z",reset:"M3 10a9 9 0 1 1 2.5 8M3 4v6h6",
  mouse:"M5 9a7 7 0 1 1 14 0v6a7 7 0 1 1-14 0zM12 6v4",
  download:"M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",close:"M5 5l14 14M5 19 19 5"
};
function icon(name){
  const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  svg.innerHTML = '<path d="'+iconPaths[name]+'" fill="none" stroke="currentColor" stroke-width="'+(name==="pause"?3:1.8)+'" stroke-linecap="round" stroke-linejoin="round"/>';
  return svg;
}
for(const node of document.querySelectorAll("[data-icon]"))node.prepend(icon(node.dataset.icon));
function fillSlider(input){
  input.style.setProperty("--fill",100*(input.value-input.min)/(input.max-input.min)+"%");
}
for(const slider of document.querySelectorAll("input[type=range]")){
  fillSlider(slider);
  slider.addEventListener("input",()=>fillSlider(slider));
}
function initInterface(){
  const drawer=ui("drawer");
  function openPane(id){
    if(id==="world"&&tour.active)tour.exit();
    if(id==="world"&&rescue.enabled)id="routePlan";
    for(const panel of drawer.querySelectorAll("section"))panel.hidden=panel.id!==id;
    ui("drawerTitle").textContent=ui(id).dataset.title;
    keys.clear();
    drawer.showModal();
    if(id==="world"){
      if(!piloting)previewTrip();
      drawMap(true);
    }
    if(id==="routePlan")rescue.drawMap(true);
  }
  for(const button of document.querySelectorAll("[data-open]")){
    button.onclick=()=>openPane(button.dataset.open);
  }
  drawer.addEventListener("click",e=>{
    if(e.target!==drawer)return;
    const rect=drawer.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)drawer.close();
  });
  ui("close").onclick=()=>drawer.close();
  ui("clean").onclick=()=>{drawer.close();document.body.classList.add("clean")};
  canvas.addEventListener("click",()=>document.body.classList.remove("clean"));
  ui("fullMobile").onclick=ui("full").onclick=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      if(drawer.open)drawer.close();
    }catch{showNotice("Full screen is unavailable in this browser")}
  };
  function saveImage(){
    renderFrame();
    canvas.toBlob(blob=>{
      if(!blob){showNotice("Unable to capture image");return}
      download(blob,"neurofly-"+Math.round(elapsed*1000)+".png");
    },"image/png");
  }
  ui("photo").onclick=saveImage;
  addEventListener("keydown",e=>{
    if(expoDesk?.active||dispatchDesk?.active)return;
    if(drawer.open||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.target.matches("select,input"))return;
    switch(e.key.toLowerCase()){
      case "h":document.body.classList.toggle("clean");break;
      case "m":openPane("world");break;
      case "p":saveImage();break;
      case "escape":document.body.classList.remove("clean");if(tour.active)tour.exit();break;
    }
  });
}
let noticeTimeout;
function showNotice(message){
  clearTimeout(noticeTimeout);
  ui("notice").textContent=message;
  noticeTimeout=setTimeout(()=>ui("notice").textContent="",2700);
}
function download(blob,filename){
  const link=document.createElement("a");
  link.href=URL.createObjectURL(blob);
  link.download=filename;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
