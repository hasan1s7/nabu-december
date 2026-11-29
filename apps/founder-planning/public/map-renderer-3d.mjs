/** Perspective 3D renderer. No external dependencies, data storage or network calls. */
import {planLearningOverlay, drawLearningOverlay, learningBadgeDescription, normalizeLearningLens} from './learner-overlay.mjs';
const TAU = Math.PI * 2;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const parseColor = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

export function projectPoint3D(point, camera, width, height) {
  const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
  const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
  const x = cy * point.x + sy * point.z, z = -sy * point.x + cy * point.z;
  const y = cp * point.y - sp * z, rotatedZ = sp * point.y + cp * z;
  const depth = camera.distance - rotatedZ;
  const scale = Math.min(width, height) * 1.22 / Math.max(.08, depth);
  return {x: width / 2 + camera.panX + x * scale, y: height / 2 + camera.panY - y * scale,
    depth, scale, visible: depth > .08, rotatedZ};
}

export function createMapRenderer3D({canvas, labels, onSelect, onHover, onCameraChange}) {
  const camera = {yaw: -.42, pitch: .24, distance: 3.15, panX: 0, panY: 0};
  let width = 1, height = 1, dpr = 1, pending = null, spinning = false, lastFrame = 0;
  let nodes = [], edges = [], selectedId = null, neighbors = new Set(), query = '', learningLens = 'overview';
  let projected = [], renderCount = 0, elapsed = 0, sceneVersion = 0, keyboardIndex = -1;
  let gpu = null, ctx = null, disposed = false;
  const pointers = new Map();
  let gesture = null, dragged = false;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  try {
    const gl = canvas.getContext('webgl', {alpha: true, antialias: true, premultipliedAlpha: false});
    if (gl) {
      const shader = (type, source) => {
        const sh = gl.createShader(type); gl.shaderSource(sh, source); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error('Shader unavailable');
        return sh;
      };
      const program = gl.createProgram();
      gl.attachShader(program, shader(gl.VERTEX_SHADER, `
        attribute vec3 a_position; attribute vec4 a_color; attribute float a_size; attribute float a_ring;
        varying vec4 v_color; varying float v_ring;
        void main(){gl_Position=vec4(a_position,1.);gl_PointSize=a_size;v_color=a_color;v_ring=a_ring;}`));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
        precision mediump float; varying vec4 v_color; varying float v_ring; uniform bool u_points;
        void main(){float alpha=v_color.a;
          if(u_points){float r=length(gl_PointCoord-vec2(.5))*2.;if(r>1.)discard;
            alpha*=1.-smoothstep(.78,1.,r);if(v_ring>.5&&r<.58)discard;}
          gl_FragColor=vec4(v_color.rgb,alpha);}`));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Renderer unavailable');
      gl.useProgram(program);
      const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (const [name, size, offset] of [['a_position',3,0],['a_color',4,12],['a_size',1,28],['a_ring',1,32]]) {
        const location = gl.getAttribLocation(program,name); gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location,size,gl.FLOAT,false,36,offset);
      }
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gpu = {gl,program,buffer,points:gl.getUniformLocation(program,'u_points')};
    }
  } catch { gpu = null; }
  if (!gpu) {
    // A browser that cannot create WebGL gets the same perspective, controls and picking.
    // If a WebGL context was created but shader setup failed, replace that canvas first.
    if (!canvas.getContext('2d')) {const replacement=canvas.cloneNode(true);canvas.replaceWith(replacement);canvas=replacement;}
    ctx = canvas.getContext('2d');
  }

  // One non-interactive canvas renders exactly the same evidence glyphs on top
  // of the WebGL and Canvas paths. The later labels remain above this layer.
  const learningCanvas = document.createElement('canvas');
  learningCanvas.className = 'learner-evidence-overlay';
  learningCanvas.setAttribute('aria-hidden', 'true');
  learningCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;';
  labels.before(learningCanvas);
  const learningContext = learningCanvas.getContext('2d');
  let learningPlan = {rings: [], compact: [], lens: learningLens}, learningRadii = new Map();

  function clearLearningOverlay() {
    learningPlan = {rings: [], compact: [], lens: learningLens}; learningRadii.clear();
    learningCanvas.dataset.rings = '0'; learningCanvas.dataset.compact = '0';
    if (learningContext) {
      learningContext.setTransform(1, 0, 0, 1, 0, 0);
      learningContext.clearRect(0, 0, learningCanvas.width, learningCanvas.height);
    }
  }

  function requestDraw() {if (!disposed && !pending) pending=requestAnimationFrame(draw);}
  function resize() {
    const rect=canvas.getBoundingClientRect(); width=Math.max(1,rect.width);height=Math.max(1,rect.height);
    dpr=Math.min(2,devicePixelRatio||1);
    const pixelWidth=Math.round(width*dpr),pixelHeight=Math.round(height*dpr);
    // Assigning even an unchanged intrinsic dimension clears a Canvas bitmap.
    // ResizeObserver can redeliver a fractional CSS size after a frame, so only
    // reallocate when the pixel dimensions genuinely changed.
    if(canvas.width!==pixelWidth)canvas.width=pixelWidth;
    if(canvas.height!==pixelHeight)canvas.height=pixelHeight;
    if(learningCanvas.width!==pixelWidth)learningCanvas.width=pixelWidth;
    if(learningCanvas.height!==pixelHeight)learningCanvas.height=pixelHeight;
    gpu?.gl.viewport(0,0,canvas.width,canvas.height);requestDraw();
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas);
  const colorCache = new Map();
  function rgb(color) {if(!colorCache.has(color))colorCache.set(color,parseColor(color));return colorCache.get(color);}
  function gpuDraw(vertices, mode) {
    if(!vertices.length)return;const {gl,buffer,points}=gpu;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.DYNAMIC_DRAW);
    gl.uniform1i(points,mode===gl.POINTS?1:0);gl.drawArrays(mode,0,vertices.length/9);
  }
  function vertex(p, color, opacity, size=1, ring=0) {
    const c=typeof color==='string'?rgb(color):color;
    return [(p.x/width)*2-1,1-(p.y/height)*2,clamp((p.depth-1)/10,-.99,.99),c[0],c[1],c[2],opacity,size*dpr,ring];
  }
  function drawLine(a,b,color,opacity,lineVertices) {
    if(!a.visible||!b.visible)return;
    if(gpu)lineVertices.push(...vertex(a,color,opacity),...vertex(b,color,opacity));
    else{ctx.strokeStyle=color;ctx.globalAlpha=opacity;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
  }
  function draw(time) {
    pending=null;if(disposed)return;const started=performance.now();
    if(spinning&&!document.hidden&&!reducedMotion.matches){camera.yaw+=(Math.min(40,time-(lastFrame||time)))*.00011;}
    lastFrame=time;
    if(gpu){gpu.gl.clearColor(0,0,0,0);gpu.gl.clear(gpu.gl.COLOR_BUFFER_BIT|gpu.gl.DEPTH_BUFFER_BIT);}
    else{ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);ctx.lineWidth=.7;}
    const lines=[];
    // A quiet ground grid provides depth and a stable frame while orbiting.
    for(let i=-5;i<=5;i++){
      const v=i*.25;
      drawLine(projectPoint3D({x:-1.25,y:-.9,z:v},camera,width,height),projectPoint3D({x:1.25,y:-.9,z:v},camera,width,height),'#45657c',i===0?.28:.12,lines);
      drawLine(projectPoint3D({x:v,y:-.9,z:-1.25},camera,width,height),projectPoint3D({x:v,y:-.9,z:1.25},camera,width,height),'#45657c',i===0?.28:.12,lines);
    }
    projected=nodes.map(node=>({...projectPoint3D(node.position,camera,width,height),node}));
    const byId=new Map(projected.map(p=>[p.node.id,p]));
    for(const edge of edges){const a=byId.get(edge.a),b=byId.get(edge.b);if(!a||!b)continue;
      const focus=edge.a===selectedId||edge.b===selectedId;
      drawLine(a,b,focus?'#ccf4e6':'#85abc3',focus ? .5 : .016+.014*Math.max(0,edge.similarity),lines);
    }
    if(gpu)gpuDraw(lines,gpu.gl.LINES);
    const points=[];
    projected.sort((a,b)=>b.depth-a.depth);
    for(const p of projected){
      if(!p.visible||p.x < -25||p.x>width+25||p.y < -25||p.y>height+25)continue;
      const n=p.node,selected=n.id===selectedId,related=neighbors.has(n.id);
      const radius=clamp((selected?6.8:related?4.8:3)*p.scale/200,selected?5:1.6,selected?13:7);
      p.radius=radius;
      const opacity=(n.dimmed ? .12 : n.ghost ? .46 : clamp(.7+(3.2-p.depth)*.18,.28,1));
      if(gpu){
        if(selected)points.push(...vertex(p,'#ffffff',.9,(radius+5)*2,1));
        points.push(...vertex(p,n.color,opacity,radius*2,n.ghost?1:0));
      }else{
        ctx.globalAlpha=opacity;ctx.fillStyle=n.color;ctx.strokeStyle=n.color;ctx.lineWidth=1.5;
        ctx.beginPath();ctx.arc(p.x,p.y,radius,0,TAU);n.ghost?ctx.stroke():ctx.fill();
        if(selected){ctx.globalAlpha=.9;ctx.strokeStyle='#ffffff';ctx.beginPath();ctx.arc(p.x,p.y,radius+5,0,TAU);ctx.stroke();}
      }
    }
    if(gpu)gpuDraw(points,gpu.gl.POINTS);
    clearLearningOverlay();
    learningPlan=planLearningOverlay(projected,{width,height,selectedId,neighbors,cameraDistance:camera.distance,lens:learningLens});
    learningRadii=new Map(learningPlan.rings.map(entry=>[entry.id,entry.radius]));
    if(learningContext){learningContext.setTransform(dpr,0,0,dpr,0,0);drawLearningOverlay(learningContext,learningPlan);}
    learningCanvas.dataset.rings=String(learningPlan.rings.length);learningCanvas.dataset.compact=String(learningPlan.compact.length);
    drawLabels();drawCompass();
    renderCount++;elapsed=performance.now()-started;
    canvas.dataset.renderedNodes=String(projected.length);canvas.dataset.renderer=gpu?'webgl':'canvas-perspective';
    if(spinning&&!document.hidden&&!reducedMotion.matches)requestDraw();
  }
  const labelElements = new Map();
  function drawLabels(){
    const candidates=[...projected].filter(p=>p.visible&&p.x>12&&p.x<width-12&&p.y>60&&p.y<height-65)
      .sort((a,b)=>rank(b.node)-rank(a.node)||a.depth-b.depth||a.node.id.localeCompare(b.node.id));
    const boxes=[],used=new Set();const maximum=width<480?12:26;
    for(const p of candidates){
      if(used.size>=maximum)break;if(query&&p.node.dimmed&&p.node.id!==selectedId)continue;
      const label=p.node.label;const font=p.node.id===selectedId?16:14;
      const w=Math.min(175,Math.max(28,[...label].reduce((n,c)=>n+(/[^\u0000-\u024f]/u.test(c)?font:font*.57),0)+25));
      const badgeRadius=learningRadii.get(p.node.id)||0;
      const box={x:clamp(p.x-w/2,8,width-w-8),y:p.y-Math.max(p.radius||4,badgeRadius)-28,w,h:24};
      if(boxes.some(b=>box.x<b.x+b.w+5&&box.x+box.w+5>b.x&&box.y<b.y+b.h+3&&box.y+box.h+3>b.y)&&p.node.id!==selectedId)continue;
      boxes.push(box);used.add(p.node.id);
      let el=labelElements.get(p.node.id);
      if(!el){el=document.createElement('button');el.className='spatial-label';el.dataset.select=p.node.id;el.dir='auto';labels.append(el);labelElements.set(p.node.id,el);}
      el.textContent=label;el.setAttribute('aria-label',`${label}, ${p.node.languageName}${p.node.learningBadge ? '. '+learningBadgeDescription(p.node.learningBadge) : ''}`);
      el.style.transform=`translate(${box.x}px,${box.y}px)`;el.style.maxWidth=`${w}px`;
      el.classList.toggle('selected',p.node.id===selectedId);el.classList.toggle('related',neighbors.has(p.node.id));
      el.style.setProperty('--word-color',p.node.color);
    }
    for(const [id,el] of labelElements)if(!used.has(id)){el.remove();labelElements.delete(id);}
  }
  function rank(n){return(n.id===selectedId?10000:0)+(query&&!n.dimmed?2000:0)+(neighbors.has(n.id)?1000:0)+(n.language==='en'?50:0)+(n.saved?2:0);}
  function drawCompass(){
    const el=canvas.parentElement.querySelector('.spatial-compass');if(!el)return;
    for(const [axis,p] of Object.entries({x:{x:.35,y:0,z:0},y:{x:0,y:.35,z:0},z:{x:0,y:0,z:.35}})){
      const projectedAxis=projectPoint3D(p,{...camera,distance:2.8,panX:0,panY:0},100,100);
      const tag=el.querySelector(`[data-axis="${axis}"]`);if(tag)tag.style.transform=`translate(${projectedAxis.x-50}px,${projectedAxis.y-50}px)`;
    }
  }
  function hitTest(x,y){
    let best=null,bestDistance=Infinity;
    for(let i=projected.length-1;i>=0;i--){const p=projected[i];if(!p.visible)continue;
      const distance=Math.hypot(x-p.x,y-p.y),limit=Math.max(9,(p.radius||3)+5);
      if(distance<=limit&&(distance<bestDistance-1||Math.abs(distance-bestDistance)<1&&p.depth<(best?.depth??Infinity))){best=p;bestDistance=distance;}}
    return best?.node||null;
  }
  const local=e=>{const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
  function changed(){camera.yaw%=TAU;camera.pitch=clamp(camera.pitch,-Math.PI/2+.03,Math.PI/2-.03);requestDraw();onCameraChange?.({...camera});}
  function pointerShape(){const ps=[...pointers.values()];return ps.length>1?{x:(ps[0].x+ps[1].x)/2,y:(ps[0].y+ps[1].y)/2,span:Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y)}:ps[0];}
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.button!==2)return;canvas.focus({preventScroll:true});pointers.set(e.pointerId,local(e));canvas.setPointerCapture(e.pointerId);
    gesture={...pointerShape(),camera:{...camera},pan:e.shiftKey||e.button===2};dragged=pointers.size>1;canvas.classList.add('panning');onHover?.(null);
  });
  canvas.addEventListener('pointermove',e=>{
    const p=local(e);if(!pointers.has(e.pointerId)){onHover?.(hitTest(p.x,p.y),p);return;}
    pointers.set(e.pointerId,p);const shape=pointerShape(),dx=shape.x-gesture.x,dy=shape.y-gesture.y;
    if(Math.hypot(dx,dy)>4)dragged=true;
    if(pointers.size>1){camera.distance=clamp(gesture.camera.distance*(gesture.span||shape.span)/Math.max(12,shape.span),1.25,12);camera.panX=gesture.camera.panX+dx;camera.panY=gesture.camera.panY+dy;}
    else if(gesture.pan){camera.panX=gesture.camera.panX+dx;camera.panY=gesture.camera.panY+dy;}
    else{camera.yaw=gesture.camera.yaw+dx*.006;camera.pitch=gesture.camera.pitch+dy*.006;}
    changed();
  });
  function endPointer(e){
    if(!pointers.has(e.pointerId))return;const p=local(e),select=!dragged&&e.type==='pointerup'&&pointers.size===1;
    pointers.delete(e.pointerId);if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(select){const node=hitTest(p.x,p.y);if(node)onSelect?.(node.id);}
    if(pointers.size)gesture={...pointerShape(),camera:{...camera},pan:false};else{gesture=null;canvas.classList.remove('panning');}
  }
  canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);
  canvas.addEventListener('lostpointercapture',e=>{pointers.delete(e.pointerId);if(!pointers.size){gesture=null;canvas.classList.remove('panning');}});
  canvas.addEventListener('pointerleave',()=>onHover?.(null));canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('wheel',e=>{e.preventDefault();camera.distance=clamp(camera.distance*Math.exp(clamp(e.deltaY,-120,120)*.002),1.25,12);changed();},{passive:false});
  canvas.addEventListener('keydown',e=>{
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault();const dx=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0,dy=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;
      if(e.shiftKey){camera.panX+=dx*25;camera.panY+=dy*25;}else{camera.yaw+=dx*.12;camera.pitch+=dy*.12;}changed();
    }else if(['+','=','-','Home'].includes(e.key)){e.preventDefault();e.key==='Home'?reset():zoom(e.key==='-'?1/1.18:1.18);}
    else if(e.key==='['||e.key===']'){e.preventDefault();if(!nodes.length){keyboardIndex=-1;return;}keyboardIndex=(keyboardIndex+(e.key===']'?1:-1)+nodes.length)%nodes.length;if(nodes[keyboardIndex])onSelect?.(nodes[keyboardIndex].id);}
  });
  function reset(){Object.assign(camera,{yaw:-.42,pitch:.24,distance:3.15,panX:0,panY:0});changed();}
  function zoom(factor){camera.distance=clamp(camera.distance/factor,1.25,12);changed();}
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();canvas.dataset.contextLost='true';onHover?.(null);});
  canvas.addEventListener('webglcontextrestored',()=>location.reload());
  document.addEventListener('visibilitychange',()=>{lastFrame=0;if(!document.hidden)requestDraw();});
  resize();
  return {
    setScene(scene){
      nodes=scene.nodes;edges=scene.edges;selectedId=scene.selectedId;neighbors=scene.neighbors||new Set();query=scene.query||'';learningLens=normalizeLearningLens(scene.learningLens);sceneVersion++;
      if(!nodes.length){
        // Privacy clearing cannot wait for a frame: background tabs suspend RAF.
        projected=[];labels.replaceChildren();labelElements.clear();keyboardIndex=-1;
        for(const id of [...pointers.keys()])if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);
        pointers.clear();gesture=null;canvas.classList.remove('panning');onHover?.(null);
        canvas.dataset.renderedNodes='0';
        clearLearningOverlay();
        if(gpu){gpu.gl.clearColor(0,0,0,0);gpu.gl.clear(gpu.gl.COLOR_BUFFER_BIT|gpu.gl.DEPTH_BUFFER_BIT);}
        else if(ctx){ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);}
      }else if(!Number.isInteger(keyboardIndex)||keyboardIndex>=nodes.length)keyboardIndex=-1;
      requestDraw();
    },
    reset,zoom,
    setSpinning(value){spinning=!!value&&!reducedMotion.matches;lastFrame=0;requestDraw();return spinning;},
    focus(id){const p=nodes.find(n=>n.id===id)?.position;if(!p)return;const screen=projectPoint3D(p,camera,width,height);camera.panX+=width/2-screen.x;camera.panY+=height/2-screen.y;changed();},
    diagnostics(){return{dimensions:3,renderer:gpu?'webgl':'canvas-perspective',camera:{...camera},renderedNodes:nodes.length,renderedEdges:edges.length,sceneVersion,frames:renderCount,lastFrameMs:elapsed,spinning,
      learningLens,learningRings:learningPlan.rings.length,learningCompact:learningPlan.compact.length,
      selectedScreen:projected.find(p=>p.node.id===selectedId)?(()=>{const p=projected.find(p=>p.node.id===selectedId);return{x:p.x,y:p.y,depth:p.depth};})():null};},
    dispose(){disposed=true;observer.disconnect();if(pending)cancelAnimationFrame(pending);labels.replaceChildren();labelElements.clear();clearLearningOverlay();learningCanvas.remove();gpu?.gl.deleteBuffer(gpu.buffer);gpu?.gl.deleteProgram(gpu.program);}
  };
}
