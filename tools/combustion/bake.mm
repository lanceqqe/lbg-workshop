// Optional offline authoring step. The website has no Metal dependency.
#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <stdexcept>
#include <utility>

using Texture=id<MTLTexture>;
using Pipeline=id<MTLComputePipelineState>;
struct Step { float dt,time,dx; uint32_t n; };
struct Lobe { float x,y,z,r,vx,vy,vz,heat; };

static void bake(NSString *source,const char *file,int resolution,NSString* burner) {
    auto gpu=MTLCreateSystemDefaultDevice();
    if(!gpu)throw std::runtime_error("A Metal device is required to rebake the flow.");
    auto queue=[gpu newCommandQueue];
    NSError *error=nil;
    auto code=[NSString stringWithContentsOfFile:source encoding:NSUTF8StringEncoding error:&error];
    if(!code)throw std::runtime_error(error.localizedDescription.UTF8String);
    const bool oil=burner!=nil;
    if(oil){
        NSString *extra=[NSString stringWithContentsOfFile:burner encoding:NSUTF8StringEncoding error:&error];
        if(!extra)throw std::runtime_error(error.localizedDescription.UTF8String);
        code=[code stringByAppendingString:extra];
    }
    auto library=[gpu newLibraryWithSource:code options:nil error:&error];
    if(!library)throw std::runtime_error(error.localizedDescription.UTF8String);
    auto pipeline=[&](NSString *name){
        NSError *error=nil;
        auto state=[gpu newComputePipelineStateWithFunction:[library newFunctionWithName:name] error:&error];
        if(!state)throw std::runtime_error(error.localizedDescription.UTF8String);
        return state;
    };
    auto seed=pipeline(oil?@"oilSeed":@"seed"),forward=pipeline(oil?@"oilAdvect":@"forward"),derivatives=pipeline(@"derivatives");
    auto jacobi=pipeline(@"jacobi"),correct=pipeline(oil?@"oilCorrect":@"correct"),expose=pipeline(oil?@"oilExpose":@"expose");
    const unsigned n=oil?42:56,frames=oil?84:48;
    const unsigned size=static_cast<unsigned>(resolution);
    auto volume=[&](MTLPixelFormat pixel){
        MTLTextureDescriptor *desc=[MTLTextureDescriptor new];
        desc.textureType=MTLTextureType3D;
        desc.pixelFormat=pixel;
        desc.width=desc.depth=size;desc.height=oil?size*2:size;
        desc.storageMode=MTLStorageModePrivate;
        desc.usage=MTLTextureUsageShaderRead|MTLTextureUsageShaderWrite;
        auto texture=[gpu newTextureWithDescriptor:desc];
        if(!texture)throw std::runtime_error("Insufficient memory for the simulation grid.");
        return texture;
    };
    auto v=volume(MTLPixelFormatRGBA16Float),v0=volume(MTLPixelFormatRGBA16Float),w=volume(MTLPixelFormatRGBA16Float);
    auto gas=volume(MTLPixelFormatRG16Float),gas0=volume(MTLPixelFormatRG16Float),d=volume(MTLPixelFormatRG16Float);
    auto curl=volume(MTLPixelFormatRGBA16Float),p=volume(MTLPixelFormatR16Float),p0=volume(MTLPixelFormatR16Float);
    auto result=[gpu newBufferWithLength:4*n*n*n options:MTLResourceStorageModeShared];
    if(!result)throw std::runtime_error("Could not create volume readback.");
    std::ofstream out(file,std::ios::binary);
    out.exceptions(std::ofstream::failbit|std::ofstream::badbit);
    std::array<Lobe,30> lobes{};
    uint32_t state=97483;
    auto random=[&](){return float((state=1664525*state+1013904223)>>8)/float(1u<<24);};
    lobes[0]={.0f,-.145f,.0f,.42f,.06f,.51f,.11f,1.15f};
    for(int i=1;i<30;i++){
        float y=(i-.5f)/14.5f-1.f,angle=i*2.399963f+.39f*random(),xz=sqrtf(1-y*y);
        float x=xz*cosf(angle),z=xz*sinf(angle);
        float a=.29f+.162f*random(),speed=.35f+random()*.84f;
        lobes[i]={x*a,y*a-.16f,z*a,.132f+.15f*random(),
            x*speed,y*speed+.26f,z*speed,.5f+random()*.72f};
    }
    const int stride=oil?6:std::max(2,resolution/56);
    const int warmup=oil?210:0;
    const int count=frames*stride;
    Step step{oil?1.f/(36.f*stride):1.45f/count,0,2.f/size,size};
    for(int k=0;k<=count+warmup;k++)@autoreleasepool{
        auto command=[queue commandBuffer];
        auto pass=[command computeCommandEncoder];
        auto run=[&](Pipeline state,std::initializer_list<Texture> fields){
            [pass setComputePipelineState:state];
            [pass setBytes:&step length:sizeof(step) atIndex:0];
            unsigned slot=0;
            for(auto field:fields)[pass setTexture:field atIndex:slot++];
            [pass dispatchThreads:MTLSizeMake(step.n,oil?2*step.n:step.n,step.n) threadsPerThreadgroup:MTLSizeMake(8,4,4)];
        };
        step.time=step.dt*k;
        if(k==0){
            [pass setBytes:lobes.data() length:sizeof(lobes) atIndex:1];
            run(seed,{v,gas,p});
        }else{
            run(forward,{v,gas,w,d});
            run(derivatives,{w,curl});
            for(int i=0;i<(k<=3?56:14);i++){
                run(jacobi,{p,curl,p0});
                std::swap(p,p0);
            }
            run(correct,{v,gas,w,d,p,curl,v0,gas0});
            std::swap(v,v0);std::swap(gas,gas0);
        }
        bool capture=k>warmup&&k%stride==0;
        if(capture){
            [pass setBuffer:result offset:0 atIndex:1];
            step.n=n;run(expose,{gas});step.n=size;
        }
        [pass endEncoding];
        [command commit];
        [command waitUntilCompleted];
        if(command.status!=MTLCommandBufferStatusCompleted)throw std::runtime_error(command.error.localizedDescription.UTF8String);
        if(capture){
            out.write(reinterpret_cast<const char*>(result.contents),result.length);
            if(((k-warmup)/stride)%8==0)fprintf(stderr,"%d / %u frames\n",(k-warmup)/stride,frames);
        }
    }
}

int main(int argc,const char** argv){
    if(argc!=4&&argc!=5)return 2;
    @autoreleasepool{
        try {bake(@(argv[1]),argv[2],std::stoi(argv[3]),argc==5?@(argv[4]):nil);}
        catch(const std::exception& e){fprintf(stderr,"%s\n",e.what());return 1;}
    }
}
