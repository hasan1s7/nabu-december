import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPoint3D} from '../public/map-renderer-3d.mjs';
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
