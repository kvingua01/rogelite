import { Box3, PerspectiveCamera, Vector3 } from 'three'

const sensitivityKey='cursed-knight-look-sensitivity'
export class FirstPersonInput {
 yaw=Math.PI
 pitch=-.08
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
  this.pitch=Math.max(-1.42,Math.min(1.42,this.pitch-event.movementY*.003*this.sensitivity))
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

export class EyeCamera {
 readonly camera=new PerspectiveCamera(62,16/9,.5,960)
 readonly forward=new Vector3()
 readonly blockers:Box3[]=[]
 private readonly target=new Vector3()
 setDirection(yaw:number,pitch:number){
  this.forward.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
 }
 follow(x:number,z:number,dodge:number,dt:number,snap:boolean){
  const eye=this.camera.position
  const height=17-1.4*Math.sin(Math.PI*dodge)
  eye.set(x,snap?height:eye.y+(height-eye.y)*(1-Math.exp(-dt/45)),z)
  this.camera.lookAt(this.target.copy(eye).add(this.forward))
  this.camera.updateMatrixWorld()
 }
}
