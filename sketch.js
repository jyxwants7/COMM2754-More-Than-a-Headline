/*
  More Than a Headline
  Interactive artwork for p5.js 2.3.4. Revised asset loading.

  The newspaper images and river lantern layers are original Procreate artwork
  supplied by the student. Programming assistance and iteration: ChatGPT.
  Keep the original artwork files in the assets folder.
*/

// 1. Canvas and artwork state
const W = 720;
const H = 960;
let artCanvas;
let c;
// Set to true after uploading your licensed SwissGrit.otf to assets.
const USE_CUSTOM_TYPEFACE = true;
let memorialTypeface = "Arial";
// Paper pattern order matches the approved collage: 5 is blank, 6 is City News.
const assetPaths = [
  "assets/newspaper 1.png",
  "assets/newspaper 2.png",
  "assets/newspaper 3.png",
  "assets/newspaper 4.png",
  "assets/newspaper 6.png",
  "assets/newspaper 5.png",
  "assets/rl layer 1.png",
  "assets/rl layer 2.png",
  "assets/rl layer 3.png",
  "assets/rl layer 4.png"
];
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let hintFade=1,hintY=807, lampStart=0,lampPower=0, endingTime=0,gust=0,gustDirection=1;
let lit=true,papers=[],ripples=[],lanterns=[],endingLevel=0,wind=0,age=0,gustStart=1.7,gustLength=2.2,gustStrength=1,ready=false;
// The pointer disturbs only the water, never the papers.
const waterPointer={active:false,x:0,y:0,lastX:0,lastY:0,lastRipple:-10,speed:0,dx:0,dy:0,lastMove:-10};
let waterRipples=[];
let seed=23;
function nextRandom(){seed=seed*16807%2147483647;return seed/2147483647;}
// 2. Original hand-painted images and the persistent grain texture
let pattern;
const textures = [];
let flexBuffer;
let fc;

// p5.js 2.x: wait for each image before building the collage.
async function setup() {
  pixelDensity(1);
  const renderer = createCanvas(W, H);
  artCanvas = renderer.elt;
  artCanvas.id = "art";
  artCanvas.tabIndex = 0;
  artCanvas.setAttribute("aria-label",
    "More Than a Headline. Click each newspaper to let it fall. Press Space to release a paper or R to restart.");
  c = drawingContext;
  frameRate(60);
  configureArtworkPage();
  background("#19181a");

  // Loading is asynchronous. Do not put await in a timed editor loop.
  try {
    await loadArtworkAsset(0);
  } catch (err) {
    console.error(err);
    background("#19181a");
    c.fillStyle = "#eee";
    c.font = "18px Arial";
    c.fillText(err.message, 24, 60);
    return;
  }

  // Do not initialise any paper until every image has a valid texture.
  const allTexturesReady = assetPaths.every((filePath, assetIndex) =>
    textures[assetIndex] && textures[assetIndex].width > 0 && textures[assetIndex].height > 0
  );
  if (!allTexturesReady) {
    console.error("Asset loading did not finish; please check the assets folder.");
    c.fillStyle = "#eee";
    c.font = "18px Arial";
    c.fillText("Asset loading did not finish.", 24, 60);
    return;
  }

  // The custom typeface is optional until the licence and upload are confirmed.
  if (USE_CUSTOM_TYPEFACE) {
    try {
      const customFace = new FontFace("Swiss Grit", 'url("assets/SwissGrit.otf")');
      await customFace.load();
      document.fonts.add(customFace);
      memorialTypeface = "Swiss Grit";
    } catch (err) {
      console.warn("SwissGrit.otf could not be loaded. Using Arial instead.");
    }
  }

  createGrain();
  flexBuffer = document.createElement("canvas");
  flexBuffer.width = 640;
  flexBuffer.height = 640;
  fc = flexBuffer.getContext("2d");

  resetArtwork();
  ready = true;
  bindInteraction();
}

// Sequential asynchronous loading, without a for/while loop that waits on
// the network. The recursion has a fixed maximum of ten assets.
async function loadArtworkAsset(assetIndex) {
  if (assetIndex >= assetPaths.length) return;
  const filePath = assetPaths[assetIndex];
  try {
    const loadedAsset = await loadImage(filePath);
    if (!loadedAsset || !loadedAsset.width || !loadedAsset.height) {
      throw Error("Image is empty or unavailable");
    }
    prepareTexture(assetIndex, loadedAsset);
    if (!textures[assetIndex]) throw Error("Could not create texture");
  } catch (err) {
    throw Error("Could not load " + filePath + ": " + err.message);
  }
  return loadArtworkAsset(assetIndex + 1);
}

function configureArtworkPage() {
  document.body.style.margin = "0";
  document.body.style.background = "#080808";
  document.body.style.display = "grid";
  document.body.style.placeItems = "center";
  document.body.style.minHeight = "100vh";
  artCanvas.style.display = "block";
  artCanvas.style.width = "min(96vw, calc((100vh - 24px) * .75), 720px)";
  artCanvas.style.height = "auto";
  artCanvas.style.touchAction = "none";
  artCanvas.style.cursor = "pointer";
}

function createGrain() {
  const grain = document.createElement("canvas");
  grain.width = 180;
  grain.height = 180;
  const gc = grain.getContext("2d");
  const gd = gc.createImageData(180, 180);
  for (let i = 0; i < gd.data.length; i += 4) {
    const v = nextRandom() > .5 ? 255 : 0;
    gd.data[i] = gd.data[i+1] = gd.data[i+2] = v;
    gd.data[i+3] = nextRandom()*14;
  }
  gc.putImageData(gd, 0, 0);
  pattern = c.createPattern(grain, "repeat");
}

// Create an ordinary offscreen canvas for pixel analysis and texture compositing.
function makeTextureCanvas(canvasW, canvasH) {
  const offscreen = document.createElement("canvas");
  offscreen.width = Math.max(1, Math.round(canvasW));
  offscreen.height = Math.max(1, Math.round(canvasH));
  return offscreen;
}

// Render p5.Image objects to an offscreen canvas at a known pixel size.
function renderAsset(img, canvasW, canvasH) {
  const buffer = createGraphics(canvasW, canvasH);
  buffer.pixelDensity(1);
  buffer.clear();
  buffer.image(img, 0, 0, canvasW, canvasH);
  const offscreen = makeTextureCanvas(canvasW, canvasH);
  offscreen.getContext("2d").drawImage(buffer.drawingContext.canvas, 0, 0);
  if (typeof buffer.remove === "function") buffer.remove();
  return offscreen;
}

// Find the largest connected non-transparent region on a small sample.
// This ignores remote stray brush marks and preserves the torn paper shape.
function detectPaperBounds(source) {
  const ratio = Math.min(1, 256 / Math.max(source.width, source.height));
  const sample = makeTextureCanvas(source.width * ratio, source.height * ratio);
  const sampleCtx = sample.getContext("2d", {willReadFrequently: true});
  sampleCtx.drawImage(source, 0, 0, sample.width, sample.height);
  const sampleW = sample.width;
  const sampleH = sample.height;
  const rawPixels = sampleCtx.getImageData(0, 0, sampleW, sampleH).data;
  const count = sampleW * sampleH;
  const occupied = new Uint8Array(count);
  const queue = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    occupied[i] = rawPixels[i * 4 + 3] > 20 ? 1 : 0;
  }

  let main = null;
  let largest = 0;
  for (let start = 0; start < count; start++) {
    if (occupied[start] !== 1) continue;
    let head = 0, tail = 1;
    queue[0] = start;
    occupied[start] = 2;
    let minX = sampleW, minY = sampleH, maxX = -1, maxY = -1;

    while (head < tail) {
      const index = queue[head++];
      const px = index % sampleW;
      const py = Math.floor(index / sampleW);
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      maxX = Math.max(maxX, px);
      maxY = Math.max(maxY, py);
      // Four connected neighbours; each pixel is visited only once.
      const neighbours = [
        px > 0 ? index - 1 : -1,
        px < sampleW - 1 ? index + 1 : -1,
        py > 0 ? index - sampleW : -1,
        py < sampleH - 1 ? index + sampleW : -1
      ];
      for (const neighbour of neighbours) {
        if (neighbour >= 0 && occupied[neighbour] === 1) {
          occupied[neighbour] = 2;
          queue[tail++] = neighbour;
        }
      }
    }

    if (tail > largest) {
      largest = tail;
      main = [minX, minY, maxX, maxY];
    }
  }

  if (!main) return [0, 0, source.width, source.height];
  const margin = 2; // Small extra border in the downsampled analysis.
  return [
    Math.max(0, Math.floor((main[0] - margin) * source.width / sampleW)),
    Math.max(0, Math.floor((main[1] - margin) * source.height / sampleH)),
    Math.min(source.width, Math.ceil((main[2] + 1 + margin) * source.width / sampleW)),
    Math.min(source.height, Math.ceil((main[3] + 1 + margin) * source.height / sampleH))
  ];
}

function cropTexture(source, cropBounds) {
  const [left, top, right, bottom] = cropBounds;
  const result = makeTextureCanvas(right - left, bottom - top);
  result.getContext("2d").drawImage(source, left, top, result.width, result.height,
    0, 0, result.width, result.height);
  return result;
}

// The four lantern layers share the same Procreate canvas. Normalise to the
// reference size first, so exports at twice the resolution still align.
const lanternBounds = [
  [260, 397, 1207, 1344],
  [382, 1038, 1094, 1312],
  [368, 594, 1117, 1342],
  [636, 1252, 883, 1338]
];

function prepareTexture(i, img) {
  let tex;
  if (i < 6) {
    const ratio = Math.min(1, 2048 / Math.max(img.width, img.height));
    const source = renderAsset(img, Math.round(img.width * ratio), Math.round(img.height * ratio));
    tex = cropTexture(source, detectPaperBounds(source));

    // A fixed translucent backing separates overlapping paper images.
    const tc = tex.getContext("2d", {willReadFrequently: true});
    const backing = makeTextureCanvas(tex.width, tex.height);
    const bc = backing.getContext("2d");
    const pixelData = tc.getImageData(0, 0, tex.width, tex.height);
    const silhouette = bc.createImageData(tex.width, tex.height);
    for (let k = 0; k < pixelData.data.length; k += 4) {
      const pixelOpacity = pixelData.data[k+3];
      silhouette.data[k] = 55;
      silhouette.data[k+1] = 53;
      silhouette.data[k+2] = 56;
      silhouette.data[k+3] = Math.round(limitNumber((pixelOpacity-8)/51, 0, 1)*158);
    }
    bc.putImageData(silhouette, 0, 0);
    const edge = makeTextureCanvas(tex.width, tex.height);
    const ec = edge.getContext("2d");
    ec.drawImage(backing, 0, 0);
    ec.globalCompositeOperation = "source-in";
    ec.fillStyle = "#171619";
    ec.fillRect(0, 0, edge.width, edge.height);
    bc.drawImage(tex, 0, 0);
    tex.plate = backing;
    tex.edge = edge;
  } else {
    const region = lanternBounds[i-6];
    const canvasAspect = 1447 / 2048;
    if (Math.abs(img.width / img.height - canvasAspect) < .06) {
      const source = renderAsset(img, 1447, 2048);
      tex = cropTexture(source, region);
    } else {
      // Also allow separately cropped exports of each lantern layer.
      tex = renderAsset(img, region[2]-region[0], region[3]-region[1]);
    }
  }
  textures[i] = tex;
}

// 3. Paper layout, back to front (image number, x, y, width, rotation)
function resetArtwork(){
 seed=19;hintFade=1;papers=[];ripples=[];lanterns=[];waterRipples=[];waterPointer.active=false;waterPointer.lastRipple=-10;waterPointer.speed=0;waterPointer.lastMove=-10;endingLevel=endingTime=0;wind=gust=0;age=0;lit=true;lampStart=0;lampPower=0;gustStart=1.5;gustLength=3.3;gustStrength=1.85;gustDirection=1;
 // [image type, centre x, centre y, width, rotation]
 // Headline fragments also sit in the back layers, partially covered by the foreground.
 const layout=[
  [1,274,363,94,-.23],[3,351,361,91,.11],[4,417,380,90,.18],
  [4,253,456,91,-.22],[5,336,450,89,-.10],[3,453,444,95,.2],
  [3,230,529,93,-.19],[4,304,518,95,.21],[2,415,520,118,-.16],[5,501,527,85,.26],
  [5,205,606,92,-.27],[1,291,610,99,.14],[4,401,605,103,-.13],[3,493,608,93,.22],
  [4,179,684,83,-.23],[3,294,694,96,-.12],[5,386,706,98,.16],[4,508,692,98,.27],
  [5,250,748,86,-.13],[2,322,744,120,.12],[5,464,757,82,-.15],
  [0,292,420,122,-.13],[1,421,457,128,.12],
  [2,349,561,188,-.075],
  [1,228,647,112,-.18],[1,471,616,114,.19],[0,385,710,113,.10]
 ];
 for(const [type,x,originalY,w,angle] of layout){
 const y=originalY-Math.max(0,(originalY-400)*.075);
  const tex=textures[type];
  papers.push({x,y,hx:x,hy:y,w,h:w*tex.height/tex.width,angle,phase:nextRandom()*6.28,tex,type,fall:false,gone:false,vx:0,vy:0,spin:0,fallAge:0,sway:0,lift:0,
    frequency:.55+nextRandom()*1.45, flex:.60+nextRandom()*.72, delay:nextRandom()*.48, response:.78+nextRandom()*.15, flutterPhase:0});
 }
}
// 4. Clicked paper: gravity, changing air drag, contact and sinking
function releasePaper(p){
 if(!p||p.fall||p.gone)return;
 p.fall=true;p.stage='air';p.fallAge=0;p.airAge=0;p.wetAge=0;
 p.startAngle=p.angle;p.turn=(nextRandom()-.5)*.30;
 p.vx=(nextRandom()-.5)*.55+wind*.23;p.vy=1.0+nextRandom()*.25;
 p.fold=1;p.flat=1;p.wetOpacity=1;
 p.tumble=0;p.tumbleRate=2.4+nextRandom()*1.8;
 p.spin=(nextRandom()-.5)*.15;
}
const waterY=827;
// Each submerged paper leaves exactly one small memorial lantern.
function arrive(p,immediate=false){
 if(p.gone)return;
 p.gone=true;
 const n=lanterns.length;
 // Alternate depth and offset, so the lamps can gather without forming a rigid row.
 const slot=(n*11)%27, row=slot%3,col=Math.floor(slot/3);
 const targetX=limitNumber(40+col*80+(row===1?24:row===2?-13:0)+(nextRandom()-.5)*36,15,W-15);
 const depth=848+row*36+(nextRandom()-.5)*25;
 lanterns.push({x:immediate?targetX:Math.max(15,Math.min(705,p.x)),targetX,y:immediate?depth:waterY,depth,life:immediate?140:0,vx:0,vy:0,phase:nextRandom()*6.28,size:.75+row*.13+(nextRandom()-.5)*.12});
 // The ripple is created on first contact with water, not after the paper disappears.
}
function drawLantern(l,t,dt){
 const phase=l.phase;
 const a=Math.min(1,l.life/72);
 const x=l.x+Math.sin(t*.28+phase)*4;
 const y=l.y+Math.sin(t*.7+phase)*1.4;
 c.save();c.translate(x,y);c.scale(l.size,l.size);
 const lanternScale=22/470;
 c.scale(lanternScale,lanternScale);
 const rock=reduce?0:Math.sin(t*.8+phase)*.025;
 const flameAngle=reduce?0:Math.sin(t*1.65+phase)*.045+Math.sin(t*2.7+phase)*.012+wind*.015;
 const breath=reduce?1:.94+.06*Math.sin(t*1.4+phase);
 // 1: the original hand-painted glow. Breathe by adjusting opacity only.
 c.save();c.rotate(rock);c.globalAlpha=a*breath;
 c.drawImage(textures[6],260-740,397-1167);c.restore();
 // 2: the paper hull, rocking gently with the water.
 c.save();c.rotate(rock);c.globalAlpha=a;
 c.drawImage(textures[7],382-740,1038-1167);c.restore();
 // 3: tilt the flame around its lower tip rather than the centre of the full image.
 c.save();c.rotate(rock);c.globalAlpha=a;
 c.translate(744-740,1065-1167);
 c.rotate(flameAngle);
 c.scale(1,reduce?1:1+.022*Math.sin(t*2.1+phase));
 c.drawImage(textures[8],368-744,594-1065);c.restore();
 // 4: the reflection stays horizontal; stretch it slightly with the water.
 c.save();c.globalAlpha=a*(reduce?1:.9+.1*Math.sin(t*1.1+phase));
 c.translate(reduce?0:13*Math.sin(t*.9+phase),0);
 c.scale(reduce?1:1+.075*Math.sin(t*.75+phase),1);
 c.drawImage(textures[9],636-740,1252-1167);
 c.restore();c.restore();
}
// Discrete contacts at deliberately uneven intervals, then a stable lamp.
function lampLevel(){
 if(!lit)return 0;
 if(reduce)return 1;
 const t=(age-lampStart)*1000;
 if(t<100)return 0;
 if(t<190)return 1;
 if(t<280)return 0;
 if(t<340)return 1;
 if(t<450)return 0;
 return 1;
}
function limitNumber(v,lo,hi){return Math.max(lo,Math.min(hi,v));}
function smoothFade(x){x=limitNumber(x,0,1);return x*x*(3-2*x);}
function gustAt(time){
 const progress=(time-gustStart)/gustLength;
 if(progress<=0||progress>=1)return 0;
 // A gust builds and dissolves, with a slower envelope and a small irregular variation.
 return gustDirection*gustStrength*Math.pow(Math.sin(progress*Math.PI),2)
   *(.88+.12*Math.sin(time*2.1+gustStart*1.7));
}
// 5. Lantern motion: local water current, inertia and loose spacing
function updateLanternMotion(l,dt){
 // Only newly created lights follow their initial route onto the water.
 // After that, they have independent velocities, not fixed destinations.
 const launch=1-smoothFade((l.life-45)/115);
 l.x+=(l.targetX-l.x)*.012*dt*launch;
 l.y+=(l.depth-l.y)*.018*dt*launch;
 if(reduce){
   l.x+=(l.targetX-l.x)*.012*dt*(1-launch);
   l.y+=(l.depth-l.y)*.015*dt*(1-launch);
   return;
 }
 // A slow, varying water current gives each light its own drifting path.
 let ax=.013*Math.sin(age*.62+l.phase)+.009*Math.cos(age*.25+l.phase*2.1+l.x*.011);
 let ay=.007*Math.sin(age*.48+l.phase*1.7+l.x*.006);
 // Gentle cohesion and personal space keep the group loose, rather than in rows.
 ax+=(W/2-l.x)*.000012;
 ay+=(892-l.y)*.00017;
 for(const other of lanterns){
   if(other===l)continue;
   const dx=l.x-other.x,dy=(l.y-other.y)*1.9;
   const d=Math.hypot(dx,dy);
   if(d>0&&d<40){
     const f=.053*(1-d/40);
     ax+=dx/d*f;ay+=dy/d*f*.4;
   }
 }
 // A nearby moving pointer creates a local current and transfers momentum.
 if(waterPointer.active){
   const dx=l.x-waterPointer.x,dy=l.y-waterPointer.y;
   const d=Math.hypot(dx,dy),radius=112;
   if(d<radius){
     const direction=Math.atan2(dy,dx)+.20*Math.sin(l.phase);
     const f=Math.pow(1-d/radius,1.25)*(.62+waterPointer.speed*.65);
     ax+=Math.cos(direction)*f;
     ay+=Math.sin(direction)*f*.52;
     // A little of the passing current carries the light in the sweep direction.
     ax+=waterPointer.dx*f*.16;
     ay+=waterPointer.dy*f*.09;
   }
 }
 // Soft boundary currents slow the lamps near the edges.
 if(l.x<30)ax+=(30-l.x)*.004;
 if(l.x>W-30)ax-=(l.x-W+30)*.004;
 if(l.y<waterY+14)ay+=(waterY+14-l.y)*.005;
 if(l.y>H-20)ay-=(l.y-H+20)*.005;
 l.vx=limitNumber((l.vx+ax*dt)*Math.pow(.952,dt),-5.8,5.8);
 l.vy=limitNumber((l.vy+ay*dt)*Math.pow(.92,dt),-2.5,2.5);
 l.x+=l.vx*dt;l.y+=l.vy*dt;
 if(l.x<12){l.x=12;l.vx=Math.abs(l.vx)*.3;}
 if(l.x>W-12){l.x=W-12;l.vx=-Math.abs(l.vx)*.3;}
 if(l.y<waterY){l.y=waterY;l.vy=Math.abs(l.vy)*.3;}
 if(l.y>H-14){l.y=H-14;l.vy=-Math.abs(l.vy)*.3;}
}
function updateScene(dt){
 age+=dt/60;lampPower=lampLevel();
 const complete=papers.length>0&&papers.every(p=>p.gone);
 if(complete)endingTime+=dt/60;
 endingLevel=smoothFade(endingTime/2.3);
 if(age>gustStart+gustLength+1.25){
   gustStart=age+.8+nextRandom()*2.7;gustLength=2.4+nextRandom()*2.0;
   gustStrength=1.15+nextRandom()*1.6;gustDirection=nextRandom()>.3?1:-1;
 }
 gust=reduce?0:gustAt(age);
 wind+=(gust-wind)*(1-Math.pow(.94,dt));
 for(const p of papers){
   if(p.gone)continue;
   if(!p.fall){
     // A gust is a travelling envelope, while each individual slip has a different rhythm.
     const travel=(gustDirection>0?p.x:W-p.x)/W*.60;
     const breeze=reduce?0:gustAt(age-travel-p.delay);
     const intensity=Math.abs(breeze)*p.flex;
     // Two different rhythms overlap, so individual edges don't oscillate together.
     const theta=age*Math.PI*2*p.frequency+p.phase+Math.sin(age*.68+p.phase)*.8;
     p.flutterPhase=theta;
     const looseEdge=Math.sin(theta)*.68+Math.sin(theta*.61+p.phase*1.7)*.32;
     const targetSway=reduce?0:breeze*.9*p.flex+(intensity*2.9+.16)*looseEdge;
     const targetLift=reduce?0:limitNumber(.018+intensity*(.18+.17*(.5+.5*Math.sin(theta+.8))),0,.97);
     const response=1-Math.pow(p.response,dt);
     p.sway+=(targetSway-p.sway)*response;
     p.lift+=(targetLift-p.lift)*response;
     continue;
   }
   p.fallAge+=dt/60;
   if(p.stage==='air'){
      p.airAge+=dt/60;
      const motion=reduce?0:Math.sin(p.airAge*1.9+p.phase);
      p.tumble+=dt/60*p.tumbleRate*(.92+.16*motion);
      p.fold=reduce?1:1-.18*smoothFade(p.airAge/.22)*Math.pow(Math.sin(p.tumble),2);
      p.angle=p.startAngle+p.turn*p.airAge+(reduce?0:.24*Math.sin(p.tumble*.78));
      // Gravity accelerates the paper; drag grows as it presents more area to the air.
      // It speeds up edge-on and slows down face-on, rather than following a fixed speed limit.
      const drag=.0036+.0125*(.45+.55*Math.abs(Math.cos(p.tumble)))**2;
      const gravity=.112;
      p.vy=Math.max(.16,p.vy+(gravity-drag*p.vy*p.vy)*dt);
      const drift=reduce?0:.102*Math.sin(p.tumble*1.43+p.phase)+.025*wind;
      p.vx=(p.vx+drift*dt)*Math.pow(.974,dt);
      p.x+=p.vx*dt;p.y+=p.vy*dt;
      if(p.x<30){p.x=30;p.vx=Math.abs(p.vx)*.32;}
      if(p.x>W-30){p.x=W-30;p.vx=-Math.abs(p.vx)*.32;}
      // Stop the falling phase when the lower visible edge meets the water.
      const reach=Math.abs(Math.sin(p.angle))*p.w*p.fold*.5+Math.abs(Math.cos(p.angle))*p.h*.5;
      if(p.y+reach>=waterY){
        p.y=waterY-reach;
        p.stage='wet';p.wetAge=0;p.touchY=p.y;p.touchX=p.x;
        p.touchAngle=p.angle;p.touchFold=p.fold;p.touchVX=p.vx;p.touchVY=p.vy;
        p.wetDuration=limitNumber(2*reach/(60*p.touchVY*.7),.78,1.5);
        ripples.push({x:p.x,y:waterY,age:0});
      }
      continue;
   }
   if(p.stage==='wet'){
      p.wetAge+=dt/60;
      // Keep the silhouette and dimensions from the moment of contact.
      // The sheet continues downwards, slowing in the water instead of collapsing.
      const t=p.wetAge;
      p.flat=1;
      p.fold=p.touchFold;
      p.angle=p.touchAngle;
      p.x=p.touchX+p.touchVX*60*.18*(1-Math.exp(-t/.18));
      p.y=p.touchY+p.touchVY*60*(.55*t+.45*.23*(1-Math.exp(-t/.23)));
      p.wetOpacity=1-smoothFade((t/p.wetDuration-.16)/.84);
      if(t>=p.wetDuration)arrive(p);
   }
 }
 for(const p of ripples)p.age+=dt;
 ripples=ripples.filter(p=>p.age<105);
 for(const l of lanterns){
  l.life+=dt;
  updateLanternMotion(l,dt);
 }
 waterPointer.speed*=Math.pow(.92,dt);
 for(const p of waterRipples)p.age+=dt;
 waterRipples=waterRipples.filter(p=>p.age<82);
 if(!papers.some(p=>!p.gone&&!p.fall))hintFade=Math.max(0,hintFade-dt*.035);
}

// 6. Paper flutter: keep the upper edge attached and bend the bottom
function paperCurve(u){return Math.pow(Math.max(0,(u-.24)/.76),1.8);}
function paperShift(p,u){
 const curve=paperCurve(u);
 return p.sway*curve+p.lift*.85*Math.sin(p.flutterPhase+u*3.3)*curve;
}
function paperWidth(p,u){return p.w*(1-.025*p.lift*paperCurve(u));}
function attachedPaper(p){
 if(reduce){c.drawImage(p.tex.plate,-p.w/2,0,p.w,p.h);return;}
 // Pixel-aligned source strips share a continuous deformation; the upper quarter stays put.
 // Every frame uses the same precomposited source, with no colour/alpha switching.
 const S=2,sw=flexBuffer.width,bands=20;
 const h=Math.round(p.h*S*(1-.052*p.lift));
 fc.clearRect(0,0,sw,flexBuffer.height);
 const source=p.tex.plate;
 function bandY(u){return Math.round(p.h*S*(u-.052*p.lift*paperCurve(u)));}
 for(let j=0;j<bands;j++){
    const u0=j/bands,u1=(j+1)/bands,u=(u0+u1)/2;
    const y0=bandY(u0),y1=bandY(u1);
    if(y1<=y0)continue;
    const ww=paperWidth(p,u)*S, shift=paperShift(p,u)*S;
    fc.drawImage(source,0,source.height*u0,source.width,source.height/bands,
      sw/2-ww/2+shift,y0,ww,y1-y0);
 }
 c.drawImage(flexBuffer,0,0,sw,h,-sw/(2*S),0,sw/S,h/S);
}
function drawPaper(p,t){
 if(p.gone)return;
 c.save();c.translate(p.x,p.y);
 const illumination=.065+.935*lampPower;
 c.globalAlpha=illumination;
 if(!p.fall){
   c.rotate(p.angle);
   c.translate(0,-p.h/2);
   // A delicate static contact shadow anchors the paper on the wall.
   c.save();
   c.globalAlpha=illumination*.28;
   c.shadowColor='rgba(0,0,0,.40)';c.shadowBlur=2.1;
   c.shadowOffsetX=1.0;c.shadowOffsetY=1.8;
   c.drawImage(p.tex.edge,-p.w/2+.6,1.2,p.w,p.h);
   c.restore();
   attachedPaper(p);
 }else{
   // Only the soaking phase fades; the original paper colours are stable while airborne.
   if(p.stage==='wet')c.globalAlpha=illumination*p.wetOpacity;
   c.rotate(p.angle);
   c.scale(p.fold,p.flat);
   c.drawImage(p.tex.plate,-p.w/2,-p.h/2,p.w,p.h);
 }
 c.restore();
}
// 7. p5.js drawing loop
function draw() {
  if (!ready) return;
  // dt represents 60 fps frame units, capped after slow or inactive frames.
  const dt = limitNumber(deltaTime / (1000 / 60), 0, 2);
  updateScene(dt);
  drawScene(dt);
}

function drawScene(dt) {
  const t = reduce ? 0 : age;
  background("#19181a");
  drawLightBeam();
  for (const p of papers) drawPaper(p, t);
  drawPendantLamp();
  drawWater(t);
  drawPointerRipples();
  for (const l of lanterns.slice().sort((a,b) => a.y-b.y)) {
    drawLantern(l, t, dt);
  }
  drawEnding();
  drawContactRipples();

  c.save();
  c.fillStyle = pattern;
  c.fillRect(0, 0, W, H);
  c.restore();
  drawHint();
}

function drawLightBeam() {
  if (lampPower <= .01) return;
  // Canvas gradients retain the approved soft cone of light.
  c.save();
  c.globalAlpha = lampPower * (1 - endingLevel * .71);
  const gradient = c.createLinearGradient(0, 266, 0, 850);
  gradient.addColorStop(0, "rgba(255,242,218,.76)");
  gradient.addColorStop(.2, "rgba(225,213,192,.46)");
  gradient.addColorStop(.5, "rgba(190,181,163,.17)");
  gradient.addColorStop(1, "rgba(155,149,135,0)");
  c.fillStyle = gradient;
  c.beginPath();
  c.moveTo(258, 266);
  c.lineTo(75, 850);
  c.lineTo(645, 850);
  c.lineTo(462, 266);
  c.closePath();
  c.fill();
  c.restore();
}

function drawPendantLamp() {
  push();
  stroke("#252426");
  strokeWeight(2);
  line(331, 0, 331, 218);
  line(389, 0, 389, 218);
  // Use native Canvas Bézier curves for this shape to avoid version-specific
  // differences in p5's bezierVertex() signatures.
  c.save();
  c.fillStyle = "#29282a";
  c.beginPath();
  c.moveTo(251, 264);
  c.bezierCurveTo(235, 230, 295, 207, 360, 207);
  c.bezierCurveTo(425, 207, 485, 230, 469, 264);
  c.closePath();
  c.fill();
  c.restore();
  noStroke();
  fill(255, 255, 255, 255 * .025);
  ellipse(315, 237, 80, 40);
  const power = lampPower * (1 - endingLevel * .65);
  fill(32 + 223*power, 32 + 219*power, 34 + 200*power);
  ellipse(360, 266, 211, 29);
  pop();
}

function drawWater(t) {
  push();
  noStroke();
  fill(29, 44, 68, 255*.15);
  rect(0, waterY, W, H-waterY);
  noFill();
  for (let j=0; j<12; j++) {
    stroke(65, 99, 157, 255*(.10 + lampPower*(.18-j*.012)));
    strokeWeight(j===1 ? 1.3 : .8);
    beginShape();
    for (let x=-10; x<=730; x+=4) {
      const y = waterY+j*11
        + Math.sin(x*.012+j*.7+t*.38)*2.6
        + Math.sin(x*.025-t*.3+j)*1.5;
      vertex(x,y);
    }
    endShape();
  }
  pop();
}

function drawPointerRipples() {
  // Draw thin, low-opacity ripples behind the lanterns, only in the water.
  c.save();
  c.beginPath();
  c.rect(0, waterY, W, H-waterY);
  c.clip();
  for (const p of waterRipples) {
    const rippleOpacity = .24 * Math.pow(Math.max(0, 1-p.age/82), 1.6);
    c.strokeStyle = "rgba(117,151,195,"+rippleOpacity+")";
    c.lineWidth = .9;
    c.beginPath();
    c.ellipse(p.x,p.y,5+p.age*.95,2+p.age*.21,0,0,Math.PI*2);
    c.stroke();
  }
  c.restore();
}

function drawEnding() {
  if (endingTime <= 0) return;
  c.save();
  c.textAlign = "center";
  c.textBaseline = "middle";
  const memorialLines = [
    ["Jacky Liang", 52, 497, .15, "#d1ccc1"],
    ["More than a headline.", 23, 548, 1.15, "#bfb7a8"],
    ["Rest in peace.", 19, 586, 2.25, "#a49b8a"]
  ];
  for (const [message, fontPx, verticalPos, startDelay, inkColor] of memorialLines) {
    c.globalAlpha = smoothFade((endingTime - startDelay) / 1.15);
    c.fillStyle = inkColor;
    const weight = memorialTypeface === "Arial" && fontPx === 52 ? "bold " : "";
    c.font = weight + fontPx + 'px "' + memorialTypeface + '", sans-serif';
    c.fillText(message, W/2, verticalPos);
  }
  c.restore();
}

function drawContactRipples() {
  push();
  noFill();
  strokeWeight(1);
  for (const p of ripples) {
    stroke(96,128,190,255*Math.max(0,.55-p.age/190));
    ellipse(p.x,p.y,2*(3+p.age*1.7),2*(1+p.age*.24));
  }
  pop();
}

function drawHint() {
  if (hintFade<=0) return;
  push();
  noStroke();
  fill(212,204,191,255*hintFade*(reduce ? .72 : .68+.19*Math.cos(age*Math.PI)));
  textFont("Arial");
  textSize(16);
  textAlign(CENTER,CENTER);
  text("Click each newspaper to let it fall.", W/2,hintY);
  pop();
}

// 8. Interaction (canvas-relative coordinates and alpha-aware hit testing)
function toggleLamp(){lit=!lit;if(lit)lampStart=age;}
function paperHit(p,x,y){
 // Convert the click to the rotated image's own coordinate system.
 let dx=x-p.x,dy=y-p.y,cs=Math.cos(p.angle),sn=Math.sin(p.angle);
 let lx=cs*dx+sn*dy,ly=-sn*dx+cs*dy;
 const yRatio=(ly+p.h/2)/(p.h*(1-.052*p.lift));
 lx-=paperShift(p,limitNumber(yRatio,0,1));
 const currentW=paperWidth(p,limitNumber(yRatio,0,1));
 let u=(lx/currentW+.5)*p.tex.width,v=yRatio*p.tex.height;
 if(u<0||v<0||u>=p.tex.width||v>=p.tex.height)return false;
 return p.tex.getContext('2d').getImageData(Math.floor(u),Math.floor(v),1,1).data[3]>20;
}
function bindInteraction() {
  artCanvas.addEventListener('pointermove',e=>{
   if(!ready||reduce)return;
   const b=artCanvas.getBoundingClientRect();
   const x=(e.clientX-b.left)*W/b.width,y=(e.clientY-b.top)*H/b.height;
   const wasActive=waterPointer.active;
   const mx=x-waterPointer.x,my=y-waterPointer.y,move=Math.hypot(mx,my);
   const elapsed=Math.max(.016,age-waterPointer.lastMove);
   if(wasActive&&move>.1){
     waterPointer.speed=limitNumber(move/elapsed/650,0,1.8);
     waterPointer.dx=mx/move;waterPointer.dy=my/move;
   }else{
     waterPointer.speed=0;waterPointer.dx=0;waterPointer.dy=0;
   }
   waterPointer.lastMove=age;
   waterPointer.active=x>=0&&x<=W&&y>=waterY&&y<=H;
   waterPointer.x=x;waterPointer.y=y;
   if(!waterPointer.active||!lanterns.length)return;
   // Space out the ripples; standing still does not generate new ones.
   const pointerTravel=Math.hypot(x-waterPointer.lastX,y-waterPointer.lastY);
   if(!wasActive||(pointerTravel>=19&&age-waterPointer.lastRipple>=.12)){
     waterRipples.push({x,y,age:0});
     if(waterRipples.length>16)waterRipples.shift();
     waterPointer.lastX=x;waterPointer.lastY=y;waterPointer.lastRipple=age;
   }
  });
  artCanvas.addEventListener('pointerleave',()=>{waterPointer.active=false;});
  artCanvas.addEventListener('pointercancel',()=>{waterPointer.active=false;});
  artCanvas.addEventListener('pointerdown',e=>{
   if(!ready)return;
   let b=artCanvas.getBoundingClientRect(),x=(e.clientX-b.left)*W/b.width,y=(e.clientY-b.top)*H/b.height;
   if(artCanvas.focus)artCanvas.focus({preventScroll:true});
   if(x>235&&x<485&&y>195&&y<285){toggleLamp();return;}
   for(let i=papers.length-1;i>=0;i--){
    let p=papers[i];if(!p.gone&&!p.fall&&paperHit(p,x,y)){releasePaper(p);break;}
   }
  });
}

// p5's keyPressed callback provides optional keyboard controls.
function keyPressed() {
  if (!ready || typeof key !== "string") return;
  if (key.toLowerCase() === "r") {
    resetArtwork();
    return false;
  }
  if (key.toLowerCase() === "l") {
    toggleLamp();
    return false;
  }
  if (key === " ") {
    releasePaper([...papers].reverse().find(p => !p.fall && !p.gone));
    return false;
  }
}
