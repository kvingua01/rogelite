import { Box3, PerspectiveCamera, Ray, Vector3 } from 'three'

const sensitivityKey='cursed-knight-look-sensitivity'
export class ThirdPersonInput {
 yaw=Math.PI
 pitch=-.17
 sensitivity=1
 private held=false
 private pressed=false
 private wasLocked=false
 private releasing=false
 constructor(private host:HTMLElement,private canPlay:()=>boolean,private pause:()=>void,private switchWeapon:()=>void){
  try{
   const value=Number(localStorage.getItem(sensitivityKey))
   if(value>=.25&&value<=3)this.sensitivity=value
  }catch{/* Use the default. */}
  host.addEventListener('mousedown',this.capture,true)
  document.addEventListener('mousedown',this.mouseDown)
  document.addEventListener('mouseup',this.mouseUp)
  document.addEventListener('mousemove',this.look)
  document.addEventListener('wheel',this.wheel,{passive:false})
  document.addEventListener('pointerlockchange',this.changed)
 }
 get locked(){return document.pointerLockElement===this.host}
 setSensitivity(value:number){
  this.sensitivity=Math.min(3,Math.max(.25,value))
  try{localStorage.setItem(sensitivityKey,String(this.sensitivity))}catch{/* Apply for this session. */}
 }
 private capture=(event:MouseEvent)=>{
  if(event.button!==0||this.locked||!this.canPlay())return
  event.stopImmediatePropagation()
  try{void Promise.resolve(this.host.requestPointerLock()).catch(()=>{})}catch{/* Another click can retry. */}
 }
 private mouseDown=(event:MouseEvent)=>{
  if(event.button!==0||!this.locked||!this.canPlay())return
  this.held=true
  this.pressed=true
 }
 private mouseUp=(event:MouseEvent)=>{if(event.button===0)this.held=false}
 get attacking(){
  const active=this.held||this.pressed
  this.pressed=false
  return active
 }
 private wheel=(event:WheelEvent)=>{
  if(!this.locked||!this.canPlay())return
  event.preventDefault()
  this.switchWeapon()
 }
 private look=(event:MouseEvent)=>{
  if(!this.locked||!this.canPlay())return
  this.yaw=(this.yaw-event.movementX*.003*this.sensitivity)%(Math.PI*2)
  this.pitch=Math.max(-.92,Math.min(.58,this.pitch-event.movementY*.003*this.sensitivity))
 }
 private changed=()=>{
  if(this.wasLocked&&!this.locked&&!this.releasing&&this.canPlay())this.pause()
  this.wasLocked=this.locked
  this.releasing=false
  this.held=this.pressed=false
 }
 release(){
  this.held=this.pressed=false
  if(!this.locked)return
  this.releasing=true
  document.exitPointerLock()
 }
 movement(right:number,back:number){
  if(!this.locked)return {x:0,y:0}
  return {x:-Math.cos(this.yaw)*right-Math.sin(this.yaw)*back,y:Math.sin(this.yaw)*right-Math.cos(this.yaw)*back}
 }
 dispose(){
  this.release()
  this.host.removeEventListener('mousedown',this.capture,true)
  document.removeEventListener('mousedown',this.mouseDown)
  document.removeEventListener('mouseup',this.mouseUp)
  document.removeEventListener('mousemove',this.look)
  document.removeEventListener('wheel',this.wheel)
  document.removeEventListener('pointerlockchange',this.changed)
 }
}

export class ChaseCamera {
 readonly camera=new PerspectiveCamera(57,16/9,.8,960)
 readonly forward=new Vector3()
 readonly pivot=new Vector3()
 readonly blockers:Box3[]=[]
 private readonly desired=new Vector3()
 private readonly ray=new Ray()
 private readonly hit=new Vector3()
 private readonly direction=new Vector3()
 private distance=74
 setDirection(yaw:number,pitch:number){
  this.forward.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
 }
 follow(x:number,z:number,dt:number,snap:boolean){
  this.desired.set(x,19,z)
  if(snap||this.pivot.distanceToSquared(this.desired)>900)this.pivot.copy(this.desired)
  else this.pivot.lerp(this.desired,1-Math.exp(-dt/48))
  const yawLength=Math.hypot(this.forward.x,this.forward.z)
  this.direction.copy(this.forward).multiplyScalar(-74)
  this.direction.x-=9*this.forward.z/yawLength
  this.direction.z+=9*this.forward.x/yawLength
  let available=this.direction.length()
  this.direction.normalize()
  this.ray.set(this.pivot,this.direction)
  if(this.direction.y<0)available=Math.min(available,(this.pivot.y-3)/-this.direction.y)
  for(const block of this.blockers){
   if(block.containsPoint(this.pivot))continue
   if(this.ray.intersectBox(block,this.hit))available=Math.min(available,Math.max(1,this.hit.distanceTo(this.pivot)-2))
  }
  this.distance=snap||available<this.distance?available:this.distance+(available-this.distance)*(1-Math.exp(-dt/100))
  this.camera.position.copy(this.pivot).addScaledVector(this.direction,this.distance)
  this.desired.copy(this.camera.position).add(this.forward)
  this.camera.lookAt(this.desired)
  this.camera.updateMatrixWorld()
 }
}
