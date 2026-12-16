// Ease into an anatomical stop. Outside the transition band this is
// exactly min(angle, limit), so a held contact is not displaced.
export function limitJoint(angle:number,limit:number,range:number){
  const ease=Math.max(0,range-Math.abs(angle-limit));
  return Math.min(angle,limit)-ease*ease/(4*range);
}

export function elbowAngle(flex:number,low:number,high:number){
  return -limitJoint(-limitJoint(flex,high,.328),-low,.096);
}
