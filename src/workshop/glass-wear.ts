import { daylight } from './daylight';
import { Vector3, Matrix4, CanvasTexture, DoubleSide, Mesh, MeshBasicMaterial, Shape, ShapeGeometry, type Object3D } from 'three';

// A stable pattern in lens coordinates. Leave the reading area clear.
export function glassWear(parent: Object3D, outline: Shape, width: number, height: number, seed: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  let state = seed + 631;
  const random = () => (state = Math.imul(1664525,state) + 1013904223 >>> 0) / 4294967296;
  ctx.translate(256,256);
  ctx.rotate(seed * 2.39);
  ctx.lineCap = 'round';
  for (let patch = 0; patch < 3; patch++) {
    ctx.rotate(1.3 + random());
    const centre = 166 + random()*39;
    const span = .25 + random()*.56;
    for (let i=0; i<62; i++) {
      const radius = centre + 28*random();
      ctx.strokeStyle = 'rgba(255,255,255,' + (.009 + .033*random()) + ')';
      ctx.lineWidth = .45 + 2*random();
      ctx.beginPath();
      ctx.arc(-55,12,radius+55,-span*random(),span*random());
      ctx.stroke();
    }
  }
  // Short broken polishing streaks and a few hairlines in grazing light.
  for(let i=0;i<14;i++){
    ctx.save();
    ctx.rotate(i*2.4+random()*.36);
    const r=158+random()*63;
    ctx.lineWidth=.36+random()*.64;
    ctx.strokeStyle='rgba(255,255,255,'+(.13+random()*.23)+')';
    ctx.beginPath(); ctx.moveTo(r,-35);
    ctx.quadraticCurveTo(r-10,0,r-6,12+random()*52); ctx.stroke();
    ctx.restore();
  }
  for (let i=0; i<360; i++) {
    const angle = random()*Math.PI*2;
    const radius = 256*Math.sqrt(.26 + .74*random());
    ctx.fillStyle = 'rgba(255,255,255,' + (.10 + .35*random()) + ')';
    ctx.beginPath();
    ctx.arc(radius*Math.cos(angle),radius*Math.sin(angle),.33+1.45*random()**4,0,Math.PI*2);
    ctx.fill();
  }
  const geometry = new ShapeGeometry(outline);
  const {position, uv} = geometry.attributes;
  for (let i=0; i<position.count; i++) {
    uv.setXY(i,.5+.5*position.getX(i)/width,.5+.5*position.getY(i)/height);
  }
  const material = new MeshBasicMaterial({
    map:new CanvasTexture(canvas), transparent:true, opacity:.34, depthWrite:false,
    side:DoubleSide, toneMapped:false, forceSinglePass:true,
  });
  const surface = new Mesh(geometry,material);
  // Project the actual window and work lamps onto the outer annulus of
  // each blade. A rotating blade carries the streak across the polishing marks.
  const windowRay=new Vector3(),lampRay=new Vector3(),direction=new Vector3();
  const origin=new Vector3(),basis=new Matrix4();
  let windowSource:Object3D|undefined;
  const lamps:Object3D[]=[];
  surface.onBeforeRender=(_renderer,scene)=>{
    if(!windowSource){
      windowSource=scene.getObjectByName('Window · arched panes');
      scene.traverse(node=>{
        if(node.name.startsWith('Task light ') || node.name==='Work bench · warm key')lamps.push(node);
      });
    }
    origin.setFromMatrixPosition(surface.matrixWorld);
    basis.extractRotation(surface.matrixWorld).invert();
    if(windowSource)windowRay.copy(daylight.sun).transformDirection(basis);
    let nearest=Infinity;
    for(const lamp of lamps){
      direction.setFromMatrixPosition(lamp.matrixWorld).sub(origin);
      const distance=direction.lengthSq();
      if(distance<nearest){lampRay.copy(direction).transformDirection(basis);nearest=distance;}
    }
  };
  material.customProgramCacheKey=()=> 'lens-scatter-1';
  material.onBeforeCompile=shader=>{
    shader.uniforms.windowRay={value:windowRay};
    shader.uniforms.lampRay={value:lampRay};
    shader.fragmentShader=`
      uniform vec3 lampRay,windowRay;
      float grazing(vec2 p,vec3 ray){
        float r=length(p);
        vec2 d=normalize(ray.xy+vec2(.0001));
        vec2 centre=d*(.78+.12*ray.z);
        vec2 delta=p-centre;
        float along=dot(delta,d);
        float across=dot(delta,vec2(-d.y,d.x));
        float fan=exp(-abs(across)*18.-abs(along)*6.);
        float streak=exp(-abs(across)*123.-abs(along)*8.);
        float arc=exp(-abs(r-length(centre))*105.-abs(across)*7.);
        float edge=smoothstep(.58,.78,r)*(1.-smoothstep(.87,.95,r));
        return edge*(.49*fan+.63*streak+.38*arc)*smoothstep(.06,.67,-ray.z);
      }
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 p=vMapUv*2.-1.;
      float cool=grazing(p,windowRay);
      float warm=grazing(p,lampRay);
      float strength=opacity*(cool*.87+warm*.64);
      vec3 tint=(vec3(.58,.77,1.)*cool+vec3(1.,.63,.28)*warm)/max(.00001,cool+warm);
      outgoingLight=mix(outgoingLight,tint*1.9,strength/max(.00001,strength+diffuseColor.a));
      diffuseColor.a=min(.47,diffuseColor.a+strength);
      #include <opaque_fragment>`);
  };
  surface.position.z = .003;
  surface.name = 'Polishing marks';
  surface.renderOrder = 2;
  parent.add(surface);
  return surface;
}
