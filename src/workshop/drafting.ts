import { wholeTool } from './parts-index';
import { CanvasTexture, SRGBColorSpace, type Object3D } from 'three';
import { highDetail,batchDetails, box, brass, cylinder, dark, finish, group, ring } from './parts';

// A dimensioned governor drawing, printed once and shared by the instrument desks.
export function drawingPaper(blueprint=false) {
  const paper = document.createElement('canvas');
  const factor=highDetail()?2:1;
  paper.width=768*factor;
  paper.height=512*factor;
  const g=paper.getContext('2d')!;
  g.scale(factor,factor);
  g.fillStyle=blueprint?'#1a455e':'#c2a97c';
  g.fillRect(0,0,768,512);
  if(blueprint){
    g.fillStyle='#6797a9';
    for(let i=0;i<36;i++)g.fillRect(24+20*i,24,.6,464);
    for(let i=0;i<24;i++)g.fillRect(24,24+20*i,720,.6);
  }
  g.strokeStyle=blueprint?'#e1e9cf':'#654324';
  g.lineWidth=3;
  g.strokeRect(24,24,720,464);
  g.strokeRect(31,31,706,450);
  for(const [x,y,r] of [[242,251,157],[499,189,106],[569,381,59]]) {
    g.save();
    g.translate(x,y);
    for(const scale of [1,.9,.42,.35,.19]) {
      g.beginPath();
      g.arc(0,0,r*scale,0,Math.PI*2);
      g.stroke();
    }
    for(let i=0;i<24;i++) {
      g.rotate(Math.PI/12);
      g.strokeRect(-6,r*.95,12,15);
      if (i%4===0) g.strokeRect(-9,r*.42,18,r*.47);
    }
    g.setLineDash([12,6,2,6]);
    g.beginPath();
    g.moveTo(-r-36,0); g.lineTo(r+36,0);
    g.moveTo(0,-r-36); g.lineTo(0,r+36);
    g.stroke();
    g.restore();
  }
  g.fillStyle=g.strokeStyle;
  g.font='italic 24px Georgia';
  g.fillText('Tab. VI',640,452);
  const stock=finish(0xfff3db,.01,.98);
  stock.map=new CanvasTexture(paper);
  stock.map.colorSpace=SRGBColorSpace;
  stock.map.anisotropy=12;
  return stock;
}

export function draftingDesk(station:Object3D, paper:ReturnType<typeof drawingPaper>,x:number) {
  const desk=group(station,x,1.034,.201);
  desk.name='Governor drawings';
  desk.rotation.y=-.096;
  box(desk,.51,.003,.34,paper);
  box(desk,.52,.003,.32,paper,.034,.004,-.006).rotation.y=.19;
  const ink=finish(0x273430,.45,.31);
  cylinder(desk,.043,.067,ink,.39,.034,.035,8);
  cylinder(desk,.031,.022,brass,.39,.079,.035,12);
  cylinder(desk,.024,.018,dark,.39,.094,.035,12);
  const compass=group(desk,-.113,0,0);
  for(const sign of [-1,1]) {
    box(compass,.009,.011,.216,brass,sign*.026,.013,.004).rotation.y=sign*.245;
  }
  cylinder(compass,.019,.014,dark,0,.017,-.101);
  cylinder(compass,.012,.016,brass,0,.019,-.101);
  wholeTool(compass,'compass');
  for (const [x,z] of [[.54,.02],[.50,.104]]) {
    ring(desk,.04,.008,brass,x,.009,z).rotation.x=Math.PI/2;
  }
  batchDetails(desk,0);
}
