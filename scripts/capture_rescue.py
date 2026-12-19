"""Render a frame from an actual offline valley flight in headless Chrome."""
import argparse
from pathlib import Path
import subprocess
import tempfile


def capture(chrome, output, seconds, width, height):
    if not 0 <= seconds <= 30 or width < 320 or height < 320:
        raise ValueError("Invalid viewport or simulation time")
    root = Path(__file__).resolve().parents[1]
    source = (root/"results/index.html").read_text(encoding="utf8")
    probe = """
<script>
window.addEventListener("load",()=>{
  const steps=STEPS;
  if(steps>0)ui("launch").click();
  for(let i=0;i<steps;i++)move(1/120);
  cameraReady=false;
  pose();view(1/60);instruments();renderFrame();
});
</script>""".replace("STEPS", str(round(seconds*120)))
    # Advance the real motion integrator manually for a repeatable capture.
    source = source.replace("if(!state.paused&&dt>0){", "if(false){")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        folder = Path(tmp)
        page = folder/"view.html"
        page.write_text(source.replace("</body>",probe+"</body>"),encoding="utf8")
        if width < 520:
            # Headless Chrome can enforce a minimum outer window width.
            wrapper = folder/"mobile.html"
            wrapper.write_text(
                f'<body style="margin:0"><iframe src="view.html#rescue" width="{width}" '
                f'height="{height}" style="border:none"></iframe></body>', encoding="utf8")
            page = wrapper
        subprocess.run([
            str(chrome),"--headless","--disable-background-networking","--no-first-run",
            "--use-angle=swiftshader","--enable-unsafe-swiftshader","--hide-scrollbars",
            f"--window-size={width},{height}",f"--user-data-dir={folder/'profile'}",
            "--virtual-time-budget=150",f"--screenshot={folder/'frame.png'}",
            page.as_uri()+"#rescue"
        ], capture_output=True, timeout=170, check=True)
        output.write_bytes((folder/"frame.png").read_bytes())


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("chrome",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--seconds",type=float,default=0)
    parser.add_argument("--width",type=int,default=1366)
    parser.add_argument("--height",type=int,default=768)
    args=parser.parse_args()
    capture(args.chrome,args.output,args.seconds,args.width,args.height)
