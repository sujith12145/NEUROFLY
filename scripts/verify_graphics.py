"""Probe the shipped offline WebGL pipeline with a temporary headless browser profile."""
import argparse
import base64
import json
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]

PROBE = r"""
<script>
window.addEventListener('load',()=>{
  const evidence={images:{},changes:{},checks:[]};
  const assert=(ok,msg)=>{if(!ok)throw Error(msg);evidence.checks.push(msg)};
  try{
    document.body.classList.add('clean');
    const gl=renderer.getContext();
    renderer.debug.onShaderError=(context,program,vertex,fragment)=>{
      throw Error([context.getProgramInfoLog(program),context.getShaderInfoLog(vertex),
                   context.getShaderInfoLog(fragment)].join('\n'));
    };
    assert(filmTarget,'WebGL2 HDR target');
    assert(brick.normalMap&&pavement.roughnessMap&&pavement.normalMap,'City PBR maps loaded');
    const check=document.createElement('canvas');
    check.width=320;check.height=180;
    const ctx=check.getContext('2d',{willReadFrequently:true});
    function quality(name){
      ui('quality').value=name;ui('quality').onchange();
      renderer.setPixelRatio(1);renderer.setSize(WIDTH,HEIGHT);
      camera.aspect=16/9;camera.updateProjectionMatrix();
      filmTarget.setSize(WIDTH,HEIGHT);
    }
    function shot(name){
      cameraReady=false;pose();view(1/60);camera.clearViewOffset();
      const before=JSON.stringify(state);
      renderFrame();
      if(before!==JSON.stringify(state))throw Error('Render mutated vehicle state');
      if(renderer.getRenderTarget()||gl.getError()!==0)throw Error('WebGL state after '+name);
      if(name)evidence.images[name]=renderer.domElement.toDataURL('image/jpeg',.93).split(',')[1];
      ctx.drawImage(renderer.domElement,0,0,320,180);
      const pixels=ctx.getImageData(0,0,320,180).data;
      let lo=255,hi=0;
      for(let i=1;i<pixels.length;i+=4){lo=Math.min(lo,pixels[i]);hi=Math.max(hi,pixels[i])}
      if(hi-lo<22)throw Error('Empty frame '+name);
      return pixels;
    }
    function diff(a,b,key){
      let delta=0;
      for(let i=0;i<a.length;i++)delta+=Math.abs(a[i]-b[i]);
      evidence.changes[key]=delta/a.length;
      if(delta/a.length<.015)throw Error('No visible effect from '+key);
    }
    function climate(light,sky){
      ui('light').value=light;ui('weather').value=sky;weather();
    }
    quality('balanced');shot('city');
    const initialState=JSON.stringify(state);
    ui('tourOpen').click();
    assert(tour.active,'Landmark gallery opened');
    for(const place of landmarks){
      shot(place.type);
      const goal=landmarkArrival(place);
      for(const mode of ['walk','fly']){
        const planned=cityPlanner.plan({...state,mode},goal);
        assert(planned&&!planned.adjusted,mode+' route to '+place.type);
      }
      ui('tourNext').click();
    }
    assert(JSON.stringify(state)===initialState,'Gallery preserves fly state');
    ui('tourRoute').click();
    assert(ui('drawer').open&&waypoint.landmark==='stepped'&&!tour.active,'Plan route from gallery');
    ui('drawer').close();clearTrip();
    quality('high');ui('cam').value='chase';
    climate('Night','Rain');
    const street=shot('rain');
    for(const key of ['reflect','mist','grade','bloom','rainVisual']){
      const el=ui(key),toggle=el.type==='checkbox',old=el.value;
      if(toggle){el.checked=false;el.onchange()}
      else el.value=key==='grade'?'off':'0';
      diff(street,shot(),key);
      if(toggle){el.checked=true;el.onchange()}
      else el.value=old;
    }
    climate('Golden hour','Fog');shot('fog');
    quality('low');assert(ui('filmControls').hidden,'Performance bypass');shot('low');
    quality('balanced');assert(!ui('filmControls').hidden,'Restore HDR after Performance');
    location.hash='#rescue';window.dispatchEvent(new HashChangeEvent('hashchange'));
    ui('missionType').value='hex';ui('missionType').onchange();
    ui('launch').click();
    for(let n=0;n<920;n++)move(1/120);
    assert(rescue.flightTime()>7.6,'Hexacopter entered valley');
    ui('cam').value='chase';tilt=.06;
    const valley=shot('valley');
    ui('reflect').checked=false;ui('reflect').onchange();
    diff(valley,shot(),'river');
    ui('reflect').checked=true;ui('reflect').onchange();
    climate('Blue hour','Rain');shot('storm');
    climate('Golden hour','Clear');
    for(let n=0;n<3500&&rescue.report().result!=='returned';n++)move(1/120);
    assert(rescue.report().result==='returned','Simulated delivery and return');
    shot('home');
    location.hash='#city';window.dispatchEvent(new HashChangeEvent('hashchange'));
    shot('restored');
  }catch(error){evidence.error=String(error.stack||error)}
  document.body.dataset.graphics=btoa(unescape(encodeURIComponent(JSON.stringify(evidence))));
});
</script>"""


def verify(chrome, output=None, driver="d3d11", width=960):
    page = (ROOT / "results/index.html").read_text(encoding="utf8")
    # Step the real scene manually to make the comparisons use an identical pose.
    page = page.replace("requestAnimationFrame(frame);", "")
    probe = PROBE.replace("WIDTH", str(width)).replace("HEIGHT", str(width*9//16))
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as work:
        folder = Path(work)
        test = folder/"arena.html"
        test.write_text(page.replace("</body>", probe+"</body>"), encoding="utf8")
        result = subprocess.run([
            str(chrome), "--headless", "--no-first-run", "--disable-background-networking",
            "--disable-default-apps", "--disable-sync", "--window-size=960,540",
            "--use-angle="+driver, "--enable-unsafe-swiftshader", "--virtual-time-budget=1000",
            "--user-data-dir="+str(folder/"profile"), "--dump-dom", test.as_uri()
        ], check=True, capture_output=True, timeout=240)
    match = re.search(rb'data-graphics="([^"]+)"', result.stdout)
    if not match:
        raise RuntimeError(result.stderr[-900:].decode(errors="replace"))
    data = json.loads(base64.b64decode(match[1]))
    images = data.pop("images")
    print(list(images), data)
    if output:
        output.mkdir(exist_ok=True, parents=True)
        for name, jpg in images.items():
            (output/(name+".jpg")).write_bytes(base64.b64decode(jpg))
    if "error" in data:
        raise RuntimeError(data["error"])


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("chrome",type=Path)
    parser.add_argument("--output",type=Path)
    parser.add_argument("--driver",default="d3d11")
    parser.add_argument("--width",type=int,default=960)
    args=parser.parse_args()
    verify(args.chrome,args.output,args.driver,args.width)
