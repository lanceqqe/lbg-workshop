// Inject into an isolated Playwright page. Each frame includes its mirror,
// shadow, opaque, transmissive and screen passes. A WEBGL_multi_draw batch
// counts as one API call and the sum of all the triangles it submits.
export function observeRendering({allowQueries=false,budget=false}={}){

   const source=requestAnimationFrame.bind(window);
   let draws=0,tri=0,links=0,last,gl,ext;
   const proto=WebGL2RenderingContext.prototype;
   for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
     const draw=proto[name],i=name.includes('Elements')?1:2,instanced=name.endsWith('Instanced');
     proto[name]=function(...args){
       gl=this; draws++;
       if(args[0]===this.TRIANGLES)tri+=args[i]/3*(instanced?args.at(-1):1);
       return draw.apply(this,args);
     }
   }
   // Count a multi-draw as a single submission, but all its indexed triangles.
   const extensions=new WeakSet(),extension=proto.getExtension;
   let multi=0,members=0;
   proto.getExtension=function(name){
     const api=extension.call(this,name);
     if(name==='WEBGL_multi_draw'&&api&&!extensions.has(api)){
       extensions.add(api);
       for(const method of ['multiDrawElementsWEBGL','multiDrawArraysWEBGL']){
         const draw=api[method],elements=method.includes('Elements');
         api[method]=(...args)=>{
           const n=args.at(-1),counts=args[elements?1:3],offset=args[elements?2:4];
           draws++;multi++;members+=n;gl=this;
           if(args[0]===this.TRIANGLES){
             let indices=0;
             for(let i=0;i<n;i++)indices+=counts[offset+i];
             tri+=indices/3;
           }
           return draw.apply(api,args);
         };
       }
     }
     return api;
   };
   if(budget){
     window.samples=[];
     function frame(t){
       if(last&&draws)window.samples.push([t-last,draws,Math.round(tri),t]);
       last=t;
       draws=tri=0;
       source(frame);
     }
     source(frame);
     return;
   }
   const link=proto.linkProgram;
   proto.linkProgram=function(p){links++;return link.call(this,p)};
   const gpu=[];
   window.record={frames:[],gpu:[],ready:0,linked:0};
   const rec=window.record;
   window.requestAnimationFrame=cb=>source(t=>{
     const before=draws,count=tri,bulk=multi,items=members;
     let q;
     if(allowQueries && gl && ext===undefined)ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
     if(allowQueries && ext && rec.sampling && rec.render===cb && rec.frames.length%8===0 && !gpu.length){
       q=gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
     }
     const start=performance.now();
     try{return cb(t)}
     finally{
       const end=performance.now();
       if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);gpu.push({q,live:draws>before});}
       if(draws>before && gl.canvas.isConnected && gl.canvas.closest('#screen')){
         if(!rec.ready){rec.ready=end;rec.linked=links} rec.render=cb
         if(rec.sampling&&last&&t>last)rec.frames.push([t-last,end-start,draws-before,Math.round(tri-count),links,multi-bulk,members-items]);
         last=t;
         if(ext && gpu.length && gl.getQueryParameter(gpu[0].q,gl.QUERY_RESULT_AVAILABLE)){
           const next=gpu.shift();
           if(next.live&&!gl.getParameter(ext.GPU_DISJOINT_EXT))rec.gpu.push(gl.getQueryParameter(next.q,gl.QUERY_RESULT)/1e6);
           gl.deleteQuery(next.q);
         }
       }
     }
   });
}
