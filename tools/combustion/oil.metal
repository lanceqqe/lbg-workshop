// The oil plume shares the pressure and curl kernels of the rising cloud.
// Here the grid is twice as tall, fixed to the bearing, and continually fed.
// Two tracers carry the rich core and the longer-lived combustion products.
float3 oilCoord(uint3 i,constant Step& s){return volumeCoord(i,s)*float3(1.,.5,1.);}
float3 oilWorld(float3 q){return q*float3(1.,2.,1.)-float3(.5,0.,.5);}
float3 speed(float3 v){return v*float3(1.,.5,1.);}
kernel void oilSeed(uint3 i [[thread_position_in_grid]],constant Step& s [[buffer(0)]],
                    Target v [[texture(0)]],Target gas [[texture(1)]],Target pressure [[texture(2)]]) {
    float3 p=oilWorld(oilCoord(i,s));
    float3 u=.12*eddy(p*8.)+.076*eddy(p*19.);
    u.y+=.22+.48*exp(-24.*dot(p.xz,p.xz));
    v.write(half4(half3(u),0),i);
    gas.write(half4(0),i);
    pressure.write(half4(0),i);
}
kernel void oilAdvect(uint3 i [[thread_position_in_grid]],constant Step& s [[buffer(0)]],
                      Volume velocity [[texture(0)]],Volume gas [[texture(1)]],
                      Target advected [[texture(2)]],Target transported [[texture(3)]]){
    float3 q=oilCoord(i,s),p=oilWorld(q);
    float3 v=speed(float3(velocity.read(i).xyz));
    float3 back=q-s.dt*speed(at(velocity,q-.5*s.dt*v).xyz);
    float3 u=at(velocity,back).xyz;
    float2 d=at(gas,back).xy;
    float t=s.time;
    float3 phase=float3(.42*t,-1.47*t,.25*t);
    float3 roll=eddy(p*11.+phase*6.3);
    float3 ripple=eddy(p*35.+phase*24.);
    float3 wind=float3(.23*cos(6.1*t)-.075,.113,.17*sin(t*3.8));
    u+=s.dt*(wind-.65*u+1.13*roll+.69*ripple);
    u.y+=s.dt*(13.17*d.x+2.07*d.y);
    // Non-axisymmetric streams of different strengths at the foot.
    float r=length(p.xz*float2(.81,1.27));
    float feed=(1.-smoothstep(.06,.23,r))*(1.-smoothstep(.055,.15,p.y));
    float3 push=float3(.32*roll.x,.72+.2*cos(t*24.)+.36*roll.y,.29*roll.z);
    u=mix(u,push,feed*.27);
    u.y=max(u.y,.0-float(i.y)*.11);
    u*=1.-.25*smoothstep(.39,.5,max(abs(p.x),abs(p.z)));
    advected.write(half4(half3(u),0),i);
    transported.write(half4(half2(d),0,0),i);
}
kernel void oilCorrect(uint3 i [[thread_position_in_grid]],constant Step& s [[buffer(0)]],
                       Volume velocity [[texture(0)]],Volume gas [[texture(1)]],
                       Volume advected [[texture(2)]],Volume transported [[texture(3)]],
                       Volume pressure [[texture(4)]],Volume curl [[texture(5)]],
                       Target next [[texture(6)]],Target mixture [[texture(7)]]){
    float3 grad=float3(pressure.read(i+X).x-pressure.read(i-X).x,
                       pressure.read(i+Y).x-pressure.read(i-Y).x,
                       pressure.read(i+Z).x-pressure.read(i-Z).x);
    float3 e=float3(spin(curl,i+X)-spin(curl,i-X),spin(curl,i+Y)-spin(curl,i-Y),spin(curl,i+Z)-spin(curl,i-Z));
    float3 u=float3(advected.read(i).xyz)-.5*grad;
    u+=s.dt*26.*cross(e/max(.0001,length(e)),float3(curl.read(i).xyz));
    next.write(half4(half3(u),0),i);
    float3 q=oilCoord(i,s),v=speed(float3(velocity.read(i).xyz));
    float3 back=q-s.dt*speed(at(velocity,q-.5*s.dt*v).xyz);
    float2 old=float2(gas.read(i).xy),d=float2(transported.read(i).xy);
    float2 reverse=at(transported,q+s.dt*speed(at(velocity,q+.5*s.dt*v).xyz)).xy;
    uint3 base=uint3(max(floor(back*float3(1.,2.,1.)*float(s.n)-.5),0.));
    float2 lo=d,hi=d;
    for(uint j=0;j<8;j++){
        float2 value=float2(gas.read(base+uint3(j&1,(j>>1)&1,j>>2)).xy);
        lo=min(lo,value); hi=max(hi,value);
    }
    d=clamp(d+.478*(old-reverse),lo,hi);
    float3 p=oilWorld(q);
    float t=s.time;
    d.x=max(0.,d.x-s.dt*(.44+.58*d.x+.42*(1.-smoothstep(.02,.31,d.x))));
    d.y*=1.-s.dt*1.85;
    if(p.y<.13){
        float3 w=eddy(p*23.+float3(-t,4.*t,1.2*t))*.019;
        float3 location=p+w;
        float column=0.;
        for(uint j=0;j<5;j++){
            float b=float(j)*3.91;
            float2 c=float2(.078*(float(j)-2.)+.019*sin(3.6*t+b),.046*cos(8.*t+b));
            float2 delta=(location.xz-c)/float2(.073,.085);
            float spot=1.-smoothstep(.16,1.49,dot(delta,delta));
            float strength=.68+.23*sin(b+13.1*t)+.24*cos(21.*t-b)+.21*sin(31.*t+.67*b);
            column=max(column,spot*strength);
        }
        float load=column*(1.-smoothstep(.038,.116,location.y))*smoothstep(.0,.025,p.y);
        d=max(d,float2(load,sqrt(load)));
    }
    mixture.write(half4(half2(d),0,0),i);
}
kernel void oilExpose(uint3 i [[thread_position_in_grid]],constant Step& s [[buffer(0)]],
                      Volume gas [[texture(0)]],device uchar2* result [[buffer(1)]]){
    float3 q=oilCoord(i,s);
    float2 density=0.;
    for(uint j=0;j<8;j++){
        float3 dir=float3(j&1,(j>>1)&1,j>>2)*2.-1.;
        density+=at(gas,q+dir*float3(.25,.125,.25)/float(s.n)).xy*.125;
    }
    float r=max(abs(q.x-.5),abs(q.z-.5));
    density*=(1.-smoothstep(.40,.487,r))*(1.-smoothstep(.83,.986,q.y));
    result[i.x+s.n*(i.y+s.n*2*i.z)]=uchar2(round(saturate(density*float2(.86,1.35)-float2(0.,.034))*float2(127.,31.)));
}
