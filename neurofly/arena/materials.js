// All maps are local. The height fields approximate surface relief, not new
// collision geometry or measured scans. No draws from the city's scene RNG.
{
  const clamp=x=>Math.min(1,Math.max(0,x));
  const byte=x=>Math.round(255*clamp(x));
  const aniso=Math.min(8,renderer.capabilities.getMaxAnisotropy());

  function tile(bytes,size,repeats){
    const map=new T.DataTexture(bytes,size,size,T.RGBAFormat);
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.repeat.copy(repeats);
    map.generateMipmaps=true;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.magFilter=T.LinearFilter;
    map.anisotropy=aniso;
    map.needsUpdate=true;
    return map;
  }

  // Wrapped central differences keep the tangent normals continuous at tile
  // boundaries. Pack occlusion, roughness and metalness into one linear map.
  function surface(size,relief,finish,strength,repeats,albedo){
    const normal=new Uint8Array(size*size*4);
    const mask=size-1; // all tiles are powers of two
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const row=y*size, i=4*(row+x);
      const nx=strength*(relief[row+((x-1)&mask)]-relief[row+((x+1)&mask)]);
      const ny=strength*(relief[((y-1)&mask)*size+x]-relief[((y+1)&mask)*size+x]);
      const inv=.5/Math.sqrt(1+nx*nx+ny*ny);
      normal[i]=byte(.5+nx*inv);
      normal[i+1]=byte(.5+ny*inv);
      normal[i+2]=byte(.5+inv);
      normal[i+3]=255;
    }
    const orm=tile(finish,size,repeats);
    const result={normalMap:tile(normal,size,repeats),roughnessMap:orm,aoMap:orm,aoMapIntensity:.65};
    if(albedo)result.map=tile(albedo,size,repeats);
    return result;
  }

  // Derive both maps in register with the packed Poly Haven albedos. The road
  // has dark pores, whereas the masonry photo has recessed light mortar.
  function derive(material,masonry){
    const image=material.map.image;
    if(!image)return;
    const n=512,canvas=document.createElement("canvas");
    canvas.width=canvas.height=n;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    if(!ctx)return;
    ctx.drawImage(image,0,0,n,n);
    const rgb=ctx.getImageData(0,0,n,n).data;
    const height=new Float32Array(n*n),orm=new Uint8Array(4*n*n);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      // DataTexture rows are bottom-up, canvas rows top-down.
      const j=4*((n-1-y)*n+x),p=y*n+x,i=p*4;
      const value=(rgb[j]+2*rgb[j+1]+rgb[j+2])/1020;
      const mortar=clamp((value-.4)*6.4);
      const pore=clamp((.39-value)*6);
      height[p]=masonry ? .46*value-.38*mortar : value;
      orm[i]=byte(1-(masonry ? .18*mortar : .24*pore));
      orm[i+1]=byte(masonry ? .87+.13*mortar-.12*pore : .87+.13*pore-.9*(value-.4));
      orm[i+2]=orm[i+3]=255;
    }
    Object.assign(material,surface(n,height,orm,masonry?1.7:2.6,material.map.repeat));
    // The original bump map remains the fallback until the normal map exists.
    material.bumpMap=null;
    material.needsUpdate=true;
  }

  // One callback after decoding the embedded images, independent of whether
  // the city happens to be visible when the viewer starts in rescue mode.
  const manager=loader.manager,previous=manager?.onLoad;
  function finishImages(){
    for(const [material,masonry] of [[pavement,false],[brick,true]]){
      try{derive(material,masonry)}
      catch(error){console.warn("Keeping the base material because canvas readback failed.",error)}
    }
  }
  if(pavement.map.image&&brick.map.image)finishImages();
  else if(manager)manager.onLoad=function(){
    manager.onLoad=previous;
    finishImages();
    if(previous)previous.call(this);
  };

  // Shared small tiles keep startup and texture memory bounded. Neutral
  // albedo multipliers are linear, leaving the original material tints intact.
  let grainSeed=941;
  function grain(){
    grainSeed=(Math.imul(grainSeed,1664525)+1013904223)>>>0;
    return grainSeed/4294967296;
  }
  function finish(kind,strength,u=1,v=1){
    const size=128,h=new Float32Array(size*size),orm=new Uint8Array(4*size*size);
    const tint=new Uint8Array(orm.length),tau=2*Math.PI;
    for(let y=0;y<size;y++){
      const line=grain(),wave=Math.sin(tau*y/size);
      for(let x=0;x<size;x++){
        const p=y*size+x,i=4*p,noise=grain(),phase=tau*x/size;
        let a,r,m=1;
        if(kind==="stone"){
          const pit=noise<.055?1:0;
          const mottling=.05*Math.sin(phase*3+wave*4)*Math.cos(5*tau*y/size);
          h[p]=noise*.36-.36*pit+mottling;
          a=.88+noise*.11-.25*pit+mottling;
          r=.86+.14*noise;
        }else if(kind==="brushed"){
          h[p]=line*.42+noise*.09;
          a=.86+.1*line+.04*noise;
          r=.61+.34*line;
          m=.78+.22*noise;
        }else if(kind==="bark"){
          const ridge=Math.abs(Math.sin(phase*7+1.7*wave+Math.sin(phase*4+wave)));
          h[p]=.55*ridge+.18*noise;
          a=.48+.36*ridge+.16*noise;
          r=.9+.1*noise;
        }else{
          // Fine metallic flakes under gloss paint.
          h[p]=noise;
          a=.94+.06*noise;
          r=.78+.22*noise;
          m=.64+.36*noise;
        }
        tint[i]=tint[i+1]=tint[i+2]=byte(a);
        orm[i]=byte(.78+.22*a);
        orm[i+1]=byte(r);
        orm[i+2]=byte(m);
        tint[i+3]=orm[i+3]=255;
      }
    }
    const maps=surface(size,h,orm,strength,new T.Vector2(u,v),tint);
    if(kind==="brushed"||kind==="lacquer")maps.metalnessMap=maps.roughnessMap;
    return maps;
  }
  Object.assign(concrete,finish("stone",.75,32,1),{roughness:.95});
  Object.assign(trim,finish("stone",.4,4,1),{roughness:.86});
  Object.assign(metal,finish("brushed",.31,2,2),{metalness:.84,roughness:.53});
  Object.assign(bark,finish("bark",.9),{roughness:.96});
  const lacquerMaps=finish("lacquer",.044,3,2);
  for(const panel of carPaint)Object.assign(panel,lacquerMaps,{metalness:.41,roughness:.31});
}
