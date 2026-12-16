// Sweep both cycles of the double spindle. Measure contacts on the meshes
// used in the scene, including the deforming billet and the indexed blanks.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';

const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome'});
const env=process.env;
try{
  const page=await browser.newPage();
  await page.routeWebSocket('**/*',()=>{});
  await page.goto('http://127.0.0.1:5173/?graphics=off');
  const reports=await page.evaluate(async({roles,frames,cycle,full})=>{
    const {Group,Box3,Line3,Vector3,Matrix4}=await import('/node_modules/.vite/deps/three.js');
    const {MeshBVH}=await import('/node_modules/three-mesh-bvh/build/index.module.js');
    const {makeCentralMachine,makeDrive,makeBenchMechanism,buildCastings}=await import('/tools/model-qa.ts');
    const v=new Vector3(),line=new Line3(),matrix=new Matrix4(),end=new Vector3(),inverse=new Matrix4();
    // Permit contact only at a physical seat or a continuous wire joint.
    const mating=(a,b)=>{
      if(a.item?.name==='Lathe · brass shaving'&&b.label.startsWith('Lathe · swarf pan '))
        return Math.abs(v.y-.229)<.00001;
      if(a.item?.name==='Mint · ram'&&b.item?.name==='Mint · travelling blank')
        return Math.abs(v.y-.236)<.00001;
      if(a.item?.name==='Winder · feed'){
        const head=b.node.name==='Winder · continuous lead',tail=b.node.name==='Winder · winding';
        if(!head&&!tail)return false;
        end.set(0,head?-.5:.5,0).applyMatrix4(a.node.matrixWorld).applyMatrix4(inverse);
        return v.distanceTo(end)<.012;
      }
      return false;
    };
    // The cast bank and manifold are stationary mounting surfaces. Test
    // them against every moving part, not against the plinth they bolt to.
    const moving=/^Tower · (?!bank |twin manifold )|^Return · governor spindle$|^Gear ·|^Drive ·|^Flywheel$|^Hand control$|^Mint · (eccentric|connecting rod|ram|travelling blank|stacked blank|input pulley|crown pulley|endless belt)|^Winder · (mandrel|turret|feed|traverse)|^Mill · (heated|strip|lower|upper|conveyor)|^Printer · (upper|engraved|take-up|supply|feed roller|web)|^Lathe · (brass shaving|spindle centre|escapement|incoming|live|finished|drive dogs|cross slide)/;
    const dim=n=>Math.round(n*1000);
    const results=[];
    for(const id of roles){
      const parent=new Group();
      const pump=buildCastings(full,()=>id===10?makeCentralMachine(parent,false):id===0&&makeDrive(parent));
      const drive=pump?{setPhase:t=>pump(t*2*Math.PI/(id===10?.49:1.15))}:buildCastings(full,()=>makeBenchMechanism(parent,id,false));
      const rig=pump?parent.children[0]:parent.children.find(n=>n.userData.production);
      const entries=[],collisions={},pairs=[];
      parent.traverse(node=>{
        if(!node.isMesh||node.material.transparent)return;
        let item=null,name=node.name;
        const parents=[];
        for(let n=node;n&&n!==parent;n=n.parent){
          parents.push(n);
          if(!name&&n!==rig&&n.name)name=n.name;
          if(moving.test(n.name)){item=n;break}
        }
        const g=node.geometry;
        if(!g.boundingBox)g.computeBoundingBox();
        const size=g.boundingBox.getSize(v).toArray().map(dim).join('x');
        const label=item?.name||((name||g.type)+' '+node.material.color.getHexString()+' '+size);
        entries.push({g,node,item,label,parents,box:new Box3(),tree:null,dirty:true,version:-1});
      });
      for(const [i,a] of entries.entries())for(const b of entries.slice(i+1)){
        if(a.item===b.item)continue;
        pairs.push(a.item?[a,b]:[b,a]);
      }
      const tree=e=>{
        if(!e.tree){
          const {start,count}=e.g.drawRange;
          e.g.setDrawRange(0,Infinity);
          e.tree=new MeshBVH(e.g,{indirect:true});
          e.g.setDrawRange(start,count);
        }
        else if(e.dirty)e.tree.refit();
        e.dirty=false;
        return e.tree;
      };
      let tests=0;
      for(let f=0;f<=frames*(id===2?2:1);f++){
        if(f%30===0)await new Promise(r=>setTimeout(r,0));
        drive.setPhase(cycle+f/frames);
        parent.updateMatrixWorld(true);
        inverse.copy(rig.matrixWorld).invert();
        for(const e of entries){
          const {g,node,parents,box}=e;
          if(!g.drawRange.count||parents.some(n=>!n.visible)){box.makeEmpty();continue}
          if(e.version!==g.attributes.position.version){
            g.computeBoundingBox();
            e.version=g.attributes.position.version;
            e.dirty=true;
          }
          box.copy(g.boundingBox).applyMatrix4(node.matrixWorld);
        }
        const seen=new Set();
        for(const [a,b] of pairs){
          if(!a.box.intersectsBox(b.box))continue;
          const name=a.label+' / '+b.label;
          if(seen.has(name))continue;
          matrix.copy(a.node.matrixWorld).invert().multiply(b.node.matrixWorld);
          tests++;
          const hit=tree(a).bvhcast(tree(b),matrix,{intersectsTriangles:(ta,tb,ia,ib)=>{
            // bvhcast has already resolved both indices for indirect trees.
            if(3*ia>=a.g.drawRange.count||3*ib>=b.g.drawRange.count)return false;
            if(!ta.intersectsTriangle(tb,line,true))return false;
            line.getCenter(v).applyMatrix4(a.node.matrixWorld).applyMatrix4(inverse);
            return !(mating(a,b)||mating(b,a));
          }});
          if(hit){
            seen.add(name);
            const c=collisions[name]??={first:f,last:0,count:0,at:v.toArray().map(dim)};
            c.count++;c.last=f;
          }
        }
      }
      results.push({id,tests,collisions});
    }
    return results;
  },{cycle:+(env.CYCLE??0),frames:+(env.FRAMES??120),full:process.argv.includes('--full'),roles:(env.ROLES??'0,1,2,4,7,9,10').split(',').map(Number)});
  console.log(JSON.stringify(reports,null,2));
  if(!process.argv.includes('--report'))for(const {id,tests,collisions} of reports){
    assert(tests>0);
    assert.deepEqual(collisions,{},'Mechanical interference at station '+id);
  }
}finally{await browser.close()}
