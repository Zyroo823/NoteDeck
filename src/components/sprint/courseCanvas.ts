import { courseSpacing } from "../../lib/sprint/course";
import { geometry, type Obstacle } from "../../lib/sprint/physics";
import type { SprintRun } from "../../lib/sprint/run";
import { courseSection, makeBackdrop, type Section } from "./campusBackdrop";
import { ground, nearZ, Projection, quad, rect, scaleAt } from "./projection";
import { drawStudent } from "./student";

// All z coordinates are metres relative to the runner. Draw opaque pieces from far to near.
function block(c: CanvasRenderingContext2D, p: Projection, left: number, right: number,
    bottom: number, top: number, near: number, far: number, face: string, side: string, roof: string) {
  ground(c,p,left,right,near,far,top,roof);
  const edge = left > 0 ? left : right;
  quad(c,side,p.x(edge,near),p.y(bottom,near),p.x(edge,far),p.y(bottom,far),
    p.x(edge,far),p.y(top,far),p.x(edge,near),p.y(top,near));
  rect(c,face,p.x(left,near),p.y(top,near),p.x(right,near)-p.x(left,near),p.y(bottom,near)-p.y(top,near));
}

function panel(c: CanvasRenderingContext2D, p: Projection, x: number, y: number,
    w: number, h: number, scale: number, color: string) {
  rect(c,color,p.x(x,scale),p.y(y+h,scale),w*p.laneWidth*scale,h*p.meterHeight*scale);
}

// The vehicle nose uses a 100 × 100 drawing space fitted to its projected face.
// Curves and lettering are rasterized once and reused at every distance.
function shuttleFront() {
  const canvas=document.createElement("canvas");
  canvas.width=320; canvas.height=384;
  const c=canvas.getContext("2d")!;
  c.scale(3.2,3.84);
  const fill=(color:string,d:string) => { c.fillStyle=color; c.fill(new Path2D(d)); };
  fill("#343c51","M11 88 L90 88 87 99 75 99 74 95 23 95 22 99 12 99Z");
  fill("#bebbad","M1 32 Q2 3 20 2 Q49 -1 81 2 Q97 4 99 29 L99 78 Q98 91 89 94 Q51 98 10 94 Q1 92 1 79Z");
  fill("#f6ecd6","M3 31 Q5 5 20 4 Q49 1 80 4 Q92 6 94 25 L96 70 Q94 87 87 89 Q51 95 12 91 Q4 89 3 77Z");
  fill("#d4c6ae","M4 77 Q43 84 94 76 L92 85 Q51 95 6 87Z");
  fill("#227e84","M1 37 L8 34 12 65 Q39 72 87 65 L94 33 99 36 99 64 91 73 Q50 81 9 73 L1 64Z");
  fill("#373a45","M7 32 Q9 12 22 11 Q51 8 80 11 Q91 12 92 28 L89 57 Q87 71 77 72 L22 72 Q10 72 9 60Z");
  fill("#24364c","M11 34 Q12 29 17 29 L84 29 Q89 29 88 35 L85 57 Q84 65 78 66 L21 66 Q14 66 13 59Z");
  fill("#526680","M15 32 L80 32 76 45 Q54 41 16 45Z");
  fill("#748096","M55 32 L65 32 48 64 39 64Z M69 32 L72 32 55 64 52 64Z");
  fill("#343d50","M20 60 L45 56 44 57 22 62Z M54 60 L79 56 78 57 56 62Z");
  fill("#222533","M18 13 Q49 10 82 13 L82 25 18 25Z");
  c.fillStyle="#ffcf76"; c.font="bold 8.6px sans-serif"; c.textAlign="center"; c.fillText("LIBRARY",50,22);
  for(let i=0;i<2;i++) {
    c.save(); if(i) { c.translate(100,0); c.scale(-1,1); }
    fill("#424657","M7 72 Q17 75 28 76 L25 82 Q10 82 7 78Z");
    fill("#ffc064","M10 74 Q16 76 24 76.5 L22 80 Q13 80 10 77Z");
    fill("#fff2ca","M12 75.5 L22 77 21 78.6 13 77.8Z");
    c.restore();
  }
  fill("#686570","M27 88 Q51 91 74 87 L71 90 Q49 93 30 91Z");
  fill("#368187","M46 76 L50 73 54 76 50 79Z");
  return canvas;
}

function shuttleSide(c:CanvasRenderingContext2D,p:Projection,edge:number,start:number,end:number,
    bottom:number,top:number,color:string) {
  if(end<=nearZ || start>=courseSpacing.visibleDistance) return;
  const a=scaleAt(Math.max(nearZ,start)), b=scaleAt(Math.min(courseSpacing.visibleDistance,end));
  quad(c,color,p.x(edge,a),p.y(bottom,a),p.x(edge,b),p.y(bottom,b),
    p.x(edge,b),p.y(top,b),p.x(edge,a),p.y(top,a));
}

function drawHazard(c: CanvasRenderingContext2D, p: Projection, o: Obstacle, distance: number, nose: HTMLCanvasElement) {
  const z = o.start - distance, end = z + geometry[o.kind].length;
  if (end < nearZ || z > courseSpacing.visibleDistance) return;
  const near = scaleAt(Math.max(nearZ,z)), far = scaleAt(Math.min(end,courseSpacing.visibleDistance));
  const x = o.lane;
  if (o.kind === "shuttle") {
    const edge=x>0?x-.41:x+.41;
    ground(c,p,x-.33,x+.33,near,far,2.41,"#d9d6cd");
    for(let i=0;i<2;i++) {
      const start=z+i*5.55, finish=Math.min(end,start+5.45);
      shuttleSide(c,p,edge,start,finish,.14,2.41,"#c7c7bf");
      shuttleSide(c,p,edge,start,finish,1.03,1.97,"#2e8188");
      shuttleSide(c,p,edge,start,finish,.23,.38,"#747883");
      for(let j=0;j<4;j++) {
        const window=start+.35+j*1.25;
        shuttleSide(c,p,edge,window,window+1.03,1.18,1.88,"#30495e");
        shuttleSide(c,p,edge,window,window+1.03,1.64,1.86,"#697c90");
      }
      shuttleSide(c,p,edge,start+2.72,start+2.79,.33,2.20,"#757f88");
    }
    if(z>=nearZ) {
      const left=p.x(x-.42,near), right=p.x(x+.42,near);
      c.drawImage(nose,left,p.y(2.48,near),right-left,2.48*p.meterHeight*near);
    }
  } else if (o.kind === "cart") {
    block(c,p,x-0.38,x+0.38,0.18,1.43,near,far,"#995f40","#774b38","#c7975e");
    block(c,p,x-0.32,x+0.32,1.43,2.09,near,far,"#b97c50","#87573c","#d2a273");
    panel(c,p,x-0.08,1.43,0.12,0.66,near,"#795438");
    panel(c,p,x-0.37,0.38,0.74,0.11,near,"#d4a56d");
    panel(c,p,x-0.37,1.15,0.74,0.09,near,"#d4a56d");
    // Paper shipping label, lift slots and crossed timber battens.
    panel(c,p,x+.12,1.65,.12,.22,near,"#efe0b9");
    panel(c,p,x+.14,1.74,.07,.018,near,"#796e60");
    for(let i=0;i<2;i++) {
      const left=x-.34+i*.38;
      quad(c,"#bd9066",p.x(left,near),p.y(.50,near),p.x(left+.048,near),p.y(.50,near),
        p.x(left+.30,near),p.y(1.14,near),p.x(left+.25,near),p.y(1.14,near));
    }
    panel(c,p,x-0.28,0.01,0.13,0.22,near,"#384144");
    panel(c,p,x+0.16,0.01,0.13,0.22,near,"#384144");
  } else {
    const gantry = o.kind === "gantry";
    const top = gantry ? geometry.gantry.beamTop : geometry.hurdle.height;
    const bottom = gantry ? geometry.gantry.beamBottom : top-0.24;
    const w = gantry ? 0.48 : 0.42;
    for(let sign=-1;sign<=1;sign+=2) {
      const post=x+sign*(w-0.04);
      block(c,p,post-0.034,post+0.034,0,bottom,near,far,"#46494b","#5b6060","#7a7969");
    }
    block(c,p,x-w,x+w,bottom,top,near,far,"#edaa42","#bf8135","#ffd082");
    for(let i=0;i<4;i++) {
      const a=x-w+0.10+i*(2*w-0.12)/4;
      quad(c,"#65503c",p.x(a,near),p.y(bottom,near),p.x(a+0.068,near),p.y(bottom,near),
        p.x(a+0.145,near),p.y(top,near),p.x(a+0.078,near),p.y(top,near));
    }
  }
}

function drawGate(c: CanvasRenderingContext2D,p: Projection,z:number,labels?: readonly string[]) {
  if (z<nearZ || z>courseSpacing.visibleDistance) return;
  const s=scaleAt(z);
  const showLabels=labels && s*p.laneWidth>=30;
  if (showLabels) {
    c.font = "600 " + Math.max(8, s*p.meterHeight*0.22) + "px system-ui, sans-serif";
    c.textBaseline = "middle";
    c.textAlign = "center";
  }
  for(let x=-1;x<=1;x++) {
    panel(c,p,x-0.46,0,0.052,2.35,s,"#535f82");
    panel(c,p,x+0.409,0,0.052,2.35,s,"#535f82");
    panel(c,p,x-0.46,2.14,0.92,0.32,s,"#454469");
    panel(c,p,x-0.46,2.40,0.92,0.08,s,"#aa9ae0");
    if (showLabels) {
      c.fillStyle = "#fffdf7";
      c.fillText(labels[x+1],p.x(x,s),p.y(2.30,s),s*p.laneWidth*0.80);
    } else {
      panel(c,p,x-0.12,2.255,0.24,0.055,s,"#e6dff5");
    }
  }
}

function drawTrackMotion(c: CanvasRenderingContext2D,p: Projection,distance: number,section: Section) {
  const nearSleep = nearZ - ((distance + nearZ) % 3 + 3) % 3;
  for(let z=nearSleep+3;z<=courseSpacing.visibleDistance;z+=3) {
    const s=scaleAt(z), back=scaleAt(z+0.20);
    for(let lane=-1;lane<=1;lane++) {
      ground(c,p,lane-0.21,lane+0.21,s,back,0,"#454d62");
    }
  }
  const first = nearZ - ((distance + nearZ) % 14 + 14) % 14;
  for(let i=Math.floor((courseSpacing.visibleDistance-first)/14);i>=0;i--) {
    const z=first+i*14;
    if(z<nearZ || z>courseSpacing.visibleDistance) continue;
    const s=scaleAt(z);
    for(let sign=-1;sign<=1;sign+=2) {
      const x=sign*2.12;
      panel(c,p,x-0.025,0,0.05,0.64,s,"#637779");
      if (section===0) {
        const tx=sign*2.60, arm=tx-sign*.15;
        panel(c,p,tx-.022,0,.044,2.60,s,"#37435b");
        panel(c,p,Math.min(tx,arm)-.025,2.55,.20,.065,s,"#3f4960");
        panel(c,p,arm-.069,2.50,.138,.045,s,"#ffdb91");
        panel(c,p,Math.min(tx,arm),1.53,.15,.68,s,"#5f507e");
        if(s>.33) {
          panel(c,p,Math.min(tx,arm)+.035,1.72,.08,.025,s,"#c9bfce");
          panel(c,p,Math.min(tx,arm)+.06,1.82,.034,.16,s,"#f1dab4");
        }
      } else if (section===1) {
        panel(c,p,sign*2.4-0.025,0,0.05,2.40,s,"#4a6668");
        panel(c,p,sign*2.4-0.16,2.38,0.32,0.06,s,"#4a6668");
      } else {
        const rear=scaleAt(z+14);
        quad(c,"#778d99",p.x(x,s),p.y(0,s),p.x(x+0.03,s),p.y(0,s),
          p.x(x+0.03,rear),p.y(0.64,rear),p.x(x,rear),p.y(0.64,rear));
      }
    }
  }
}

export class CourseCanvas {
  private readonly c: CanvasRenderingContext2D;
  private readonly nose = shuttleFront();
  private p = new Projection(1,1);
  private ratio = 0;
  private readonly layers: HTMLCanvasElement[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const c = canvas.getContext("2d", { alpha: false });
    if (!c) throw new Error("Canvas 2D is unavailable.");
    this.c = c;
  }

  resize(width: number, height: number, pixelRatio: number) {
    const ratio=Math.min(2,Math.max(1,pixelRatio));
    if (width<=0 || height<=0 || (width===this.p.width && height===this.p.height && ratio===this.ratio)) return;
    this.p=new Projection(width,height);
    this.ratio=ratio;
    this.canvas.width=Math.round(width*ratio);
    this.canvas.height=Math.round(height*ratio);
    this.c.setTransform(this.canvas.width/width,0,0,this.canvas.height/height,0,0);
    this.layers[0]=makeBackdrop(this.p,0);
    this.layers[1]=makeBackdrop(this.p,1);
    this.layers[2]=makeBackdrop(this.p,2);
  }

  draw(run: SprintRun, reducedMotion = false) {
    const p=this.p, c=this.c, distance=run.runner.distance, section=courseSection(run);
    const layer = this.layers[section];
    if (!layer) return;
    c.drawImage(layer,0,0,p.width,p.height);
    drawTrackMotion(c,p,reducedMotion ? 0 : distance,section);
    // Both streams are emitted in increasing distance. Merge backwards without sorting or copying.
    let obstacle=run.obstacles.length-1, gate=run.gates.length-1, studentDrawn=false;
    while (obstacle>=0 || gate>=0) {
      const front = obstacle>=0 ? run.obstacles[obstacle].start : -Infinity;
      const line = gate>=0 ? run.gates[gate].line : -Infinity;
      if(!studentDrawn && Math.max(front,line)<distance) { drawStudent(c,p,run.runner); studentDrawn=true; }
      if(front>=line) drawHazard(c,p,run.obstacles[obstacle--],distance,this.nose);
      else { drawGate(c,p,line-distance,run.gates[gate].question?.gateLabels); gate--; }
    }
    if(!studentDrawn) drawStudent(c,p,run.runner);
  }
}
