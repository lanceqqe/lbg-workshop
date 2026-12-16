// Mutate Vite responses only inside a fresh diagnostic page. The deployed
// renderer has no flags for bypassing exposures, shadows, or reflections.
// Refuse a study if a changed shader no longer contains its control point.
export async function isolateOptics(page,mode){
 const edits=new Map(),seen=new Set(),failures=[];
 function patch(module,source,target){
   if(!edits.has(module))edits.set(module,[]);
   edits.get(module).push([source,target]);
 }
 const film=(a,b)=>patch('film',a,b);
 const all=['normal','solar','direct','ambient','air','halation','no-bloom','no-air','no-grain',
   'no-drop','separate-shadows','no-history','pmrem','probes','all-mirrors','no-rims','clean','no-transport'];
 if(!all.includes(mode))throw Error('Unknown study '+mode);
 if(['solar','direct','ambient','no-air'].includes(mode))film('vec4 vapour=resolveDepth(atmosphere,d,.042,thin);','vec4 vapour=vec4(0.);');
 if(['solar','direct','ambient','air','no-bloom'].includes(mode))film('vec4 light = texture2D(halation,tex);','vec4 light=vec4(0.);');
 if(['solar','direct'].includes(mode))film('vec4 indirectLight=resolveDepth(indirect,d,.008,vec4(0.,0.,0.,1.));','vec4 indirectLight=vec4(0.,0.,0.,1.);');
 if(mode==='air')film('c*=exp(-vapour.a*path);','c=vec3(0.);');
 if(mode==='halation')film('c+=vapour.rgb*path+light.rgb*vec3(.104,.09,.077)*mix(.13,1.,path);','c=light.rgb*vec3(.104,.09,.077)*mix(.13,1.,path);');
 if(mode==='no-grain')patch('temporal','gl_FragColor.rgb+=(dither-.5)/255.;','');
 if(mode==='no-history')patch('temporal','uniforms.retention.value = index ? Math.min(.936, index / (index + 1)) : 0;','uniforms.retention.value=0;');
 if(['pmrem','probes','direct','solar','ambient'].includes(mode))
   patch('water','u.waterActive.value.setComponent(c.i, exposure);','u.waterActive.value.setComponent(c.i,0);');
 if(mode==='no-drop')patch('sight-glass','*drops.z*glintDrop;','*drops.z*0.;');
 if(mode==='separate-shadows')patch('auxiliary','if (useProxies && wide.length) {','if (false) {');
 if(mode==='pmrem'){
   patch('baked-light','if(clarity>0.)local=mix(local,reflectedRoom(roomPos,ray,rough),clarity);','local=vec3(0.);');
   patch('baked-light','radiance=mix(radiance,spec,bakedWeight);','radiance=radiance;');
   patch('baked-light','clearcoatRadiance=mix(clearcoatRadiance,.62*clearcoatRadiance+local*sky*2.34,bakedWeight);','');
   patch('transmission','uniforms.localAvailable.value = !!map;','uniforms.localAvailable.value=false;');
 }
 if(mode==='all-mirrors')patch('auxiliary','(radius > .39 || wheel) && !node.material.isShaderMaterial','!node.material.isShaderMaterial');
 if(mode==='no-rims')patch('auxiliary','(radius > .39 || wheel) && !node.material.isShaderMaterial','(radius > .39 && !wheel) && !node.material.isShaderMaterial');
 if(mode==='clean')patch('metal','float nick=smoothstep(.42,.79,chip+.19*oxideField.r);',
   'float nick=0.;polish=0.;patina=0.;grease=0.;dust=0.;cavity=0.;');
 for(const [key,pairs] of edits){
   await page.route('**/src/'+(key==='metal'||key==='sight-glass'?'workshop':'render')+'/'+key+'.ts*',async route=>{
     const response=await route.fetch(),source=await response.text();
     let body=source;
     for(const [from,to] of pairs){
       if(!body.includes(from))failures.push([key,from]);
       body=body.replace(from,to);
     }
     seen.add(key);
     await route.fulfill({response,body});
   });
 }
 return ()=>{
   for(const k of edits.keys())if(!seen.has(k))failures.push([k,'not loaded']);
   if(failures.length)throw Error('Optical control missing '+JSON.stringify(failures));
 };
}
