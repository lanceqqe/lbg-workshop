// Offline, dimensionless smoke motion in the expanding reference frame of a puff.
// Density and mixture are transported together. RGB light is evaluated by WebGL.
#include <metal_stdlib>
using namespace metal;
using Volume = texture3d<half,access::sample>;
using Target = texture3d<half,access::write>;
constexpr sampler trilinear(coord::normalized, address::clamp_to_zero, filter::linear);
struct Step { float dt, time, dx; uint n; };
struct Lobe { float4 centre, motion; };
float4 at(Volume v,float3 q){ return float4(v.sample(trilinear,q)); }
float3 volumeCoord(uint3 i,constant Step& s){ return (float3(i)+.5)/float(s.n); }

float3 eddy(float3 p) {
    return sin(p.yzx+float3(4.2,2.7,.87))*cos(p.zxy+float3(.21,1.36,2.15))
          +cos(p.zxy+float3(3.85,1.55,.57))*sin(p.yzx+float3(.43,.92,3.71));
}
kernel void seed(uint3 i [[thread_position_in_grid]],
                 constant Step& s [[buffer(0)]],constant Lobe* lobes [[buffer(1)]],
                 Target velocity [[texture(0)]],Target gas [[texture(1)]],Target pressure [[texture(2)]]) {
    float3 p=volumeCoord(i,s)*2.-1.;
    float3 a=eddy(p*5.3),b=eddy(p*11.6),c=eddy(p*23.4);
    float3 q=p+.049*a+.023*b+.013*c+.006*eddy(p*49.);
    float mass=0.,heat=0.,weight=0.;
    float3 v=0.;
    for(int j=0;j<30;j++){
        float4 l=lobes[j].centre,m=lobes[j].motion;
        float3 offset=(q-l.xyz)/l.w;
        float r2=dot(offset,offset);
        float w=exp(-.96*r2);
        float d=1.-smoothstep(.45,1.25,r2);
        mass=max(mass,d);
        heat=max(heat,m.w*d);
        weight+=w;
        v+=w*m.xyz;
    }
    v/=max(.19,weight);
    // A rising centre, a band of returning fluid outside, and a tilted shear.
    float rr=length(p.xz);
    v.y+=.55*exp(-8.*rr*rr)-.24;
    v+=float3(-p.z,.0,p.x)*.48;
    v+=.24*a+.14*b+.081*c+.049*eddy(p*61.);
    v*=1.-smoothstep(.69,1.,max(abs(p.x),max(abs(p.y),abs(p.z))));
    heat*=clamp(.9+.25*a.x+.24*b.z+.125*c.y,.17,1.33);
    velocity.write(half4(half3(v),0),i);
    gas.write(half4(mass,heat,0.,0.),i);
    pressure.write(half4(0),i);
}
kernel void forward(uint3 i [[thread_position_in_grid]],constant Step& s [[buffer(0)]],
                    Volume velocity [[texture(0)]],Volume gas [[texture(1)]],
                    Target advected [[texture(2)]],Target transported [[texture(3)]]) {
    float3 q=volumeCoord(i,s),v=float3(velocity.read(i).xyz);
    float3 back=q-.5*s.dt*at(velocity,q-.25*s.dt*v).xyz;
    float3 u=at(velocity,back).xyz;
    float3 p=2.*q-1.;
    float2 d=at(gas,back).xy;
    // The domain travels up with the plume.
    u.y+=s.dt*(1.41*d.y+.38*d.x-1.05);
    u*=1.-s.dt*.38;
    u*=1.-.46*smoothstep(.82,1.,max(abs(p.x),max(abs(p.y),abs(p.z))));
    advected.write(half4(half3(u),0),i);
    transported.write(half4(half2(d),0,0),i);
}
constant uint3 X(1,0,0),Y(0,1,0),Z(0,0,1);
kernel void derivatives(uint3 i [[thread_position_in_grid]],constant Step& s [[buffer(0)]],
                        Volume field [[texture(0)]],Target result [[texture(1)]]) {
    float3 x=float3(field.read(i+X).xyz-field.read(i-X).xyz);
    float3 y=float3(field.read(i+Y).xyz-field.read(i-Y).xyz);
    float3 z=float3(field.read(i+Z).xyz-field.read(i-Z).xyz);
    float3 curl=float3(y.z-z.y,z.x-x.z,x.y-y.x);
    result.write(half4(half3(.5*curl),half(.5*(x.x+y.y+z.z))),i);
}
kernel void jacobi(uint3 i [[thread_position_in_grid]],Volume source [[texture(0)]],
                   Volume error [[texture(1)]],Target result [[texture(2)]]){
    float neighbours=float(source.read(i+X).r)+float(source.read(i-X).r)
                   +float(source.read(i+Y).r)+float(source.read(i-Y).r)
                   +float(source.read(i+Z).r)+float(source.read(i-Z).r);
    result.write(half4((neighbours-float(error.read(i).w))/6.),i);
}
float spin(Volume v,uint3 i){ return float(length(v.read(i).xyz)); }
kernel void correct(uint3 i [[thread_position_in_grid]],constant Step& s [[buffer(0)]],
                    Volume velocity [[texture(0)]],Volume gas [[texture(1)]],
                    Volume advected [[texture(2)]],Volume transported [[texture(3)]],
                    Volume pressure [[texture(4)]],Volume curl [[texture(5)]],
                    Target next [[texture(6)]],Target mixture [[texture(7)]]) {
    float3 grad=float3(pressure.read(i+X).x-pressure.read(i-X).x,
                       pressure.read(i+Y).x-pressure.read(i-Y).x,
                       pressure.read(i+Z).x-pressure.read(i-Z).x);
    float3 e=float3(spin(curl,i+X)-spin(curl,i-X),spin(curl,i+Y)-spin(curl,i-Y),spin(curl,i+Z)-spin(curl,i-Z));
    float3 v=float3(advected.read(i).xyz)-.5*grad;
    v+=s.dt*18.*cross(e/max(.0001,length(e)),float3(curl.read(i).xyz));
    next.write(half4(half3(v),0),i);
    // The reverse advection error restores thin curls. Clamp the correction
    // to the donor cell neighbourhood to avoid ringing in the clear air.
    float3 q=volumeCoord(i,s),u=float3(velocity.read(i).xyz);
    float3 back=q-.5*s.dt*at(velocity,q-.25*s.dt*u).xyz;
    float2 old=float2(gas.read(i).xy),d=float2(transported.read(i).xy);
    float2 reverse=at(transported,q+.5*s.dt*at(velocity,q+.25*s.dt*u).xyz).xy;
    uint3 base=uint3(max(floor(back*float(s.n)-.5),0.));
    float2 lo=d,hi=d;
    for(uint j=0;j<8;j++){
        float2 value=float2(gas.read(base+uint3(j&1,(j>>1)&1,j>>2)).xy);
        lo=min(lo,value); hi=max(hi,value);
    }
    d=clamp(d+.47*(old-reverse),lo,hi);
    // Fuel from the trailing stem mixes into the hot canopy in two waves.
    float3 p=q*2.-1.;
    float3 warp=eddy(p*15.+s.time*2.3)*.027+eddy(p*36.-s.time*3.4)*.014;
    float3 stem=(p+warp+float3(.043,.31,.058))*float3(1.,.72,1.);
    float plume=(1.-smoothstep(.09,.245,length(stem)))*(1.-smoothstep(.27,.78,s.time));
    d=max(d,plume*float2(1.,1.14+.31*cos(s.time*20.)));
    d.y*=1.-s.dt*(.11+.69*(1.-d.x));
    mixture.write(half4(half2(d),0,0),i);
}

kernel void expose(uint3 i [[thread_position_in_grid]],constant Step& s [[buffer(0)]],
                   Volume gas [[texture(0)]],device uchar4* result [[buffer(1)]]) {
    float3 q=volumeCoord(i,s);
    float2 d=0.;
    float dx=.25/float(s.n);
    for(uint j=0;j<8;j++){
        float3 dir=float3(j&1,(j>>1)&1,j>>2)*2.-1.;
        d+=at(gas,q+dir*dx).xy*.125;
    }
    d*=1.-smoothstep(.43,.49,max(abs(q.x-.5),max(abs(q.y-.5),abs(q.z-.5))));
    uint index=i.x+s.n*(i.y+s.n*i.z);
    if(d.x<.003){result[index]=uchar4(0);return;}
    // Integrate a broad sky and local in-scattering from hot neighbours.
    // The short paths through the skin matter more than distant bright knots.
    float sky=0.,glow=0.;
    for(uint j=0;j<16;j++){
        float h=(float(j)+.5)/8.-1.;
        float a=float(j)*2.3999632;
        float3 dir=float3(cos(a)*sqrt(1.-h*h),h,sin(a)*sqrt(1.-h*h));
        float through=1.,radiance=0.,dist=.003,step=.008;
        for(int k=0;k<11;k++){
            float2 tap=at(gas,q+dir*dist).xy;
            float transmit=exp(-13.*tap.x*step);
            radiance+=through*(1.-transmit)*smoothstep(.18,1.02,tap.y);
            through*=transmit;
            dist+=step;step*=1.29;
        }
        sky+=through*max(0.,h)*.25;
        glow+=radiance/16.;
    }
    float4 encoded=saturate(float4(sqrt(d.x),d.y*.76,sqrt(sky),sqrt(glow)));
    result[index]=uchar4(round(encoded*float4(127.,127.,31.,31.)));
}
