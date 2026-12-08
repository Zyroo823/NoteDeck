import type { Runner } from "../../lib/sprint/physics";
import { Projection } from "./projection";

export function runnerPose(r: Runner) {
  if (r.crash) return "Crash";
  if (r.height > 0 || r.verticalVelocity !== 0) return "Jump";
  if (r.slideRemaining > 0) return "Slide";
  return r.tick ? "Run" : "Idle";
}

type Ink = readonly [string, Path2D];
const ink = (fill: string, outline: string): Ink => [fill, new Path2D(outline)];
function paint(c: CanvasRenderingContext2D, layers: readonly Ink[]) {
  for (let i=0;i<layers.length;i++) { c.fillStyle=layers[i][0]; c.fill(layers[i][1]); }
}

// Paths are compiled once. Animation moves the jacket, hair and satchel together
// with the shoulders, while each arm and leg follows its own stride.
const jacket = [
  ink("#222641","M-6 -13 Q0 -15 7 -12 L8 -8 Q18 -7 19 0 L14 7 12 21 Q0 26 -13 21 L-15 5 -20 0 Q-18 -8 -8 -9Z"),
  ink("#515783","M-8 -9 Q-14 -9 -18 -2 L-13 2 -9 -3 Q0 4 10 -4 L15 1 18 -2 Q16 -8 8 -8Z"),
  ink("#e3b088","M-6 -17 L6 -18 6 -8 Q0 -3 -6 -9Z"),
  ink("#96694f","M-6 -16 L6 -18 5 -12 -3 -10Z"),
];
const hair = [
  ink("#382c38","M-10 -16 Q-16 -21 -12 -32 Q-10 -42 2 -42 Q15 -41 15 -30 Q16 -20 8 -14 Q3 -11 -5 -13Z"),
  ink("#674439","M-12 -27 Q-10 -40 2 -40 Q10 -39 12 -33 Q3 -39 -5 -29 Q-9 -24 -12 -24Z"),
  ink("#84563e","M-9 -31 Q-3 -40 5 -37 Q-2 -36 -8 -28Z"),
  ink("#247e88","M-7 -34 Q-13 -36 -15 -30 L-11 -25 -5 -30Z")
];
const tail = [
  ink("#392e39","M1 -2 Q-2 -11 -10 -8 C-20 -5 -15 8 -27 8 Q-23 13 -15 9 Q-18 16 -24 16 Q-11 20 -5 7 Q-3 2 1 2Z"),
  ink("#724936","M-4 -6 Q-12 -10 -14 1 Q-17 7 -22 8 Q-15 10 -11 1 Q-8 -5 -4 -6Z")
];
const satchel = [
  ink("#172f44","M-11 15 L-15 21 -16 20 -13 12ZM10 13 L16 20 15 22 10 18ZM-5 -8 Q-5 -15 1 -15 Q7 -15 6 -8 L3 -8 Q4 -13 0 -12 L-2 -8Z"),
  ink("#193746","M-14 -2 Q-13 -10 -4 -10 L6 -10 Q14 -9 15 0 L15 17 Q15 23 9 24 L-8 24 Q-15 23 -15 17Z"),
  ink("#278a92","M-12 1 Q-12 -7 -4 -8 L5 -8 Q12 -8 12 -1 L12 15 Q7 19 -11 16Z"),
  ink("#5fafab","M-12 0 Q-10 -7 -3 -7 L5 -7 Q9 -7 10 -5 L-2 -5 Q-9 -4 -10 2Z"),
  ink("#216976","M-11 9 Q0 6 12 9 L12 18 Q10 21 6 21 L-8 21 Q-11 20 -11 17Z"),
  ink("#7bc1b6","M-11 10 Q0 7 12 10 L12 11 Q1 9 -11 11Z"),
  ink("#e7e5bf","M-6 -2 Q-3 -3 0 -1 Q3 -3 6 -2 L6 4 Q3 3 0 5 Q-3 3 -6 4ZM-5 -1 L-5 3 Q-2 2 -0.6 3 L-.6 0 Q-3 -1.5 -5 -1ZM1 0 L1 3 Q4 2 5 3 L5 -1 Q3 -1 1 0Z"),
  ink("#f4c57d","M8 10 L10 10 9 14 7.8 14Z")
];
const sneaker = [
  ink("#272e45","M-5 -5 Q-1 -7 4 -5 L6 0 Q8 4 5 7 L-4 7 Q-7 6 -6 2Z"),
  ink("#f4e7d4","M-5 -5 L3 -5 5 -1 4 4 -5 4 Q-7 1 -5 -5Z"),
  ink("#b8bfce","M-5 -1 L3 -1 4 2 -5 2Z"),
  ink("#655f79","M-4 4 L5 3 5 6 -4 7Z")
];

function limb(c:CanvasRenderingContext2D,color:string,width:number,x:number,y:number,
    bendX:number,bendY:number,endX:number,endY:number) {
  c.lineWidth=width; c.strokeStyle=color; c.beginPath(); c.moveTo(x,y);
  c.lineTo(bendX,bendY); c.lineTo(endX,endY); c.stroke();
}

export function drawStudent(c:CanvasRenderingContext2D,p:Projection,r:Runner) {
  const pose=runnerPose(r), slide=pose==="Slide", jump=pose==="Jump", crash=pose==="Crash";
  const stride=pose==="Run" ? Math.sin(r.tick*.13) : 0;
  const unit=p.meterHeight/59, x=p.x(r.x,1), hip=slide?-13:jump?-33:-35;
  c.fillStyle="rgba(26,30,53,.48)"; c.beginPath();
  c.ellipse(x,p.y(0,1),unit*(19-r.height*2),unit*4,0,0,Math.PI*2); c.fill();
  c.save(); c.translate(x,p.y(r.height,1)); c.scale(unit,unit);
  c.lineCap="round"; c.lineJoin="round";
  if(crash) { c.translate(5,-5); c.rotate(-.79); }
  for(let side=-1;side<=1;side+=2) {
    const step=side*stride;
    const kneeX=side*(jump?14:slide?12:8), kneeY=hip+(slide?2:12);
    const footX=slide?kneeX+7:kneeX+side*(jump?2:step*2);
    const footY=slide?-6:jump?-18-side*4:-7-Math.max(0,step)*17;
    limb(c,side<0?"#292b4a":"#383956",11,side*6,hip,kneeX,kneeY,footX,footY-3);
    limb(c,"#757794",1.4,side*9,hip+1,kneeX+side*4,kneeY,footX+side*3.5,footY-5);
    c.save(); c.translate(footX,footY); c.rotate(side*.12+step*.13); paint(c,sneaker); c.restore();
  }
  const shoulders=hip-(slide?10:22)+Math.abs(stride)*1.7;
  c.translate(0,shoulders); c.rotate(slide?-.52:stride*.044);
  for(let side=-1;side<=1;side+=2) {
    const elbow=side*(jump||crash?23:slide?20:17);
    const handX=elbow+side*(jump||crash?7:3), handY=slide?17:jump||crash?2:13+stride*side*9;
    limb(c,"#bc856a",5.8,elbow,6,elbow+side*2,10,handX,handY);
    limb(c,"#343954",9,side*12,-4,elbow,3,elbow+side,8);
    limb(c,"#81829d",1.8,side*14,-6,elbow+side*3,2,elbow+side*4,5);
  }
  paint(c,jacket); paint(c,hair);
  c.save(); c.translate(-9,-31); c.rotate(slide?.3:jump?-.28:stride*.19); paint(c,tail); c.restore();
  paint(c,satchel); c.restore();
}
