"""Network-free desktop console for the same physical navigation experiment."""
import tkinter as tk
from tkinter import ttk, filedialog
import json

import numpy as np
from PIL import Image, ImageTk

from .navigation import ANGLES, COLORS, CONDITIONS, PATTERNS, SCENARIOS, Navigation
from .graph import ROOT
from .navigation_api import update


class Console:
    def __init__(self, root):
        self.root, self.lab, self.pending = root, None, None
        root.title("NEUROFLY | Vision-guided walking")
        root.configure(bg="#142328")
        self.scene = tk.StringVar(value="Food")
        self.level = tk.StringVar(value="1")
        self.seed = tk.StringVar(value="19")
        self.condition = tk.StringVar(value="healthy")
        self.view = tk.StringVar(value="MuJoCo camera")
        self.destination = tk.StringVar()
        self.note = tk.StringVar()
        self.planner=tk.BooleanVar(value=True)
        top = ttk.Frame(root,padding=9)
        top.pack(fill="x")
        for title,var,choices,width in (("Scenario",self.scene,SCENARIOS,18),("Difficulty",self.level,("1","2","3"),3),
                                       ("Controller",self.condition,CONDITIONS,12),("View",self.view,
                                        ("MuJoCo camera","Left eye","Right eye","Combined eyes","Motion","Visual field"),14)):
            ttk.Label(top,text=title).pack(side="left",padx=(5,2))
            combo = ttk.Combobox(top,textvariable=var,values=choices,width=width,state="readonly")
            combo.pack(side="left")
            if var is self.condition:
                combo.bind("<<ComboboxSelected>>",lambda _:self.act("condition",condition=self.condition.get()))
            if var is self.view:
                combo.bind("<<ComboboxSelected>>",lambda _:self.refresh())
        ttk.Label(top,text="Seed").pack(side="left",padx=3)
        ttk.Entry(top,textvariable=self.seed,width=6).pack(side="left")
        ttk.Button(top,text="Load / reset",command=self.reset).pack(side="left")
        frames=ttk.Frame(root,padding=6)
        frames.pack()
        self.camera=tk.Canvas(frames,width=490,height=330,bg="#132327",highlightthickness=0)
        self.map=tk.Canvas(frames,width=472,height=330,bg="#14272a",highlightthickness=0)
        self.camera.pack(side="left",padx=3)
        self.map.pack(side="left",padx=3)
        self.map.bind("<Button-1>",self.click)
        bar=ttk.Frame(root,padding=9)
        bar.pack(fill="x")
        ttk.Label(bar,text="Destination").pack(side="left")
        self.names=ttk.Combobox(bar,textvariable=self.destination,width=18)
        self.names.pack(side="left",padx=4)
        ttk.Button(bar,text="Select",command=self.select).pack(side="left")
        for label,action in (("Go","go"),("Pause","pause"),("Cancel","cancel")):
            ttk.Button(bar,text=label,command=lambda a=action:self.act(a)).pack(side="left")
        ttk.Button(bar,text="Insert crossing insect",command=self.insert).pack(side="left",padx=4)
        ttk.Button(bar,text="Toggle wind",command=lambda:self.act("wind",wind=.08 if not self.lab.wind else 0)).pack(side="left")
        extra=ttk.Frame(root,padding=4)
        extra.pack(fill="x")
        ttk.Checkbutton(extra,text="Use A* detours",variable=self.planner,
                        command=lambda:self.act("planner",enabled=self.planner.get())).pack(side="left")
        for label,callback in (("Environment editor",self.editor),("Sensory signals",self.signals),
                               ("Compare controllers",self.results),("Save trial",self.save)):
            ttk.Button(extra,text=label,command=callback).pack(side="left",padx=3)
        ttk.Label(root,textvariable=self.note,padding=8).pack(fill="x")
        root.protocol("WM_DELETE_WINDOW",self.close)
        self.reset()

    def save(self):
        filename=filedialog.asksaveasfilename(defaultextension=".json",filetypes=[("Trial record","*.json")])
        if filename:
            with open(filename,"w",encoding="utf8") as stream:
                json.dump(self.lab.snapshot(),stream,allow_nan=False)

    def readout(self,title,content):
        popup=tk.Toplevel(self.root)
        popup.title(title)
        text=tk.Text(popup,width=78,height=25,wrap="word",padx=10,pady=8)
        text.pack(fill="both",expand=True)
        text.insert("1.0",content)
        text.configure(state="disabled")

    def results(self):
        path=ROOT/"results/navigation-study.json"
        if path.exists():
            data=json.loads(path.read_text())
            rows=[f"{key}    {group['successes']}/{group['n']} arrived    {group['collision_events']} contact events"
                  for key,group in data["summary"].items()]
            self.readout("Paired rock trials","Same lesion and three paired layouts\n\n"+"\n".join(rows))

    def signals(self):
        s=self.lab.snapshot()
        self.readout(f"Signals at {s['time']:.2f} s",json.dumps(
            {k:s[k] for k in ("condition","features","steering_input","commands","hits","rays","motion","contrast","activity")},indent=1))

    def editor(self):
        win=tk.Toplevel(self.root)
        win.title("Environment editor")
        fields={}
        for row,(key,values,initial) in enumerate((
            ("id",list(self.lab.objects),self.lab.target),("kind",list(COLORS),"rock"),("pattern",PATTERNS,"still"),
            ("x",None,.6),("y",None,.15),("angle",None,0),("speed",None,1),("size",[1,2],1),
            ("solid",["yes","no"],"yes"))):
            ttk.Label(win,text=key.capitalize()).grid(row=row,column=0,sticky="e",padx=5)
            fields[key]=tk.StringVar(value=initial)
            widget=(ttk.Combobox(win,textvariable=fields[key],values=values,state="readonly") if values
                    else ttk.Entry(win,textvariable=fields[key]))
            widget.grid(row=row,column=1,padx=6,pady=2)
            if key=="id":
                selector=widget
        def load():
            obj=self.lab.objects[int(fields["id"].get())]
            for key,value in obj.items():
                fields[key].set(("yes" if value else "no") if key=="solid" else value)
        def apply(action):
            values={k:v.get() for k,v in fields.items()}
            values["solid"]=values["solid"]=="yes"
            try:
                update(self.lab,action,values)
            except (ValueError,KeyError) as exc:
                self.note.set(str(exc))
                return
            self.refresh()
            win.destroy()
        selector.bind("<<ComboboxSelected>>",lambda _:load())
        load()
        bar=ttk.Frame(win)
        bar.grid(row=9,columnspan=2,pady=6)
        for label,action in (("Add copy","add"),("Apply","edit"),("Remove","remove"),("Set target","select")):
            ttk.Button(bar,text=label,command=lambda a=action:apply(a)).pack(side="left")

    def reset(self):
        if self.pending:
            self.root.after_cancel(self.pending)
            self.pending=None
        try:
            new=Navigation(self.scene.get(),int(self.seed.get()),int(self.level.get()),planner=self.planner.get())
        except ValueError as exc:
            self.note.set(str(exc))
            return
        if self.lab:
            self.lab.env.close()
        self.lab=new
        self.condition.set(new.condition)
        self.refresh()

    def close(self):
        if self.pending:
            self.root.after_cancel(self.pending)
        if self.lab:
            self.lab.env.close()
        self.root.destroy()

    def act(self,action,**kwargs):
        try:
            update(self.lab,action,kwargs)
            self.refresh()
            if self.lab.status=="Running" and not self.pending:
                self.pending=self.root.after(10,self.tick)
        except ValueError as exc:
            self.note.set(str(exc))

    def tick(self):
        self.pending=None
        if self.lab.status=="Running":
            self.act("step")

    def insert(self):
        pos,yaw=self.lab.pose()
        xy=pos+.45*np.array([np.cos(yaw),np.sin(yaw)])
        self.act("add",kind="insect",x=float(np.clip(xy[0],-.9,2.9)),y=float(np.clip(xy[1]-.16,-1.3,1.3)),pattern="periodic")

    def select(self):
        for i,o in self.lab.objects.items():
            if self.destination.get().lower() in (o["kind"],f"{o['kind']} {i+1}"):
                self.act("select",id=i)
                return
        self.note.set("Choose a destination from the list.")

    def click(self,event):
        x,y=event.x/118-1,1.4-event.y/118
        for i,xy in self.lab.positions.items():
            if i in self.lab.objects and np.linalg.norm(xy-[x,y])<.13*self.lab.objects[i]["size"]:
                self.act("select",id=i)
                return
        self.act("waypoint",x=x,y=y)

    def refresh(self):
        s=self.lab.snapshot()
        def point(xy):
            return (xy[0]+1)*118,(1.4-xy[1])*118
        self.map.delete("all")
        for row in s["objects"]:
            x,y=point(row["xy"])
            radius=12*row["size"]
            rgb=np.asarray(COLORS[row["kind"]])*255
            color="#%02x%02x%02x"%tuple(rgb.astype(int))
            self.map.create_oval(x-radius,y-radius,x+radius,y+radius,fill=color,
                                 outline="#ffd980" if row["id"]==s["target"] else color,width=3)
            self.map.create_text(x,y-radius-8,text=f"{row['kind']} {row['id']+1}",fill="white")
        for path,color in ((s["global_route"],"#82b5d5"),(s["path"],"#a8e8bb"),(s["plan"],"#faca80")):
            if len(path)>1:
                self.map.create_line(*[point(p) for p in path],fill=color,width=2)
        x,y=point(s["xy"])
        self.map.create_oval(x-4,y-4,x+4,y+4,fill="white")
        self.camera.delete("all")
        if self.view.get()=="MuJoCo camera":
            frame=self.lab.render(height=330,width=490)
            self.photo=ImageTk.PhotoImage(Image.fromarray(frame))
            self.camera.create_image(0,0,anchor="nw",image=self.photo)
        else:
            indices=list(range(25,-1,-1))+list(range(51,25,-1))
            if self.view.get()=="Left eye":
                indices=indices[:26]
            if self.view.get()=="Right eye":
                indices=indices[26:]
            width=490/len(indices)
            for j,i in enumerate(indices):
                gid=s["hits"][i]
                color="#405055"
                if gid in self.lab.objects:
                    color="#%02x%02x%02x"%tuple((np.asarray(COLORS[self.lab.objects[gid]["kind"]])*255).astype(int))
                if self.view.get()=="Motion":
                    color="#efad75" if s["flow"][i]>.015 else "#70b6ed" if s["flow"][i]<-.015 else "#48565b"
                self.camera.create_rectangle(j*width,300-250*(1-s["rays"][i]/3),(j+1)*width-1,300,fill=color,outline="")
                if self.view.get()=="Visual field":
                    ex,ey=point(s["eye_pose"][:2])
                    a=ANGLES[i]+s["eye_pose"][2]
                    self.map.create_line(ex,ey,ex+118*s["rays"][i]*np.cos(a),ey-118*s["rays"][i]*np.sin(a),fill="#547777")
        self.names["values"]=[f"{o['kind']} {i+1}" for i,o in self.lab.objects.items()]
        if self.root.focus_get()!=self.names:
            self.destination.set(f"{self.lab.objects[s['target']]['kind']} {s['target']+1}")
        self.note.set(f"{s['status']}   |   {s['time']:.2f} s   |   range {s['distance']:.2f} cm   |   "
                      f"travel {s['travel']:.2f} cm   |   contacts {s['collisions']}   |   turn {s['commands'][0]:+.2f}"
                      "     Click the map to choose an object or place a waypoint.")


if __name__=="__main__":
    root=tk.Tk()
    Console(root)
    root.mainloop()
