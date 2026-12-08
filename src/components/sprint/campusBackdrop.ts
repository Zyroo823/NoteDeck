import type { SprintRun } from "../../lib/sprint/run";
import { ground, nearZ, Projection, quad, rect, scaleAt } from "./projection";

export const sections = ["Library Walk", "Campus platform", "Open skybridge"] as const;
export type Section = 0 | 1 | 2;

export function courseSection(run: SprintRun): Section {
  const distance = run.runner.distance;
  if (run.cursor.mode === "obstacles") return Math.floor((distance + 32) / 210) % 3 as Section;
  for (let i = 0; i < run.gates.length; i++) {
    const gate = run.gates[i];
    if (distance >= gate.approachStart && distance <= gate.line) return 2;
  }
  return Math.floor((distance + 32) / 210) % 2 === 0 ? 0 : 1;
}

function disk(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}

// Layer geometry is measured from the vanishing point. The same façade therefore
// recedes into the track on portrait and landscape canvases.
function facade(c: CanvasRenderingContext2D, side: number, inner: number, outer: number,
    low: number, high: number, color: string) {
  quad(c, color, side * inner, -high * inner, side * outer, -high * outer,
    side * outer, -low * outer, side * inner, -low * inner);
}

function readingRooms(c: CanvasRenderingContext2D, w: number, h: number) {
  const extent = w * 0.53, rise = Math.min(0.56, h * 0.36 / extent);
  const foot = -rise * 0.82, tip = w * 0.09;
  facade(c,-1,tip,extent,foot,rise,"#233856");
  for (let x = tip; x < extent; x *= 1.24) {
    const end = x * 1.232;
    for (let floor = 0; floor < 2; floor++) {
      const base = foot + floor * rise * 0.88;
      facade(c,-1,x * 1.015,end,base + rise * 0.06,base + rise * 0.81,"#986b60");
      facade(c,-1,x * 1.015,end,base + rise * 0.32,base + rise * 0.79,"#e6a869");
      facade(c,-1,x * 1.03,end,base + rise * 0.73,base + rise * 0.79,"#ffdb95");
      // Bookshelves and the oblique reflection of the blue sky in each bay.
      for (let j = 0; j < 5; j++) {
        const book = x * (1.04 + j * 0.031);
        facade(c,-1,book,book + x * 0.019,base + rise * 0.32,
          base + rise * (0.39 + (j % 3) * 0.05),j % 2 ? "#775e67" : "#a77664");
      }
      quad(c,"#b9a49a",-x*1.04,-(base+rise*0.79)*x*1.04,-x*1.075,-(base+rise*0.79)*x*1.075,
        -x*1.17,-(base+rise*0.08)*x*1.17,-x*1.135,-(base+rise*0.08)*x*1.135);
    }
    facade(c,-1,x,end,foot+rise*0.85,foot+rise*0.91,"#506482");
  }
  facade(c,-1,tip,extent,rise*0.93,rise*1.02,"#687d99");
  facade(c,-1,tip,extent,rise*1.02,rise*1.06,"#b2bbce");
}

// Recessed brick arches sit behind the platform canopy. Each bay gets shorter
// toward the clock tower, including its lintel, sill and cast shadow.
function arcade(c: CanvasRenderingContext2D, width: number, height: number) {
  const near=width*.56, pitch=Math.min(.43,height*.27/near), far=width*.11;
  facade(c,1,far,near*1.48,-pitch*1.05,pitch*.80,"#907776");
  for(let x=far;x<near;x*=1.48) {
    const span=x*.48, tall=x*pitch*1.86;
    c.save(); c.transform(span,-span*pitch*.70,0,tall,x,-x*pitch*.70);
    c.fillStyle="#c39b87"; c.beginPath(); c.moveTo(.06,1.08); c.lineTo(.06,.45);
    c.bezierCurveTo(.06,-.05,.93,-.05,.93,.46);c.lineTo(.93,1.52);c.closePath();c.fill();
    c.fillStyle="#5d5866"; c.beginPath(); c.moveTo(.14,1.12); c.lineTo(.14,.47);
    c.bezierCurveTo(.14,.05,.85,.05,.85,.47);c.lineTo(.85,1.46);c.closePath();c.fill();
    c.fillStyle="#c78f67";c.beginPath();c.moveTo(.21,.48);c.bezierCurveTo(.21,.14,.78,.14,.78,.48);c.closePath();c.fill();
    rect(c,"#d5ac7b",.23,.53,.23,.46);rect(c,"#b79179",.53,.53,.24,.53);
    rect(c,"#645b67",.20,.78,.59,.036);
    rect(c,"#a78b7f",.025,.48,.07,.58);rect(c,"#d0a68b",.01,.45,.105,.035);
    c.restore();
  }
}

function station(c: CanvasRenderingContext2D, width: number, height: number, side: number) {
  const near = width * 0.54, far = width * 0.115, pitch = Math.min(0.44,height*0.30/near);
  for (let x = far; x < near; x *= 1.48) {
    const upright = x * 1.27;
    rect(c,"#42516c",side*upright-upright*0.019,-upright*pitch,upright*0.038,upright*pitch*2.15);
    quad(c,"#67718a",side*x,-x*pitch*.78,side*upright,-upright*pitch*.45,
      side*upright,-upright*pitch*.52,side*x,-x*pitch*.85);
    facade(c,side,x,x*1.31,pitch*.77,pitch*.82,"#ffd797");
  }
  facade(c,side,far,near,pitch*.86,pitch*1.13,"#303651");
  facade(c,side,far,near,pitch*1.04,pitch*1.13,"#9099b5");
  facade(c,side,far,near,-pitch*1.22,-pitch*1.07,"#57617a");
}

function clockTower(c: CanvasRenderingContext2D, h: number) {
  c.save(); c.scale(h/540,h/540);
  rect(c,"#576080",-13,-54,26,61);
  rect(c,"#434e71",8,-54,7,61);
  rect(c,"#757b96",-15,-48,31,3);
  quad(c,"#3f526f",-16,-54,0,-76,2,-76,17,-54);
  rect(c,"#49597a",0,-83,1.5,9);
  disk(c,0,-37,8,"#414a6b"); disk(c,0,-37,6.3,"#ffdb93");
  rect(c,"#685d64",-0.8,-41.6,1.4,5.3);rect(c,"#685d64",0,-37,3.8,1.3);
  for(let i=-1;i<=1;i++) rect(c,"#efc18b",i*6-1.5,-21,3,9);
  c.restore();
}

function skybridge(c: CanvasRenderingContext2D,w: number,h: number) {
  for (let side=-1;side<=1;side+=2) {
    const span=w*.39, tower=side*w*.32, top=-h*.15, foot=h*.24;
    for(let i=1;i<=6;i++) {
      c.strokeStyle="#8e9fc0"; c.lineWidth=Math.max(1,h*.003);
      c.beginPath(); c.moveTo(tower,top+h*.012*i);
      c.lineTo(tower-side*span*i*.11,foot*.36); c.stroke();
    }
    quad(c,"#647698",tower-w*.006,top,tower+w*.006,top,tower+w*.014,foot,tower-w*.014,foot);
    facade(c,side,w*.085,w*.54,-.27,-.24,"#8392ab");
  }
}

// The sky, skyline, illuminated façades and track bed are painted once per layout.
export function makeBackdrop(p: Projection, section: Section): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(p.width); canvas.height = Math.ceil(p.height);
  const c = canvas.getContext("2d", { alpha: false })!;
  const w = p.width, h = p.height, horizon = p.horizon;
  const sky = c.createLinearGradient(0,0,0,horizon*1.12);
  sky.addColorStop(0,section === 2 ? "#48639d" : "#425691");
  sky.addColorStop(.66,section === 1 ? "#a897b9" : "#929dce");
  sky.addColorStop(1,"#edbca8");
  c.fillStyle=sky; c.fillRect(0,0,w,h);
  disk(c,w*.69,horizon*.44,h*.026,"#ffe5b5");
  for(let i=0;i<9;i++) {
    const x=w*((i*37+11)%101)/100, y=horizon*(.15+(i%4)*.16), span=h*(.06+(i%3)*.04);
    quad(c,"#b3b0cb",x-span,y+3,x-span*.3,y,x+span,y+1.2,x+span*.68,y+3.8);
  }
  c.save(); c.translate(w/2,horizon);
  for (let i=0;i<36;i++) {
    const bw=w/35, bh=h*(.018+(i*17%13)*.003);
    const x=i*bw-w/2;
    rect(c,"#7d83a0",x,-bh,bw+1,bh+3);
    if(i%3!==1) rect(c,"#dfb990",x+bw*.23,-bh*.7,Math.max(1,bw*.13),bh*.2);
  }
  // The university hall grounds the tower at the end of the line.
  c.save();c.scale(h/540,h/540);
  rect(c,"#696b88",-61,-20,122,28);
  quad(c,"#565e7e",-66,-20,-55,-28,54,-28,65,-20);
  for(let i=-5;i<=5;i++) {
    rect(c,"#555c77",i*10-2,-17,5,10);
    rect(c,"#e7bc91",i*10-1,-16,3,7);
  }
  c.restore(); clockTower(c,h);
  rect(c,section===2?"#839aba":"#6c778b",-w/2,1,w,h);
  if (section===2) {
    for(let i=0;i<28;i++) rect(c,"#9caeca",w*((i*37)%97/97-.5),h*(.03+i%7*.034),w*.062,1.7);
    skybridge(c,w,h);
  } else {
    readingRooms(c,w,h);
    arcade(c,w,h);
    station(c,w,h,1);
    if(section===1) station(c,w,h,-1);
    // A hanging enamel sign identifies the platform from the open track.
    if(section===1) {
      const sx=w*.43, sy=-Math.min(h*.16,w*.11), size=Math.min(w*.024,h*.034);
      rect(c,"#353951",sx-size*2.4,sy-size*.88,size*4.8,size*1.34);
      c.font="600 "+size*.67+"px sans-serif";c.textAlign="center";c.fillStyle="#efe0c3";
      c.fillText("CAMPUS",sx,sy+size*.03);
    }
    // Flowering trees recede along the outer campus pavement.
    for(let i=0;i<9;i++) {
      const x=w*(.056+i*.016), y=h*.025+i*h*.002, r=h*(.008+i*.0028);
      rect(c,"#524b62",x-r*.09,y-r*.16,r*.2,r*1.3);
      for(let j=0;j<6;j++) disk(c,x+Math.cos(j*2)*r*.58,y+Math.sin(j*2)*r*.36,r*(.45+j*.034),
        j<2?"#72617e":j<4?"#a57f9c":"#bd94ae");
    }
  }
  c.restore();
  const near=scaleAt(nearZ-1), far=0;
  ground(c,p,-2.28,2.28,near,far,0,"#748096");
  ground(c,p,-1.66,1.66,near,far,0,"#333d55");
  ground(c,p,-1.50,1.50,near,far,0,"#515971");
  for(let lane=-1;lane<=1;lane++) {
    ground(c,p,lane-.37,lane+.37,near,far,0,"#4b5269");
    for(let side=-1;side<=1;side+=2) {
      const rail=lane+side*.245;
      ground(c,p,rail-.021,rail+.021,near,far,0,"#30394d");
      ground(c,p,rail-.009,rail+.009,near,far,0,"#a8abba");
    }
  }
  for(let side=-1;side<=1;side+=2) {
    const edge=side*1.67, walk=side*2.12;
    ground(c,p,edge-.017,edge+.017,near,far,0,"#e9bd76");
    ground(c,p,walk-.021,walk+.021,near,far,.59,"#66758c");
    ground(c,p,walk-.022,walk+.022,near,far,.64,"#cad0d2");
  }
  return canvas;
}
