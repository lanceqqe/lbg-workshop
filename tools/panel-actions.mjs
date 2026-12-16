// Use the same route as a visitor. All coordinates are CSS pixels.
export async function approachPanel(page){
  if(!await page.locator('html[data-walk=true]').count()){
    await page.evaluate(()=>{location.hash='contact'});
    await page.locator('.explore').click();
    await page.waitForSelector('html[data-walk=true]');
    await page.locator('.visit-panel').click();
    await page.waitForSelector('.walk-return:not([hidden])',{state:'detached'});
    await page.waitForFunction(()=>document.querySelector('canvas[data-shield]')!==null);
  }
}

export async function openPanel(page){
  await approachPanel(page);
  await page.waitForSelector('canvas[data-shield=closed]');
  const {width,height}=page.viewportSize();
  const x=width/2,y=height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x,height*.08,{steps:14});
  await page.mouse.up();
  await page.waitForSelector('canvas[data-shield=open]',{timeout:5500});
  return ()=>page.mouse.click(x,y);
}
export async function activatePanel(page){
  const press=await openPanel(page);
  await press();
  await page.waitForSelector('html[data-cascade=true] canvas[data-shield=pressed]');
}
