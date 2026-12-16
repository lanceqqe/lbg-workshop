#include <metal_stdlib>
#include <metal_raytracing>
using namespace metal;
using namespace raytracing;

constant float pi = 3.14159265359f;
constant uint lanes = 64;
struct Paint { float4 diffuseMetal, emissionRoughness; };
struct Lamp { float4 posRange, power, axis; };
struct Dispatch {
    uint4 grid;     // x, y, z, number of lamps
    uint4 job;      // type, first sample, samples per point, panorama width
    uint4 output;   // number of panoramas, atlas side, path length
    float4 radii, heights, centre;
};
struct Room {
    device const float4 *vertices;
    device const uint *ids;
    device const Paint *paints;
    device const Lamp *lamps;
    primitive_acceleration_structure structure;
    texture2d<float> glazing;
};
struct Contact {
    float3 normal;
    float3 colour;
    float3 emitted;
    float distance, metal, rough;
};

uint hash32(uint x) {
    x=(x^(x>>16u))*0x7feb352du;
    x=(x^(x>>15u))*0x846ca68bu;
    return x^(x>>16u);
}
float rand01(thread uint& state) {
    state=state*1664525u+1013904223u;
    return float(hash32(state)>>8u)*(1.f/16777216.f);
}
float3 hemisphere(float3 n, thread uint& seed) {
    float u=rand01(seed), a=2*pi*rand01(seed);
    float3 perp=normalize(cross(n,abs(n.y)<.96f?float3(0,1,0):float3(0,0,1)));
    return n*sqrt(1-u)+sqrt(u)*(perp*cos(a)+cross(n,perp)*sin(a));
}
float2 uv(float packed) {
    return float2(uint(packed)&2047u,uint(packed)>>11u)/2047.f;
}

bool firstHit(thread const Room& room,float3 origin,float3 direction,float limit,thread Contact& hit) {
    intersector<triangle_data> query;
    query.assume_geometry_type(geometry_type::triangle);
    auto result=query.intersect(ray(origin,direction,.001f,limit),room.structure);
    if(result.type==intersection_type::none)return false;
    uint id=result.primitive_id;
    Paint paint=room.paints[room.ids[id]];
    float4 a=room.vertices[3*id],b=room.vertices[3*id+1],c=room.vertices[3*id+2];
    float3 normal=normalize(cross(b.xyz-a.xyz,c.xyz-a.xyz));
    hit.distance=result.distance;
    hit.normal=dot(normal,direction)>0?-normal:normal;
    hit.colour=paint.diffuseMetal.rgb;
    hit.emitted=paint.emissionRoughness.rgb;
    hit.metal=paint.diffuseMetal.w;
    hit.rough=paint.emissionRoughness.w;
    if(hit.rough<0) {
        float2 w=result.triangle_barycentric_coord;
        float2 t=uv(a.w)*(1-w.x-w.y)+uv(b.w)*w.x+uv(c.w)*w.y;
        constexpr sampler linearSampler(coord::normalized,address::clamp_to_edge,filter::linear);
        float3 cell=room.glazing.sample(linearSampler,t,level(0)).rgb;
        hit.colour=cell;
        hit.emitted*=cell*1.12f;
    }
    return true;
}

bool blocked(thread const Room& room,float3 origin,float3 dir,float limit) {
    intersector<> query;
    query.accept_any_intersection(true);
    query.assume_geometry_type(geometry_type::triangle);
    auto result=query.intersect(ray(origin,dir,.001f,limit),room.structure);
    return result.type!=intersection_type::none;
}

// Evaluate finite lamps and a single sun. Follow the actual ray to the
// glazed wall or the open roof. Lead, pillars and machinery occlude it.
// Evaluate the specular return as well as the diffuse term at a hit.
// A lamp has finite size. Bound the lobe so the smallest emitters do not
// turn into isolated fireflies in the probes.
float3 response(thread const Contact& s,float3 eye,float3 l,float angularRadius){
    float3 n=s.normal;
    float nl=saturate(dot(n,l)),nv=max(.025f,dot(n,eye));
    float3 h=normalize(eye+l);
    float nh=saturate(dot(n,h)),vh=saturate(dot(eye,h));
    float alpha=max(.085f,s.rough*s.rough+angularRadius);
    float a2=alpha*alpha;
    float d=nh*nh*(a2-1)+1;
    float distribution=a2/max(.00001f,d*d);
    float visibility=.5f/max(.001f,nl*sqrt(nv*nv*(1-a2)+a2)+nv*sqrt(nl*nl*(1-a2)+a2));
    float3 f0=mix(float3(.04f),s.colour,s.metal);
    float3 f=f0+(1-f0)*powr(1-vh,5.f);
    return s.colour*(1-s.metal)*(1-f)+f*min(12.f,distribution*visibility);
}
float3 incident(thread const Room& room,float3 pos,thread const Contact& s,float3 eye,uint lampCount,thread uint& seed) {
    float3 n=s.normal;
    float3 sum=0;
    for(uint i=0;i<lampCount;i++){
        Lamp lamp=room.lamps[i];
        float radius=lamp.posRange.w;
        if(radius<0.f) {
            const float3 axis=lamp.axis.xyz;
            if(dot(n,axis)<=0.f)continue;
            // Only indirect hits call incident(). The primary receiver
            // gets this direct term once, with live shadows, in WebGL.
            float3 dir=normalize(axis+.00465f*hemisphere(axis,seed));
            Contact pane;
            float3 filter=1.f;
            if(firstHit(room,pos,dir,40.f,pane)){
                if(pane.rough>=0.f)continue;
                float3 cell=max(pane.colour-.007f,0.f);
                float luma=dot(cell,float3(.27f,.61f,.12f));
                filter=min(float3(1.f),1.18f*mix(cell,float3(luma),.38f));
            }
            sum+=response(s,eye,dir,.009f)*max(0.f,dot(n,dir))*lamp.power.rgb*filter;
            continue;
        }
        float3 delta=lamp.posRange.xyz-pos;
        float r2=dot(delta,delta);
        if(dot(n,delta)<=0 || (radius>0 && r2>=radius*radius))continue;
        float d=sqrt(max(r2,.00001f));
        float3 dir=delta/d;
        float cone=lamp.power.w<0.f ? 1.f :
            smoothstep(lamp.power.w,max(lamp.power.w+1.e-5f,lamp.axis.w),dot(-dir,lamp.axis.xyz));
        if(cone<.001f)continue;
        {
            float fall=saturate(1-r2*r2/(radius*radius*radius*radius));
            if(fall<.001f||d<.022f)continue;
            float3 source=normalize(delta+hemisphere(dir,seed)*(radius>8.f?.33f:.056f));
            if(!blocked(room,pos,source,max(.01f,d-.097f)))
                sum+=response(s,eye,source,.044f/d)*cone*lamp.power.rgb*max(0.f,dot(source,n))*fall*fall/max(.049f,r2);
        }
    }
    return sum/pi;
}

// Paths begin at a probe or at the floor. Direct illumination of the camera
// surface is left to the live renderer. This integral starts one bounce later.
float3 trace(thread const Room& room,constant Dispatch& job,float3 pos,float3 dir,
             thread uint& seed, thread float& visibility) {
    float3 radiance=0,throughput=1;
    visibility=1;
    for(uint depth=0;depth<job.output.z;depth++){
        Contact surface;
        if(!firstHit(room,pos,dir,41.f,surface)){
            // The open oculus sees diffuse sky. The disc is sampled
            // explicitly in incident(), never again on this escape.
            float h=saturate(dir.y);
            float3 sky=mix(room.lamps[0].posRange.xyz*1.14f,float3(.092f,.32f,.695f),sqrt(h));
            sky+=float3(.164f,.132f,.102f)*powr(saturate(dot(dir,room.lamps[0].axis.xyz)),9.f);
            radiance+=throughput*mix(float3(.019f,.024f,.028f),sky,smoothstep(-.05f,.09f,dir.y));
            break;
        }
        if(depth==0)visibility=1-exp(-surface.distance*2.7f);
        radiance+=throughput*surface.emitted;
        if(surface.rough<0)break;
        pos+=surface.distance*dir+.0017f*surface.normal;
        radiance+=throughput*incident(room,pos,surface,-dir,job.grid.w,seed);
        if(depth+1==job.output.z)break;
        // A mixture of a rough conductor and a cosine-weighted diffuse lobe.
        float3 bounce=hemisphere(surface.normal,seed);
        if(rand01(seed)<surface.metal*.71f){
            bounce=normalize(mix(reflect(dir,surface.normal),bounce,surface.rough*surface.rough));
        }
        throughput*=min(.85f,surface.colour);
        dir=bounce;
        if(max3(throughput.x,throughput.y,throughput.z)<.013f)break;
    }
    return min(radiance,8.f);
}

uchar4 store(float4 value,float range) {
    return uchar4(round(saturate(float4(sqrt(max(value.rgb,0.f)/range),value.a))*255.f));
}

#define INPUTS \
  primitive_acceleration_structure structure [[buffer(0)]], \
  device const float4 *vertices [[buffer(1)]], device const uint *ids [[buffer(2)]], \
  device const Paint *paints [[buffer(3)]], device const Lamp *lamps [[buffer(4)]], \
  constant Dispatch& job [[buffer(5)]], device uchar4 *dest [[buffer(6)]], \
  texture2d<float> glazing [[texture(0)]]

// Six cosine-weighted lobes preserve the colour of the windows on one
// side and a warm bounce on the opposite side of the same moving wheel.
kernel void integrate(INPUTS, uint group [[threadgroup_position_in_grid]], uint lane [[thread_index_in_threadgroup]]) {
    Room room={vertices,ids,paints,lamps,structure,glazing};
    uint cell=group+job.job.y;
    uint3 size=job.grid.xyz;
    bool floorPass=job.job.x==1;
    float3 position;
    float outer=job.radii.w;
    if(floorPass){
        uint row=job.output.y;
        float2 xz=2.f*outer*((float2(cell%row,cell/row)+.5f)/row-.5f);
        float r=length(xz);
        float h=r<job.radii.x?job.heights.x:r<job.radii.y?job.heights.y:r<job.radii.z?job.heights.z:job.heights.w;
        position=float3(xz.x,h+.019f,xz.y);
    }else{
        uint3 grid=uint3(cell%size.x,(cell/size.x)%size.y,cell/(size.x*size.y));
        position=(float3(grid)+.5f)/float3(size)*float3(2*outer,8.4f,2*outer)-float3(outer,0,outer);
    }
    uint lobes=floorPass?1:6;
    uint stride=size.x*size.y*size.z;
    if(length(position.xz)>outer+.14f){
        if(!lane)for(uint i=0;i<lobes;i++)dest[cell+i*stride]=uchar4(0,0,0,255);
        return;
    }
    position+=job.centre.xyz;
    uint seed=hash32(cell*lanes+lane);
    uint rays=job.job.z;
    float start=float(hash32(cell)>>8u)/16777216.f;
    float4 bins[6]={};
    for(uint i=lane;i<rays;i+=lanes) {
        float v=(float(i)+.5f)/float(rays);
        float y=floorPass?sqrt(v):2.f*v-1.f;
        float r=sqrt(max(0.f,1-y*y));
        float a=2*pi*fract(start+.618033989f*float(i));
        float3 dir=float3(r*cos(a),y,r*sin(a));
        float open=1;
        float3 colour=trace(room,job,position,dir,seed,open);
        float4 value=float4(min(colour,2.5f),open);
        if(floorPass)bins[0]+=value;
        else for(uint k=0;k<3;k++){
            bins[2*k+(dir[k]<0.f)]+=abs(dir[k])*value;
        }
    }
    threadgroup float4 reduction[6*lanes];
    for(uint k=0;k<lobes;k++)reduction[k*lanes+lane]=bins[k];
    for(uint s=lanes/2;s>0;s/=2) {
        threadgroup_barrier(mem_flags::mem_threadgroup);
        if(lane<s)for(uint k=0;k<lobes;k++)reduction[k*lanes+lane]+=reduction[k*lanes+lane+s];
    }
    if(!lane)for(uint k=0;k<lobes;k++){
        dest[k*stride+cell]=store(reduction[k*lanes]*(floorPass?1.f:4.f)/float(rays),.8f);
    }
}

// Parallax-corrected lookup uses the same probe locations in the runtime.
kernel void panorama(INPUTS,uint index [[thread_position_in_grid]]) {
    Room room={vertices,ids,paints,lamps,structure,glazing};
    uint w=job.job.w,h=w/2;
    uint cell=index+job.job.y;
    if(cell>=w*h*job.output.x)return;
    uint layer=cell/(w*h);
    bool inner=layer>=12u;
    float azimuth=2*pi*(inner?(float(layer-12u)+.5f)/6.f:float(layer)/12.f);
    float radius=inner?3.08f:6.78f;
    float3 origin=job.centre.xyz+float3(radius*sin(azimuth),inner?3.19f:3.76f,radius*cos(azimuth));
    float3 sum=0;
    uint seed=hash32(cell);
    for(uint i=0;i<job.job.z;i++){
        float a=2*pi*(float(cell%w)+rand01(seed))/float(w);
        float b=pi*((float((cell/w)%h)+rand01(seed))/float(h)-.5f);
        float3 d=float3(sin(a)*cos(b),sin(b),cos(a)*cos(b));
        float open;
        sum+=trace(room,job,origin,d,seed,open);
    }
    dest[cell]=store(float4(sum/float(job.job.z),1.f),4.f);
}
