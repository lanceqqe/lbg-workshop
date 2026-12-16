import {
  DepthTexture, HalfFloatType, Matrix4, SRGBColorSpace, Vector2, WebGLRenderTarget,
  type Material, type Scene, type Texture, type WebGLRenderer, type PerspectiveCamera,
} from 'three';
import { ambientVolume } from './baked-light';

// Resolve each attachment once. Vapour can use the depth before its colour
// enters the glass. With no visible plumes both planes travel in one blit.
// A separate colour *and depth* attachment avoids a feedback loop while
// subsequent glass surfaces write the actual depth seen by the film.
const frames=new WeakMap<Scene,ReturnType<typeof makeTransmission>>();
export function makeTransmission(hdr:WebGLRenderTarget){
  const copy=new WebGLRenderTarget(1,1,{
    type:HalfFloatType,depthTexture:new DepthTexture(1,1),
  });
  copy.texture.name='Sight glass · incident radiance';
  let from:WebGLFramebuffer|null=null,to:WebGLFramebuffer|null=null;
  let scene:Scene|undefined,owner:WebGLRenderer|undefined,remaining=0;
  const frame={
    copy,
    begin(renderer:WebGLRenderer,room:Scene){
      if(scene!==room){
        if(scene)frames.delete(scene);
        scene=room;
        frames.set(room,frame);
      }
      const gl=renderer.getContext() as WebGL2RenderingContext;
      remaining=gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT;
      if(owner!==renderer||copy.width!==hdr.width||copy.height!==hdr.height){
        owner=renderer;
        // Cache the public GL bindings only on allocation, resize or restore.
        // Three may use native MSAA render-to-texture or a renderbuffer.
        from=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
        copy.setSize(hdr.width,hdr.height);
        renderer.setRenderTarget(copy);
        to=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
        renderer.setRenderTarget(hdr);
      }
    },
    resolve(renderer:WebGLRenderer,depthOnly=false){
      if(!from||!to||renderer!==owner||renderer.getRenderTarget()!==hdr)return;
      const gl=renderer.getContext() as WebGL2RenderingContext;
      const mask=depthOnly?remaining&gl.DEPTH_BUFFER_BIT:remaining;
      if(mask){
        const {width:w,height:h}=hdr;
        const state=renderer.state;
        state.bindFramebuffer(gl.READ_FRAMEBUFFER,from);
        state.bindFramebuffer(gl.DRAW_FRAMEBUFFER,to);
        gl.blitFramebuffer(0,0,w,h,0,0,w,h,mask,gl.NEAREST);
        state.bindFramebuffer(gl.DRAW_FRAMEBUFFER,from);
        remaining&=~mask;
      }
      return copy;
    },
    dispose(){
      if(scene)frames.delete(scene);
      scene=owner=undefined;
      from=to=null;
      copy.dispose();
    },
  };
  return frame;
}

export function bindPlume(material:Material,incident=false){
  const uniforms={
    vapourSource:{value:null as Texture|null},
    vapourDepth:{value:null as Texture|null},vapourClip:{value:new Vector2()},
    vapourLight:{value:null as Texture|null},vapourBounce:{value:0},
  };
  material.onBeforeRender=(renderer,scene,camera)=>{
    const copy=frames.get(scene)?.resolve(renderer,!incident);
    const volume=ambientVolume(scene);
    const lens=camera as PerspectiveCamera;
    uniforms.vapourDepth.value=copy?.depthTexture??null;
    uniforms.vapourSource.value=incident&&copy?copy.texture:null;
    uniforms.vapourClip.value.set(copy?lens.near:0,lens.far);
    uniforms.vapourLight.value=volume?.map??null;
    uniforms.vapourBounce.value=volume?.weight.value??0;
  };
  return uniforms;
}

// These uniforms belong to the material, not to the renderer. They follow
// loose parts too, and rebind to fresh buffers after WebGL context loss.
export function bindGlass(material:Material,transmit:boolean){
  const uniforms={
    glassSource:{value:null as Texture|null},glassDepth:{value:null as Texture|null},
    glassProjection:{value:new Matrix4()},glassClip:{value:new Vector2()},
    glassTime:{value:0},glassAvailable:{value:false},localAvailable:{value:false},
    roomReflection:{value:null as Texture|null},squarePanorama:{value:0},
  };
  material.onBeforeRender=(renderer,scene,camera)=>{
    const captured=transmit?frames.get(scene)?.resolve(renderer):undefined;
    const volume=ambientVolume(scene);
    const map=volume?.weight.value?volume.reflection:undefined;
    const lens=camera as PerspectiveCamera;
    uniforms.glassSource.value=captured?.texture??null;
    uniforms.glassDepth.value=captured?.depthTexture??null;
    uniforms.glassProjection.value.copy(lens.projectionMatrix);
    uniforms.glassClip.value.set(lens.near,lens.far);
    uniforms.glassTime.value=scene.userData.airTime??0;
    uniforms.glassAvailable.value=!!captured;
    uniforms.localAvailable.value=!!map;
    uniforms.roomReflection.value=map??null;
    uniforms.squarePanorama.value=map?.colorSpace===SRGBColorSpace?0:1;
  };
  return uniforms;
}
