import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPoint3D,createMapRenderer3D} from '../public/vocabulary-map/map-renderer-3d.mjs';
const camera={yaw:0,pitch:0,distance:3,panX:0,panY:0};
test('perspective gives nearer words greater screen separation and size',()=>{
  const near=projectPoint3D({x:.5,y:.25,z:1},camera,1000,700);
  const far=projectPoint3D({x:.5,y:.25,z:-1},camera,1000,700);
  assert.ok(near.x-500>far.x-500);assert.ok(350-near.y>350-far.y);
  assert.equal(near.scale/far.scale,2);assert.ok(near.depth<far.depth);
});
test('quarter orbit reveals depth as a lateral dimension',()=>{
  const a={x:0,y:0,z:.6},b={x:0,y:0,z:-.6};
  assert.equal(projectPoint3D(a,camera,800,600).x,projectPoint3D(b,camera,800,600).x);
  const turned={...camera,yaw:Math.PI/2};
  assert.ok(projectPoint3D(a,turned,800,600).x>400);
  assert.ok(projectPoint3D(b,turned,800,600).x<400);
});
test('pan translates screen positions without changing depth or scale',()=>{
  const point={x:.3,y:-.2,z:.4};const before=projectPoint3D(point,camera,800,600);
  const after=projectPoint3D(point,{...camera,panX:43,panY:-17},800,600);
  assert.equal(after.x-before.x,43);assert.equal(after.y-before.y,-17);
  assert.equal(after.depth,before.depth);assert.equal(after.scale,before.scale);
});
test('projection marks points behind the camera invisible without infinite coordinates',()=>{
  const p=projectPoint3D({x:1,y:1,z:3},camera,800,600);
  assert.equal(p.visible,false);for(const key of ['x','y','depth','scale'])assert.ok(Number.isFinite(p[key]));
});
test('a camera orbit preserves source world coordinates',()=>{
  const point=Object.freeze({x:.1,y:.2,z:.3});
  for(let i=0;i<20;i++)projectPoint3D(point,{...camera,yaw:i*.2,pitch:i*.1},400,700);
  assert.deepEqual(point,{x:.1,y:.2,z:.3});
});

function rendererFixture(webgl) {
  const frames = new Map(), created = [], globals = new Map(); let frameId = 0, resize;
  const ctx = () => ({clearCount: 0, bitmapMarks: 0, setTransform() {}, clearRect() { this.clearCount++;this.bitmapMarks=0; }, save() {}, restore() {}, beginPath() {},
    moveTo() {}, lineTo() {}, stroke() {this.bitmapMarks++;}, fill() {this.bitmapMarks++;}, arc() {}, setLineDash() {}});
  const gl = new Proxy({COMPILE_STATUS: 1, LINK_STATUS: 2, VERTEX_SHADER: 3, FRAGMENT_SHADER: 4,
    ARRAY_BUFFER: 5, FLOAT: 6, BLEND: 7, SRC_ALPHA: 8, ONE_MINUS_SRC_ALPHA: 9, COLOR_BUFFER_BIT: 16,
    DEPTH_BUFFER_BIT: 32, POINTS: 33, LINES: 34, DYNAMIC_DRAW: 35,
    getShaderParameter: () => true, getProgramParameter: () => true, getAttribLocation: () => 0},
    {get(target, key) { return key in target ? target[key] : () => ({}); }});
  class Element {
    constructor(type) { this.type=type;this.dataset={};this.children=[];this.attributes={};this.style={setProperty(){}};
      this.classList={add(){},remove(){},toggle(){}};this.context=ctx();this.parentElement={querySelector:()=>null};created.push(this); }
    get width() {return this.pixelWidth;}
    set width(value) {this.pixelWidth=value;this.context.bitmapMarks=0;}
    get height() {return this.pixelHeight;}
    set height(value) {this.pixelHeight=value;this.context.bitmapMarks=0;}
    getContext(kind) { return kind==='2d'?this.context:kind==='webgl'&&this.type==='base'&&webgl?gl:null; }
    getBoundingClientRect() { return {width:800,height:600,left:0,top:0}; }
    addEventListener() {} setAttribute(key,value) { this.attributes[key]=value; }
    before(element) { this.beforeElement=element; }
    append(element) { this.children.push(element);element.parent=this; }
    replaceChildren() { this.children=[]; }
    remove() { this.removed=true;if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this); }
    hasPointerCapture() { return false; }
  }
  function set(key,value) { globals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value}); }
  set('document',{hidden:false,createElement:type=>new Element(type),addEventListener(){}});
  set('matchMedia',()=>({matches:false}));set('devicePixelRatio',1);
  set('ResizeObserver',class { constructor(callback){resize=callback;}observe(){} disconnect(){} });
  set('requestAnimationFrame',callback=>{frames.set(++frameId,callback);return frameId;});
  set('cancelAnimationFrame',id=>frames.delete(id));
  const canvas=new Element('base'),labels=new Element('labels'),renderer=createMapRenderer3D({canvas,labels});
  return {renderer,canvas,labels,overlay:labels.beforeElement,
    resize() {resize();},
    frame() { const callbacks=[...frames.values()];frames.clear();for(const callback of callbacks)callback(100); },
    cleanup() { renderer.dispose();for(const [key,descriptor] of globals)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]; }};
}

for(const webgl of [false,true]) test(`${webgl?'WebGL':'Canvas'} learner glyphs clear immediately when an account scene is emptied`,()=>{
  const fixture=rendererFixture(webgl);
  try{
    const {renderer,overlay,labels}=fixture;
    renderer.setScene({nodes:[{id:'word',label:'water',languageName:'English',color:'#75abcc',position:{x:0,y:0,z:0},
      learningBadge:{recognition:'independent',recall:'assisted',production:'unassessed',due:true}}],edges:[],selectedId:'word',learningLens:'recall'});
    fixture.frame();
    assert.equal(renderer.diagnostics().renderer,webgl?'webgl':'canvas-perspective');
    assert.equal(renderer.diagnostics().learningRings,1);assert.equal(overlay.dataset.rings,'1');
    assert.equal(overlay.attributes['aria-hidden'],'true');assert.match(overlay.style.cssText,/pointer-events:none/);
    assert.match(labels.children[0].attributes['aria-label'],/Recognition: independent evidence; Recall: assisted evidence/);
    assert.match(labels.children[0].attributes['aria-label'],/review due/);
    assert.ok(overlay.context.bitmapMarks>0,'evidence arcs and clock are painted');
    if(!webgl)assert.ok(fixture.canvas.context.bitmapMarks>0,'base points and grid are painted');
    const overlayMarks=overlay.context.bitmapMarks,baseMarks=fixture.canvas.context.bitmapMarks;
    fixture.resize();
    assert.equal(overlay.context.bitmapMarks,overlayMarks,'unchanged resize must retain the overlay bitmap');
    assert.equal(fixture.canvas.context.bitmapMarks,baseMarks,'unchanged resize must retain the base bitmap');
    const clears=overlay.context.clearCount;
    renderer.setScene({nodes:[],edges:[],selectedId:null});
    // No queued animation frame executes before these assertions. Background
    // tabs must not leave prior-account rings, labels or diagnostics visible.
    assert.equal(overlay.context.clearCount,clears+1);assert.equal(overlay.dataset.rings,'0');
    assert.equal(renderer.diagnostics().learningRings,0);assert.equal(renderer.diagnostics().learningCompact,0);
    assert.equal(labels.children.length,0);
    renderer.dispose();assert.equal(overlay.removed,true);
  }finally{fixture.cleanup();}
});
