// Offline Apple Metal ray-tracing driver. This executable and the acceleration
// structure only exist while baking. The browser only needs the packed maps.
#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include <array>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <stdexcept>
#include <string>

struct Capture {
    uint32_t magic,triangles,materials,lights,width,height,pad[2];
    float radii[4],heights[4],centre[4];
};
struct Dispatch {
    uint32_t nx,ny,nz,lights,mode,start,samples,width,views,floorSize,depth,pad;
    float radii[4],heights[4],centre[4];
};

static void finish(id<MTLCommandBuffer> commands) {
    [commands commit];
    [commands waitUntilCompleted];
    if(commands.status!=MTLCommandBufferStatusCompleted)
        throw std::runtime_error(commands.error.localizedDescription.UTF8String);
}

static void run(const char *source,const char *library,const char *result,bool preview) {
    auto begin=std::chrono::steady_clock::now();
    id<MTLDevice> gpu=MTLCreateSystemDefaultDevice();
    if(!gpu || !gpu.supportsRaytracing)throw std::runtime_error("Metal hardware ray tracing is required for the bake.");
    id<MTLCommandQueue> queue=[gpu newCommandQueue];
    NSData *file=[NSData dataWithContentsOfFile:@(source)];
    if(file.length<sizeof(Capture))throw std::runtime_error("Missing or short room snapshot.");
    const Capture& input=*static_cast<const Capture*>(file.bytes);
    const size_t total=sizeof(Capture)+input.triangles*52ull+
        input.materials*32ull+input.lights*48ull+input.width*input.height*4ull;
    if(input.magic!=0x4c424732||file.length!=total)throw std::runtime_error("Invalid snapshot size.");
    printf("Metal RT on %s, %u triangles, %u emitters\n",gpu.name.UTF8String,input.triangles,input.lights);
    auto cursor=static_cast<const uint8_t*>(file.bytes)+sizeof(Capture);
    auto buffer=[&](size_t size){
        id<MTLBuffer> data=[gpu newBufferWithBytes:cursor length:size options:MTLResourceStorageModeShared];
        cursor+=size;
        return data;
    };
    id<MTLBuffer> positions=buffer(3*16*input.triangles);
    id<MTLBuffer> indices=buffer(4*input.triangles);
    id<MTLBuffer> paint=buffer(32*input.materials);
    id<MTLBuffer> lamps=buffer(48*input.lights);
    MTLTextureDescriptor *tex=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatRGBA8Unorm_sRGB
        width:input.width height:input.height mipmapped:NO];
    tex.storageMode=MTLStorageModeShared;
    id<MTLTexture> window=[gpu newTextureWithDescriptor:tex];
    [window replaceRegion:MTLRegionMake2D(0,0,input.width,input.height) mipmapLevel:0 withBytes:cursor bytesPerRow:4*input.width];

    auto triangles=[MTLAccelerationStructureTriangleGeometryDescriptor descriptor];
    triangles.triangleCount=input.triangles;
    triangles.vertexBuffer=positions;
    triangles.vertexFormat=MTLAttributeFormatFloat3;
    triangles.vertexStride=16;
    triangles.opaque=YES;
    auto model=[MTLPrimitiveAccelerationStructureDescriptor descriptor];
    model.geometryDescriptors=@[triangles];
    MTLAccelerationStructureSizes sizes=[gpu accelerationStructureSizesWithDescriptor:model];
    id<MTLAccelerationStructure> tree=[gpu newAccelerationStructureWithSize:sizes.accelerationStructureSize];
    @autoreleasepool {
        id<MTLBuffer> scratch=[gpu newBufferWithLength:sizes.buildScratchBufferSize options:MTLResourceStorageModePrivate];
        auto build=[queue commandBuffer];
        auto pass=[build accelerationStructureCommandEncoder];
        [pass buildAccelerationStructure:tree descriptor:model scratchBuffer:scratch scratchBufferOffset:0];
        [pass endEncoding];
        finish(build);
    }
    NSError *error=nil;
    NSString *kernels=[NSString stringWithContentsOfFile:@(library) encoding:NSUTF8StringEncoding error:&error];
    if(!kernels)throw std::runtime_error(error.localizedDescription.UTF8String);
    MTLCompileOptions *options=[MTLCompileOptions new];
    options.languageVersion=MTLLanguageVersion3_1;
    id<MTLLibrary> lib=[gpu newLibraryWithSource:kernels options:options error:&error];
    if(!lib)throw std::runtime_error(error.localizedDescription.UTF8String);
    std::ofstream out(result,std::ios::binary);
    out.exceptions(std::ofstream::failbit|std::ofstream::badbit);
    Dispatch data={};
    memcpy(data.radii,input.radii,48);
    data.nx=data.nz=preview?40:76;
    data.ny=preview?14:26;
    data.views=18; // twelve on the landing, six between the engine and the benches
    data.lights=input.lights;
    data.width=preview?192:768;
    data.floorSize=preview?192:1536;
    data.depth=preview?3:5;
    const uint32_t header[]={0x4c475431,data.nx,data.ny,data.nz,data.views,data.width,data.floorSize,data.depth};
    out.write(reinterpret_cast<const char*>(header),sizeof(header));
    const uint32_t points[]={data.nx*data.ny*data.nz,data.floorSize*data.floorSize,data.width*data.width/2*data.views};
    const uint32_t samples[]={preview?256u:8192u,preview?64u:2048u,preview?4u:128u};
    const char* labels[]={"Irradiance","Terraces","Reflections"};
    for(uint32_t mode=0;mode<3;mode++)@autoreleasepool{
        NSString *name=mode==2?@"panorama":@"integrate";
        id<MTLFunction> function=[lib newFunctionWithName:name];
        if(!function)throw std::runtime_error("Missing Metal kernel.");
        id<MTLComputePipelineState> pipeline=[gpu newComputePipelineStateWithFunction:function error:&error];
        if(!pipeline)throw std::runtime_error(error.localizedDescription.UTF8String);
        data.mode=mode;
        data.samples=samples[mode];
        uint32_t count=points[mode];
        NSUInteger bytes=count*4*(mode==0?6:1);
        id<MTLBuffer> output=[gpu newBufferWithLength:bytes options:MTLResourceStorageModeShared];
        memset(output.contents,0,bytes);
        uint32_t batch=mode==2?16384:mode==1?2048:512;
        printf("%s: %u locations, %u samples, %u path segments\n",labels[mode],count,data.samples,data.depth);
        double time=0;
        for(data.start=0;data.start<count;data.start+=batch)@autoreleasepool{
            auto commands=[queue commandBuffer];
            auto pass=[commands computeCommandEncoder];
            [pass setComputePipelineState:pipeline];
            [pass setAccelerationStructure:tree atBufferIndex:0];
            [pass setBuffer:positions offset:0 atIndex:1];
            [pass setBuffer:indices offset:0 atIndex:2];
            [pass setBuffer:paint offset:0 atIndex:3];
            [pass setBuffer:lamps offset:0 atIndex:4];
            [pass setBytes:&data length:sizeof(data) atIndex:5];
            [pass setBuffer:output offset:0 atIndex:6];
            [pass setTexture:window atIndex:0];
            NSUInteger groups=std::min(batch,count-data.start);
            if(mode==2)groups=(groups+63)/64;
            [pass dispatchThreadgroups:MTLSizeMake(groups,1,1) threadsPerThreadgroup:MTLSizeMake(64,1,1)];
            [pass endEncoding];
            finish(commands);
            time+=commands.GPUEndTime-commands.GPUStartTime;
            if(data.start%(batch*64)==0)printf("  %u/%u, %.2f GPU seconds\n",std::min(count,data.start+batch),count,time);
        }
        const uint8_t *packed=static_cast<const uint8_t*>(output.contents);
        double rgb=0,open=0;
        size_t clipped=0;
        for(size_t k=0;k<bytes;k+=4){
            for(int j=0;j<3;j++){rgb+=packed[k+j];clipped+=packed[k+j]==255;}
            open+=packed[k+3];
        }
        printf("  %.2f GPU seconds. Mean RGB code %.3f, openness %.3f, saturated %.4f%%\n",time,
            rgb/(bytes*.75),open/(bytes*.25*255),100*clipped/(bytes*.75));
        if(rgb==0)throw std::runtime_error("Unlit bake.");
        out.write(static_cast<const char*>(output.contents),bytes);
    }
    printf("Completed in %.2f s\n",std::chrono::duration<double>(std::chrono::steady_clock::now()-begin).count());
}

int main(int argc,char** argv){
    setbuf(stdout,nullptr);
    if(argc!=5){fprintf(stderr,"Usage: bake snapshot transport.metal output [preview|full]\n");return 2;}
    @autoreleasepool {
        try {run(argv[1],argv[2],argv[3],std::string(argv[4])=="preview");}
        catch(const std::exception& e){fprintf(stderr,"Bake failed: %s\n",e.what());return 1;}
    }
    return 0;
}
