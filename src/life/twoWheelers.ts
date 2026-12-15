import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Builder, type V3 } from "../world/geom";
import { batch, upload, vehicleShade } from "../world/instances";
import { coat, form, head, shoe, tops } from "./figures";

export type Kind = "scooter" | "moto";
const C = (hex: number) => new THREE.Color(hex);
const ink = C(0x25272b), rubber = C(0x19191a), metal = C(0x909593), cream = C(0xf3ebda);
const red = C(0xc2412d), green = C(0x328861), blue = C(0x304963), denim = C(0x313848);
const skin = C(0xd49874), white = C(0xffffff), brake = C(0xff3220), indicator = C(0xffac21);
const builder = () => new Builder({ wall:false, pat:false });
const tube = new THREE.CylinderGeometry(0.89,1,1,6);
function bar(b: Builder, a: V3, end: V3, r: number, color: THREE.Color) {
  const p = new THREE.Vector3(...a), d = new THREE.Vector3(...end).sub(p);
  const length = d.length();
  p.addScaledVector(d,0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());
  b.add(tube,new THREE.Matrix4().compose(p,q,new THREE.Vector3(r,length,r)),color);
}

function leg(moto: boolean, side: number, down: boolean) {
  const b = builder();
  const y = down ? 0 : moto ? 0.32 : 0.15, z = down ? -0.16 : moto ? 0.145 : -0.29+side*0.095;
  const x = side*(down ? 0.33 : moto ? 0.195 : 0.059);
  const knee: V3 = [x,moto ? (down ? 0.44 : 0.68) : 0.59,down ? 0.04 : moto ? 0.31 : z+0.1];
  bar(b,[side*0.108,moto ? 0.84 : 1.02,moto ? -0.14 : -0.26],knee,0.103,denim);
  bar(b,knee,[x,y+0.06,z],0.083,denim);
  return mergeGeometries([b.build(),shoe().translate(x,y,z)]);
}

// Neutral fabric takes an instance colour. The rest of the rider, chassis
// and box keep their own trim, all in the same flat-shaded batch.
function body(moto: boolean, far: boolean) {
  const b = builder(), waist = moto ? 0.825 : 1.01, z = moto ? -0.13 : -0.25;
  const y = waist+0.619, nose = z+0.142, grip = moto ? 0.51 : 0.486, h = moto ? 1.055 : 1.17;
  if (moto) {
    if (far) b.box(0,0.97,-0.8,1,0,0.26,0.2,0.35,red);
    else {
      b.box(0,0.755,-0.78,1,0,0.26,0.04,0.399,ink);
      for (const s of [-1,1]) {
        b.box(0,0.97,-0.8+s*0.35,1,0,0.249,0.19,0.015,red);
        b.box(s*0.25,0.97,-0.8,1,0,0.015,0.19,0.365,red);
        b.box(s*0.25,1.155,-0.8,1,0,0.021,0.018,0.37,ink);
        b.box(0,1.155,-0.8+s*0.35,1,0,0.24,0.018,0.02,ink);
        bar(b,[s*0.086,0.28,-0.6],[s*0.096,0.69,-0.35],0.03,metal);
        bar(b,[s*0.085,0.28,0.62],[s*0.085,1.05,grip],0.029,metal);
        b.box(s*0.163,0.29,0.15,1,0,0.084,0.026,0.053,ink);
        bar(b,[s*0.21,h,grip],[s*0.32,h+0.17,grip+0.06],0.013,ink);
        b.box(s*0.32,h+0.18,grip+0.06,1,0,0.06,0.039,0.022,metal);
      }
      form(b,blue,[[0.46,0.115,0.3,0.23],[0.68,0.207,0.24,0.26],[0.79,0.14,0.15,0.26]]);
      b.box(0,0.89,0.61,1,0,0.12,0.08,0.06,cream);
      b.box(0,0.659,-0.79,1,0,0.124,0.043,0.03,red);
    }
    b.box(0,0.47,-0.13,1,0,0.114,0.174,0.48,blue);
    b.box(0,0.692,-0.28,1,0,0.14,0.059,0.391,ink);
  } else {
    b.box(0,0.12,0,1,0,0.103,0.029,0.49,green,ink);
    bar(b,[0,0.1,0.5],[0,h,grip],0.033,green);
    b.box(0,0.21,-0.499,1,0,0.052,0.024,0.111,red);
    if (!far) b.box(0,h-0.079,grip+0.036,1,0,0.045,0.028,0.018,cream);
  }
  const w = moto ? 0.28 : 0.22;
  b.box(0,h,grip,1,0,w+0.06,0.02,0.022,ink);
  if (far) {
    b.box(0,waist+0.218,z+0.05,1,0,0.23,0.274,0.148,white);
    b.box(0,y,nose,1,0,0.14,0.16,0.14,cream);
    b.box(0,waist*0.57,z,1,0,0.127,waist*0.42,0.112,ink);
    for (const s of [-1,1]) {
      const r = moto ? 0.28 : 0.1;
      b.add(tube,new THREE.Matrix4().makeRotationZ(Math.PI/2).scale(new THREE.Vector3(r,r*0.48,r)).setPosition(0,r,s*(moto ? 0.61 : 0.5)),rubber);
    }
    return b.build();
  }
  for (const s of [-1,1]) {
    const elbow: V3 = [s*0.268,waist+0.205,z+0.254];
    bar(b,[s*0.19,waist+0.427,z+0.09],elbow,0.094,white);
    bar(b,elbow,[s*w,h+0.018,grip-0.023],0.071,white);
    b.box(s*w,h+0.012,grip,1,0,0.054,0.043,0.057,moto ? ink : skin);
  }
  form(b,moto ? cream : green,[[y+0.045,0.177,0.188,nose],[y+0.143,0.166,0.181,nose],[y+0.21,0.089,0.101,nose]],10);
  form(b,moto ? blue : ink,[[y+(moto ? -0.044 : 0.038),0.177,0.197,nose+0.003],[y+0.071,0.181,0.195,nose+0.003]],10);
  const face = head(0,true), colors = face.attributes.color;
  for (let i=0;i<colors.count;i++) {
    const v = colors.getX(i);
    if (v === colors.getY(i) && v === colors.getZ(i)) colors.setXYZ(i,v*skin.r,v*skin.g,v*skin.b);
  }
  return mergeGeometries([b.build(),coat(moto ? 3 : 2).rotateX(0.208).translate(0,waist,z),
    face.translate(0,y,nose), leg(moto,1,false)]);
}

function wheel() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(1,1,0.44,12).rotateZ(Math.PI/2),new THREE.Matrix4(),rubber);
  for (const s of [-1,1]) for (let i=0;i<3;i++) {
    const y = Math.cos(i*Math.PI/3)*0.7, z = Math.sin(i*Math.PI/3)*0.7;
    bar(b,[s*0.22,y,z],[s*0.22,-y,-z],0.071,metal);
  }
  return b.build();
}

export class RideModels {
  private near: THREE.InstancedMesh[];
  private far: THREE.InstancedMesh[];
  private feet: THREE.InstancedMesh[];
  private wheels: THREE.InstancedMesh;
  private logos: THREE.InstancedMesh;
  private lights: THREE.InstancedMesh;
  private shade: THREE.InstancedMesh;
  private batches: THREE.InstancedMesh[];
  private pose = new THREE.Matrix4();
  private part = new THREE.Matrix4();
  private rot = new THREE.Euler(0,0,0,"YXZ");
  private scale = new THREE.Vector3();

  constructor(group: THREE.Group, n: number, decal: THREE.Material) {
    const pair = [false,true];
    this.near = pair.map(m => batch(group,body(m,false),n));
    this.far = pair.map(m => batch(group,body(m,true),n));
    this.feet = pair.flatMap(m => pair.map(down => batch(group,leg(m,-1,down),n)));
    this.wheels = batch(group,wheel(),2*n);
    this.shade = vehicleShade(group,n);
    this.lights = batch(group,new THREE.BoxGeometry(),n*2,new THREE.MeshBasicMaterial());
    const labels = [-1,0,1].map(s => new THREE.PlaneGeometry(0.262,0.307)
      .rotateY(s ? s*Math.PI/2 : Math.PI).translate(s*0.267,0.969,s ? -0.8 : -1.167));
    this.logos = batch(group,mergeGeometries(labels),n,decal);
    this.batches = [...this.near,...this.far,...this.feet,this.wheels,this.logos,this.lights,this.shade];
  }
  begin() { for (const mesh of this.batches) mesh.count = 0; }
  end() { for (const mesh of this.batches) upload(mesh); }

  draw(kind: Kind, tint: number, base: THREE.Matrix4, far: boolean, roll: number, steer: number,
    slope: number, stopped: boolean, braking: boolean, blink: number) {
    const moto = kind === "moto", index = Number(moto);
    const mesh = (far ? this.far : this.near)[index];
    const pose = this.pose.makeRotationFromEuler(this.rot.set(-slope,0,-steer*0.48)).premultiply(base);
    mesh.setColorAt(mesh.count,tops[tint%tops.length]);
    mesh.setMatrixAt(mesh.count++,pose);
    if (far) return;
    const foot = this.feet[index*2+Number(stopped)];
    foot.setMatrixAt(foot.count++,pose);
    if (moto) this.logos.setMatrixAt(this.logos.count++,pose);
    const m = this.part, r = moto ? 0.28 : 0.1;
    for (const sign of [-1,1]) {
      m.makeRotationFromEuler(this.rot.set(roll,sign > 0 ? steer : 0,0)).scale(this.scale.setScalar(r));
      m.setPosition(0,r,moto ? sign*0.61+0.01 : sign*0.5).premultiply(pose);
      this.wheels.setMatrixAt(this.wheels.count++,m);
    }
    m.makeRotationX(-slope).scale(this.scale.set(moto ? 0.51 : 0.31,1,moto ? 1.34 : 0.84)).premultiply(base);
    m.elements[13] += 0.026;
    this.shade.setMatrixAt(this.shade.count++,m);
    for (let i=0;i<2;i++) {
      if (i ? !blink || !moto : !braking) continue;
      m.makeScale(i ? 0.07 : moto ? 0.219 : 0.092,0.052,0.044);
      m.setPosition(i ? blink*0.162 : 0,moto ? 0.66 : 0.212,moto ? -0.816 : -0.605).premultiply(pose);
      this.lights.setColorAt(this.lights.count,i ? indicator : brake);
      this.lights.setMatrixAt(this.lights.count++,m);
    }
  }
}
