const world = {halfX:420,halfY:280};
const sites = [
 {name:"Old town",x:-8,y:-3}, {name:"Financial district",x:205,y:85},
 {name:"Harbour promenade",x:-220,y:-172}, {name:"Botanical park",x:-195,y:125},
 {name:"Freight terminal",x:225,y:-165}
];
const pond=mat(0x527d83,{metalness:.78,roughness:.17}), grass=mat(0x738154);
const basalt=mat(0x414e56),steelBlue=mat(0x637c88,{metalness:.55}),sandstone=mat(0xbba687);
const greens=[leaf,mat(0x4a6746),mat(0x79894b)];
function solid(material,x,y,width,depth,height){
 box(material,x,y,height/2,width,depth,height);
 obstacles.push([x,y,width/2,depth/2,height]);
}
function tree(x,y,size){
 solid(bark,x,y,.65,.65,2.7*size);
 obstacles.push([x,y,1.8*size,1.6*size,5.95*size,1.4*size]);
 for(let i=0;i<4;i++)item(ball,greens[i%3],x+(rand()-.5)*size,y+(rand()-.5)*size,(3+i*.45)*size,1.7*size,1.5*size,1.6*size);
}
function tower(x,y,height){
 const w=8+rand()*6,d=8+rand()*4;
 solid(rand()>.45?steelBlue:basalt,x,y,w,d,height);
 box(trim,x,y,height+.2,w+.4,d+.4,.4);
 obstacles.push([x,y,w/2+.2,d/2+.2,height+.4,height]);
 for(let z=2;z<height-1;z+=3){
  for(const side of [-1,1]){
   box(glass,x,y+side*(d/2+.02),z,w-.8,.09,1.9);
   box(glass,x+side*(w/2+.02),y,z,.09,d-.8,1.9);
  }
 }
 box(metal,x+1,y,height+1.1,2.5,3,1.8);
 obstacles.push([x+1,y,1.25,1.5,height+2,height+.2]);
}
function generateDistricts(){
 for(let y=-252;y<=252;y+=84){
  for(let x=-402;x<=402;x+=12)box(paint,x,y,.018,4,.14,.018);
 }
 for(let x=-384;x<=384;x+=96){
  for(let y=-268;y<=268;y+=12)box(paint,x,y,.019,.14,4,.018);
 }
 for(let bx=-336;bx<=336;bx+=96)for(let by=-210;by<=210;by+=84){
  if(Math.abs(bx)<110 && Math.abs(by)<52)continue;
  if(bx<0 && by>0){
   floorBox(grass,bx,by,62,54,.028);
   for(let i=0;i<14;i++)tree(bx+(rand()-.5)*53,by+(rand()-.5)*44,.7+rand());
   for(const d of [-15,15])floorBox(sandstone,bx,by+d,46,1.4,.08);
  }else if(bx<0 && by<0){
   floorBox(pond,bx,by,60,48,.048,true);
   cityFloors.push({x:bx,y:by-18,hx:27,hy:3,height:.28,water:false});
   for(let i=-4;i<=4;i++){
    box(bark,bx+i*6,by-18,.14,5.95,6,.28);
    solid(metal,bx+i*6,by-21,.23,.23,1.2);
   }
   for(const side of [-1,1])solid(sandstone,bx+side*34,by,4,54,1.2);
  }else if(by<0){
   for(let i=-2;i<=2;i++)for(const j of [-1,1]){
    const x=bx+i*9,y=by+j*12,h=3+rand()*3;
    solid(carPaint[(i+3+j)%4],x,y,7.8,4,h);
    for(let k=-3;k<=3;k++)box(metal,x+k,y-2.02,h/2,.09,.1,h*.93);
   }
   solid(metal,bx-23,by,1.4,2,15);box(paint,bx-15,by,14.7,19,.9,.8);
   obstacles.push([bx-15,by,9.5,.45,15.1,14.3]);
  }else{
   for(const i of [-1,1])for(const j of [-1,1])tower(bx+i*14,by+j*12,12+rand()*35);
  }
 }
}
generateDistricts();
