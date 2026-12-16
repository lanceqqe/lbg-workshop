import {
  BackSide, BoxGeometry, ConeGeometry, ShaderMaterial, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshBasicMaterial, RGBAFormat, SRGBColorSpace, type Object3D,
} from 'three';
import { batchRigid, box, cylinder, group, place } from './parts';
import { radial } from './views';
import { daylight } from './daylight';

// One continuous sky across the side openings and the oculus. The cube
// follows only the eye's translation, never the eye's rotation. Depth is
// behind the city and every piece of the roof, including in the mirrors.
function weather(parent:Object3D){
  const clock={value:0};
  const material=new ShaderMaterial({
    side:BackSide,depthWrite:false,
    uniforms:{clock,sun:{value:daylight.sun},skyColour:{value:daylight.diffuse},
      wind:{value:daylight.wind},sunColour:{value:daylight.direct}},
    vertexShader:/* glsl */`
      varying vec3 viewRay;
      void main(){
        viewRay=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w*.999999;
      }
    `,
    fragmentShader:/* glsl */`
      varying vec3 viewRay;
      uniform float clock;
      uniform vec2 wind;
      uniform vec3 sun,skyColour,sunColour;

      float hash(vec2 p){
        vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float field(vec2 p){
        vec2 a=floor(p),b=fract(p);
        b=b*b*(3.-2.*b);
        return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),
                   mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);
      }
      float billow(vec2 p){
        float sum=0.,amp=.535;
        for(int i=0;i<6;i++){
          sum+=amp*field(p);
          p=mat2(1.74,1.24,-1.24,1.74)*p+12.13;
          amp*=.482;
        }
        return sum;
      }
      float thickness(vec2 p){
        vec2 bend=vec2(field(p*1.04+12.9),field(p*1.23-4.6))-.5;
        vec2 uv=mat2(.926,.376,-.376,.926)*(p+.24*bend);
        float broad=field(uv*vec2(1.58,2.16)+vec2(3.55,5.76));
        float cells=billow(uv*vec2(4.9,6.16)+bend*.51+17.4);
        return .57*broad+.43*cells;
      }
      void main(){
        vec3 d=normalize(viewRay);
        float h=clamp(d.y,0.,1.);
        float horiz=pow(1.-h,2.9);
        vec2 plane=d.xz/(h+.195);
        vec2 p=plane-wind*clock;
        float mu=max(0.,dot(d,sun));
        float gap=1.-smoothstep(.962,.989,mu);
        // The break above the hall and the opening around the sun are
        // stable during a baked shift. Only the surrounding banks advect.
        float zenith=.199*(1.-smoothstep(.065,.47,length(plane-vec2(.036,-.079))));
        float shoulder=.163*(1.-smoothstep(.12,.48,length((p+vec2(.62,1.12))*vec2(1.,1.36))));
        float body=thickness(p)+shoulder-zenith;
        float edge=thickness(p+normalize(sun.xz)*.038)+shoulder-zenith;
        float cover=smoothstep(.419,.564,body)*gap;
        float soft=smoothstep(.257,.663,field(p*vec2(4.,16.)+3.)+.22*body);
        vec3 blue=mix(vec3(.074,.321,.742),skyColour*(1.18+.19*soft),horiz);
        blue+=sunColour*(.068*pow(mu,7.)+.286*pow(mu,57.));
        // A cool rain base, sunlit turrets and a thin, warm forward edge.
        float depth=smoothstep(.464,.699,body);
        float rim=clamp((body-edge)*9.2,0.,1.)*(1.-depth);
        vec3 cloud=mix(vec3(.736,.844,.979),vec3(.178,.255,.343),depth);
        cloud+=vec3(.21,.24,.273)*clamp(4.*(body-edge),-.64,.93);
        cloud+=sunColour*(1.04*rim+.16*pow(mu,4.));
        vec3 colour=mix(blue,cloud,cover);
        colour=mix(colour,vec3(.807,.956,1.069),.84*pow(1.-h,6.));
        float r=length(d-sun),pixel=max(.00004,fwidth(r));
        colour+=sunColour*(8.4*(1.-smoothstep(.00465-pixel,.00465+pixel,r))+.32*exp(-r*32.));
        gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky=place(parent,new Mesh(new BoxGeometry(2,2,2),material));
  sky.name='Sky · clearing after rain';
  sky.frustumCulled=false;
  sky.renderOrder=1;
  sky.layers.enable(6);
  return clock;
}

function makeFacadeTexture(seed:number) {
  const width=64,height=128,pixels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const row=Math.floor(y/8),bay=Math.floor(x/16);
    const shade=Math.sin((row*3.84+bay*9.72+seed*2.84)*2.19);
    const glass=x%16>=4&&x%16<=11&&y%8>=2&&y%8<=5;
    const intensity=glass?147+shade*21:y%8===6?219:197+5*shade;
    const k=(y*width+x)*4;
    pixels[k]=intensity-(glass?9:0);pixels[k+1]=intensity;
    pixels[k+2]=intensity+(glass?11:1);pixels[k+3]=255;
  }
  const map=new DataTexture(pixels,width,height,RGBAFormat);
  map.colorSpace=SRGBColorSpace;
  map.magFilter=LinearFilter;map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

function citySurface(color:number,map:DataTexture|null=null){
  const m=new MeshBasicMaterial({color,map,fog:false});
  m.customProgramCacheKey=()=> 'rain-cleared-city';
  m.onBeforeCompile=shader=>{
    shader.uniforms.sunward={value:daylight.sun};
    shader.vertexShader='varying vec3 pCity;varying vec3 nCity;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
       pCity=(modelMatrix*vec4(position,1.)).xyz;
       nCity=normalMatrix*normal*mat3(viewMatrix);`);
    shader.fragmentShader='uniform vec3 sunward;varying vec3 pCity;varying vec3 nCity;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        float light=max(0.,dot(normalize(nCity),sunward));
        vec3 shade=outgoingLight*(vec3(.42,.58,.78)+vec3(1.34,1.13,.742)*light);
        float air=.28+.53*smoothstep(13.,40.,distance(cameraPosition,pCity));
        outgoingLight=mix(shade,vec3(.5,.68,.824),air);
        #include <opaque_fragment>`);
  };
  return m;
}

export function makeSkyline(parent:Object3D,lite:boolean) {
  const clock=weather(parent);
  const façades=[0xb4bfcd,0xd7cebb,0xc6cbd1,0x9caabf].map((c,i)=>citySurface(c,makeFacadeTexture(i)));
  const stone=citySurface(0x758596),roofs=citySurface(0x687482),copper=citySurface(0x557b80);
  const roofGeometry = new ConeGeometry(1, 1, 4).rotateY(Math.PI / 4);
  const spireGeometry = new ConeGeometry(1, 1, 8);
  const roof = (tower: Object3D, x: number, y: number, w: number, h: number, d: number) => {
    place(tower, new Mesh(roofGeometry, copper), x, y, 0).scale.set(w / Math.SQRT2, h, d / Math.SQRT2);
  };
  const skyline = group(parent);
  skyline.name = "City skyline";
  for (let i = 0; i < 21; i++) {
    const angle = i * 2 * Math.PI / 21 + Math.sin(i * 3.7) * .11;
    const pos = radial(angle, 21.3 + (i % 5) * 1.66, 0);
    const top = 6.1 + (i * 13 % 15) * .55 + (i % 5 === 2 ? 2.0 : 0);
    const width = 1.0 + (i * 7 % 6) * .44;
    const depth = 1.4 + (i % 3) * .52;
    const tower = group(skyline, pos.x, top, pos.z);
    tower.rotation.y = angle + .16;
    const facade = façades[i % façades.length];
    tower.name = 'City silhouette ' + (i + 1);
    box(tower, width, 16, depth, facade, 0, -8);
    box(tower, width + .14, .16, depth + .14, roofs, 0, .04);
    switch (i % 5) {
      case 0:
        roof(tower, 0, .64, width + .19, 1.16, depth + .17);
        for (const x of [-.30, .30]) box(tower, .12, .68, .15, stone, x * width, .86, -.24);
        break;
      case 1:
        box(tower, width * .73, .90, depth * .78, facade, -.035, .46);
        box(tower, width * .51, .65, depth * .55, stone, -.035, 1.20);
        box(tower, width * .55, .082, depth * .61, roofs, -.035, 1.57);
        break;
      case 2:
        box(tower, width * .52, 1.02, depth * .60, facade, 0, .53);
        cylinder(tower, width * .22, .21, roofs, 0, 1.13, 0, 12);
        place(tower, new Mesh(spireGeometry, copper), 0, 2.68, 0).scale.set(width * .24, 3.03, width * .24);
        cylinder(tower, .034, .40, stone, 0, 4.34, 0, 8);
        break;
      case 3:
        for (const x of [-.31, .29]) {
          const radius = width * .105;
          cylinder(tower, radius, 1.54, stone, x * width, .83, depth * .19, 12);
          cylinder(tower, radius * 1.24, .12, roofs, x * width, 1.60, depth * .19, 12);
        }
        box(tower, width * .57, .47, depth * .64, roofs, 0, .33);
        break;
      default:
        for (const side of [-1, 1]) {
          const x = side * width * .32;
          box(tower, width * .29, .60, depth * .78, facade, x, .37);
          roof(tower, x, .87, width * .33, .61, depth * .83);
        }
    }
    if (!lite && i % 2 === 0) {
      for (const x of [-.41, .41]) box(tower, width * .073, 10.1, .075, stone, x * width, -5.05, -depth / 2 - .03);
      for (const y of [-.17, -4.01, -8.03]) box(tower, width + .063, .105, depth + .14, roofs, 0, y);
    }
  }
  batchRigid(skyline);
  return (time:number)=>{clock.value=time;};
}
