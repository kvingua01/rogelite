import { floorMonsters, type MonsterId } from './floor-monsters'
import {
 AmbientLight, Box3, BoxGeometry, CanvasTexture, CircleGeometry, CylinderGeometry,
 DirectionalLight, DoubleSide, Fog, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial,
 MeshLambertMaterial, NearestFilter, NearestMipmapNearestFilter,
 PerspectiveCamera, Plane, PlaneGeometry, Ray, RepeatWrapping, RingGeometry, Scene, SRGBColorSpace,
 TorusGeometry, Vector3, WebGLRenderer, type BufferGeometry, type Material,
} from 'three'
import { circleWarningColor, H, tones, W } from './art'
import { castleHeight, castleWidth, stationPoint, stations } from './castle'
import type { Combat } from './combat'
import { floors } from './dungeon'
import type { Weapon } from './data'
import { EyeCamera, FirstPersonInput } from './first-person'

const elements:Record<string,number>={fire:0xff9167,poison:0x9bda85,frost:0x9bddff,lightning:0xffdc77,shadow:0xd29bf5}
const wall=0x79717f
const cloth=0x913945
const tileColors=[0x847281,0x607861,0x986451,0x604483]
const ground=new Plane(new Vector3(0,1,0),0)
type Model={root:Group;limbs?:Group[];weapon?:Group}
type Marker={mesh:Mesh<BufferGeometry,MeshBasicMaterial>}
type Property<T> = T extends (infer Item)[] ? Item : never
type Foe=Property<Combat['foes']>

// Gameplay x/y maps directly to world x/z. All gameplay and collision stay in Phaser.
export class ExperimentalRenderer {
 readonly scene=new Scene()
 readonly eye=new EyeCamera()
 readonly camera=this.eye.camera
 readonly controls:FirstPersonInput
 readonly renderer:WebGLRenderer
 private readonly world=new Group()
 private readonly actors=new Group()
 private readonly fx=new Group()
 private readonly materials=new Map<number,MeshLambertMaterial>()
 private readonly floorMaterials=new Map<string,MeshLambertMaterial>()
 private readonly textures:CanvasTexture[]=[]
 private readonly cube=new BoxGeometry(1,1,1)
 private readonly stone=new IcosahedronGeometry(1,0)
 private readonly cylinder=new CylinderGeometry(1,1,1,8)
 private readonly disc=new CircleGeometry(1,32).rotateX(-Math.PI/2)
 private readonly ring=new RingGeometry(.9,1,48).rotateX(-Math.PI/2)
 private readonly arc=new RingGeometry(.91,1,22,1,-.82,1.64).rotateX(Math.PI/2)
 private readonly floorPlane=new PlaneGeometry(1,1).rotateX(-Math.PI/2)
 private readonly torus=new TorusGeometry(1,.12,5,14)
 private readonly aimRay=new Ray()
 private readonly aimHit=new Vector3()
 private readonly aimTarget=new Vector3()
 private readonly targetBounds=new Box3()
 private readonly display=document.createElement('div')
 private readonly aimDot=document.createElement('span')
 private readonly dodgeMeter=document.createElement('progress')
 private readonly pointerPrompt=document.createElement('span')
 private readonly doorPrompt=document.createElement('span')
 private readonly circlePrompt=document.createElement('span')
 private readonly projected=new Vector3()
 private readonly actorsByFoe=new Map<Foe,Model>()
 private readonly enemyPools=new Map<string,Model[]>()
 private readonly markers:Marker[]=[]
 private readonly shots:Mesh<BufferGeometry,MeshBasicMaterial>[]=[]
 private readonly drops:Group[]=[]
 private readonly labels=document.createElement('div')
 private readonly handsScene=new Scene()
 private readonly handsCamera=new PerspectiveCamera(54,16/9,.4,120)
 private readonly hands=new Group()
 private readonly heldWeapon=new Group()
 private readonly supportHand=new Group()
 private currentWeapon?:Weapon
 private revision=-1
 private previousMode=''
 private lastTime=0
 private markerCount=0
 private failed=false

 constructor(private readonly source:Combat,private readonly host:HTMLElement,private readonly fallback:()=>void,pause:()=>void){
  this.renderer=new WebGLRenderer({antialias:false,powerPreference:'high-performance',alpha:false})
  this.controls=new FirstPersonInput(host,()=>source.mode!=='cover'&&!source.bridge.paused,pause,()=>source.bridge.switchWeapon())
  this.scene.fog=new Fog(0x14121d,170,540)
  this.display.className='first-person-hud'
  this.aimDot.className='first-person-crosshair'
  this.dodgeMeter.className='first-person-dodge'
  this.dodgeMeter.max=1
  this.dodgeMeter.setAttribute('aria-label','Dodge ready')
  this.pointerPrompt.className='first-person-capture'
  this.pointerPrompt.textContent='Click to capture mouse'
  this.doorPrompt.className='first-person-door'
  this.circlePrompt.className='first-person-circle-warning'
  this.circlePrompt.textContent='Move out of the red circle'
  this.circlePrompt.hidden=true
  this.display.append(this.aimDot,this.dodgeMeter,this.pointerPrompt,this.doorPrompt,this.circlePrompt)
  this.renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1))
  this.renderer.setSize(960,540,false)
  this.renderer.setClearColor(0x14121d)
  this.renderer.domElement.className='experimental-world'
  this.renderer.domElement.setAttribute('aria-hidden','true')
  this.renderer.domElement.addEventListener('webglcontextlost',this.onContextLost)
  this.labels.className='experimental-labels'
  this.labels.setAttribute('aria-hidden','true')
  this.scene.add(this.world,this.actors,this.fx,new AmbientLight(0xded0e3,1.45))
  const key=new DirectionalLight(0xffd4a4,2.15)
  key.position.set(-180,300,70)
  this.scene.add(key)
  this.renderer.info.autoReset=false
  this.hands.add(this.heldWeapon,this.supportHand)
  this.block(this.hands,0x66768d,1,-5,0,5,9,4).rotation.x=-.58
  this.block(this.hands,0xabb9cb,0,-1,0,4,4,4)
  this.block(this.supportHand,0x66768d,-1,-4,-1,4,9,4).rotation.x=-.7
  this.block(this.supportHand,0xabb9cb,0,0,0,3.7,3.7,3.7)
  this.supportHand.position.set(-5,3,-1)
  this.handsScene.add(this.hands,new AmbientLight(0xf4e4e5,2.45))
  this.handsCamera.updateMatrixWorld()
  this.host.append(this.renderer.domElement,this.labels,this.display)
 }
 private readonly onContextLost=(event:Event)=>{
  event.preventDefault()
  this.failed=true
  this.fallback()
 }
 get attacking(){return this.controls.attacking}
 movement(x:number,y:number){return this.controls.movement(x,y)}
 aim(){
  const {player,foes}=this.source
  this.eye.setDirection(this.controls.yaw,this.controls.pitch)
  const forward=this.eye.forward
  const ray=this.aimRay.set(this.aimTarget.set(player.x,this.camera.position.y,player.y),forward)
  let nearest=ray.intersectPlane(ground,this.aimHit)?Math.min(430,this.aimHit.distanceTo(ray.origin)):430
  for(const box of this.eye.blockers){
   if(!box.containsPoint(ray.origin)&&ray.intersectBox(box,this.aimHit))
    nearest=Math.min(nearest,this.aimHit.distanceTo(ray.origin))
  }
  for(const foe of foes){
   if(foe.hp<=0)continue
   this.targetBounds.min.set(foe.x-foe.radius*.75,0,foe.y-foe.radius*.75)
   this.targetBounds.max.set(foe.x+foe.radius*.75,22*foe.radius/8,foe.y+foe.radius*.75)
   if(ray.intersectBox(this.targetBounds,this.aimHit))nearest=Math.min(nearest,this.aimHit.distanceTo(ray.origin))
  }
  const yaw=this.controls.yaw
  const heading=Math.atan2(Math.cos(yaw),Math.sin(yaw))
  let muzzle={x:player.x+Math.sin(yaw)*7-Math.cos(yaw)*3,y:player.y+Math.cos(yaw)*7+Math.sin(yaw)*3}
  if(!this.source.arenaSight(player,muzzle)||!this.source.arenaOpen(muzzle,1)||muzzle.x<19||muzzle.x>W-19||muzzle.y<19||muzzle.y>H-19)muzzle={x:player.x,y:player.y}
  const dx=player.x+forward.x*nearest-muzzle.x,dz=player.y+forward.z*nearest-muzzle.y
  const angle=nearest<9?heading:Math.atan2(dz,dx)
  const pitch=Math.atan2(ray.origin.y+forward.y*nearest-13,Math.max(1,Math.hypot(dx,dz)))
  return {angle:this.source.bridge.slot===0?heading:angle,pitch,heading,muzzle}
 }
 private obstacle(x:number,y:number,z:number,w:number,h:number,d:number){
  this.eye.blockers.push(new Box3(new Vector3(x-w/2-1.4,y-h/2-1.4,z-d/2-1.4),new Vector3(x+w/2+1.4,y+h/2+1.4,z+d/2+1.4)))
 }
 private material(color:number){
  let material=this.materials.get(color)
  if(!material){material=new MeshLambertMaterial({color});this.materials.set(color,material)}
  return material
 }
 private mesh(parent:Group,geometry:BufferGeometry,color:number,x:number,y:number,z:number,w:number,h:number,d:number){
  const mesh=new Mesh(geometry,this.material(color))
  mesh.position.set(x,y,z)
  mesh.scale.set(w,h,d)
  parent.add(mesh)
  return mesh
 }
 private block(parent:Group,color:number,x:number,y:number,z:number,w:number,h:number,d:number){
  if(parent===this.world&&color===wall)this.obstacle(x,y,z,w,h,d)
  return this.mesh(parent,this.cube,color,x,y,z,w,h,d)
 }
 private floor(x:number,z:number,w:number,d:number,color:number,tile:number,elevation=-.15){
  const id=[color,w,d,tile].join(':')
  let material=this.floorMaterials.get(id)
  if(!material){
   const texture=document.createElement('canvas')
   texture.width=texture.height=32
   const ctx=texture.getContext('2d')!
   ctx.fillStyle='#929292'
   ctx.fillRect(0,0,32,32)
   for(let row=0;row<2;row++)for(let col=0;col<2;col++){
    const x=col*16,y=row*16
    ctx.fillStyle=['#d6d6d6','#c8c8c8','#c0c0c0','#cecece'][row*2+col]
    ctx.fillRect(x+1,y+1,15,15)
    ctx.fillStyle='#ebebeb'
    ctx.fillRect(x+1,y+1,14,1)
    for(let k=0;k<9;k++){
     ctx.fillStyle=k%3===0?'#a9a9a9':'#bbbbbb'
     ctx.fillRect(x+2+(k*7+row)%13,y+3+(k*5+col)%11,k%3+1,1)
    }
   }
   const map=new CanvasTexture(texture)
   map.colorSpace=SRGBColorSpace
   map.magFilter=NearestFilter
   map.minFilter=NearestMipmapNearestFilter
   map.wrapS=map.wrapT=RepeatWrapping
   map.repeat.set(w/tile,d/tile)
   this.textures.push(map)
   material=new MeshLambertMaterial({color,map})
   this.floorMaterials.set(id,material)
  }
  const slab=new Mesh(this.floorPlane,material)
  slab.position.set(x,elevation,z)
  slab.scale.set(w,1,d)
  this.world.add(slab)
 }
 private model(type:string,kind:number):Model{
  const root=new Group()
  const npc=type==='npc'
  const boss=type==='boss'
  const abyss=type==='abyss'
  const ghost=abyss&&kind===2
  const brute=abyss&&kind===3
  const armor=npc?kind:abyss?0x614388:tones[kind%tones.length]
  const trim=npc?0x60546c:boss?0xe4ad66:0x5b4d62
  const face=npc?0xc7a180:0x392e48
  const main=brute?1.32:1
  const body=this.block(root,armor,0,11.8,0,12*main,10,8)
  body.rotation.y=.06
  this.block(root,trim,0,8.6,3.8,12*main,2,1.8)
  this.block(root,armor,0,18,0,10,8,9)
  this.block(root,face,0,18.5,4.6,8,2.7,1)
  if(!npc){
   const glow=abyss?0xf0afff:0xffd27e
   for(const x of [-2.2,2.2])this.block(root,glow,x,18.5,5.25,1.25,1.15,.6)
  }
  if(boss)this.block(root,cloth,0,10,-4.6,11,12,2).rotation.x=-.12
  if(boss)for(const x of [-3.5,0,3.5])this.block(root,0xe4ad66,x,22,0,1.5,x?4:5,2)
  if(ghost)this.mesh(root,this.stone,0x875cba,0,5,0,7,8,6)
  const limbs:Group[]=[]
  for(const side of [-1,1]){
   const arm=new Group()
   arm.position.set(side*(7.3*main),14,0)
   this.block(arm,trim,0,-.6,0,4.5,4.5,5)
   this.block(arm,armor,0,-4,0,3.5,5,3.5)
   root.add(arm)
   if(!ghost){
    const leg=new Group()
    leg.position.set(side*3,7,0)
    this.block(leg,trim,0,-3.3,0,4,6.5,4)
    this.block(leg,armor,0,-6.3,1,4.6,2.6,5.6)
    root.add(leg)
    limbs.push(leg)
   }
  }
  const weapon=new Group()
  weapon.position.set(8,10,2.4)
  root.add(weapon)
  if(!npc){
   if(kind===1&&!boss)this.bow(weapon,0x673b72)
   else if(!ghost)this.sword(weapon,boss?0xf2ba65:0xb9a3b5,12)
  }
  return {root,limbs,weapon}
 }
 private sword(group:Group,tone:number,length:number){
  this.block(group,0x48313b,0,0,0,2,4,2)
  this.block(group,0xc89767,0,2,0,6,1.4,2)
  this.block(group,tone,0,length/2+3,0,2.5,length,1.6)
  this.mesh(group,this.cylinder,tone,0,length+3,0,1.25,2.3,.85)
 }
 private bow(group:Group,tone:number){
  const curve=this.mesh(group,this.torus,tone,0,3,0,5,8,1.5)
  curve.rotation.z=.15
  this.block(group,0xe1ccaa,-4.8,3,0,.55,12,.55)
 }
 private equip(weapon?:Weapon|null){
  if(weapon===this.currentWeapon)return
  this.currentWeapon=weapon??undefined
  const hand=this.heldWeapon
  hand.clear()
  if(!weapon)return
  const tone=weapon.effect?elements[weapon.effect]:0xd9e1eb
  if(weapon.slot&&/Bow/i.test(weapon.name))this.bow(hand,0xba805d)
  else if(/Crossbow/.test(weapon.name)){
   this.block(hand,0x8e6046,0,3,0,3,11,3)
   this.block(hand,tone,0,6,0,13,2,2)
   this.block(hand,0xdcc693,0,8,0,11,.55,.7)
  }else if(/Knives/.test(weapon.name)){
   this.sword(hand,tone,6)
   const second=new Group()
   second.position.x=-6;second.rotation.z=-.15
   this.sword(second,tone,5);hand.add(second)
  }else if(/Pike/.test(weapon.name)){
   this.block(hand,0x8c6c57,0,5,0,1.7,16,1.7)
   this.mesh(hand,this.stone,tone,0,15,0,2,5,1.2)
  }else if(/Hammer|Axe/.test(weapon.name)){
   this.block(hand,0x78523e,0,4,0,2,13,2)
   this.block(hand,tone,0,11,0,weapon.name.includes('Hammer')?8:6,4,4)
  }else if(/Wand|Staff/.test(weapon.name)){
   this.block(hand,0x9e725c,0,5,0,2,15,2)
   this.mesh(hand,this.stone,tone,0,13,0,3,3,3)
  }else this.sword(hand,tone,weapon.name.includes('Greatsword')?19:weapon.name.includes('Dagger')?5:10)
 }
 private doorway(x:number,z:number,eastWest:boolean,locked:boolean,hidden=false){
  const door=new Group()
  door.position.set(x,0,z)
  door.rotation.y=eastWest?Math.PI/2:0
  this.world.add(door)
  for(const side of [-1,1]){
   this.block(door,wall,side*13,12,0,5,24,7)
   this.block(door,0xada0a5,side*13,24,0,7,3,9)
  }
  this.block(door,wall,0,27,0,29,4,7)
  if(hidden||locked){
   this.block(door,hidden?wall:0x5d3344,0,6,0,23,12,4)
   if(!hidden)this.block(door,0xd48572,0,6,2.5,5,4,1)
  }else this.block(door,0xbb8a60,0,.55,0,22,1,8)
 }
 private chest(x:number,z:number,used:boolean,kind:string){
  this.block(this.world,0x30222f,x,3,z,24,6,15)
  const tint=used?0x62576c:kind==='Shop'?0x9c6570:0xa07752
  this.block(this.world,tint,x,8,z,24,5,15)
  this.block(this.world,tint,x,11,z+(used?-5:0),24,3,used?3:13)
  for(const offset of [-8,8])this.block(this.world,0xc9a06c,x+offset,9,z,1.6,7,15.5)
  if(!used)this.block(this.world,0xffcd77,x,7.5,z+7.8,3.5,4,1.6)
 }
 private portal(x:number,z:number){
  const rune=this.mesh(this.world,this.torus,0xb87de9,x,15,z,15,16,8)
  rune.rotation.z=.08
  this.block(this.world,0x644678,x,2,z,32,3,11)
  this.mesh(this.world,this.stone,0x382451,x,14,z,11,13,2.5)
 }
 private dungeon(){
  const {floor,room,rooms}=this.source.bridge
  this.floor(W/2,H/2,W+28,H+26,floors[floor].palettes[room.patch],32)
  const sides=new Set<string>()
  for(const id of room.neighbors){
   const other=rooms[id]
   const dx=other.x-room.x,dy=other.y-room.y
   sides.add(dx+','+dy)
   const x=W/2+dx*(W/2-10),z=H/2+dy*(H/2-10)
   const hidden=other.kind==='Secret'&&!other.seen
   this.doorway(x,z,!!dx,this.source.locked,hidden)
   const passage=new Group()
   passage.position.set(x+dx*12,0,z+dy*12)
   passage.rotation.y=Math.atan2(dx,dy)
   for(const side of [-1,1])this.block(passage,wall,side*13,13,0,4,26,25)
   this.block(passage,wall,0,27,0,30,4,26)
   this.block(passage,tileColors[floor],0,-.55,0,25,1,26)
   this.world.add(passage)
   if(this.source.locked||hidden)this.obstacle(x,12,z,dx?5:24,24,dx?24:5)
  }
  for(const side of [-1,1]){
   for(const x of [0,80,160,224,288,352,432,512]){
    const door=x===224||x===288
    const depth=side<0?10:H-10
    const len=door?34:72
    this.block(this.world,wall,x,16,depth,len,32,11)
    this.block(this.world,0x453a49,x,33,depth,len,3,17)
   }
   if(!sides.has('0,'+side))this.block(this.world,wall,W/2,16,side<0?10:H-10,40,32,11)
   const split=sides.has(side+',0')
   for(const [start,end] of split?[[16,H/2-20],[H/2+20,H-16]]:[[16,H-16]]){
    this.block(this.world,wall,side<0?9:W-9,16,(start+end)/2,9,32,end-start)
   }
  }
  for(const p of this.source.pillars){
   this.obstacle(p.x,9,p.y,p.r*2,18,p.r*2)
   this.mesh(this.world,this.cylinder,wall,p.x,8,p.y,p.r,16,p.r)
   this.mesh(this.world,this.cylinder,tileColors[floor],p.x,17,p.y,p.r+1,3,p.r+1)
  }
  for(const x of [50,120,391,462])for(const z of [31,H-31]){
   this.block(this.world,0x514452,x,3,z,7,5,7)
   this.mesh(this.world,this.stone,floor===3?0xc26bf0:0xf4a75d,x,8,z,3,5,3)
  }
  for(let i=0;i<9;i++){
   const x=32+(i*67+room.id*13)%447,z=i%2?45:239
   this.mesh(this.world,this.stone,tileColors[floor],x,1,z,4+i%4,2+i%3,3).rotation.y=i*.8
  }
  if(room.portal)this.portal(W/2,H/2)
  else if(!['Entry','Combat','Trap','Miniboss','Boss'].includes(room.kind))this.chest(W/2,H/2,room.used,room.kind)
 }
 private castle(){
  this.floor(castleWidth/2,castleHeight/2,castleWidth,castleHeight,0x5b655d,32)
  this.floor(castleWidth/2,267,castleWidth-34,80,0x7a6970,32,-.08)
  for(const s of stations){
   this.floor(s.x+s.w/2,s.y+s.h/2,s.w,s.h,s.color,32,0)
   this.floor(s.x+s.w/2,s.y+s.h/2,64,72,0x493442,22,.08)
   const back=s.south?s.y+11:s.y+s.h-11
   for(const x of [s.x+17,s.x+s.w-17]){
    this.block(this.world,0x594b58,x,7,back,7,14,7)
    this.mesh(this.world,this.stone,0xffbc77,x,15,back,3,5,3)
   }
   const npc=stationPoint(s)
   const model=this.model('npc',s.color)
   model.root.position.set(npc.x,0,npc.y)
   model.root.rotation.y=s.south?0:Math.PI
   this.world.add(model.root)
   const entry=s.south?s.y+s.h:s.y
   this.doorway(npc.x,entry,false,false)
   this.block(this.world,s.color,npc.x,21,entry,13,7,2)
   const sign=document.createElement('span')
   sign.textContent=s.name
   this.labels.append(sign)
   if(s.name==='Dungeon Gate')this.portal(npc.x+28,npc.y-14)
   else if(s.name==='Treasury'||s.name==='Blacksmith')this.chest(s.x+s.w-24,npc.y,false,s.name)
   else this.mesh(this.world,this.cylinder,0x9c7259,s.x+s.w-24,4,npc.y,6,8,6)
  }
  for(const rect of this.source.castleWalls){
   if(stations.some(s=>{
    const npc=stationPoint(s)
    return rect.w===12&&rect.h===16&&rect.x===npc.x-6&&rect.y===npc.y-8
   }))continue
   const x=rect.x+rect.w/2,z=rect.y+rect.h/2
   if(rect.x===484&&rect.y===270){
    this.block(this.world,0x877a86,x,3,z,rect.w,6,rect.h)
    this.block(this.world,0x497f8b,x,6.1,z,rect.w-8,.7,rect.h-8)
    this.block(this.world,0x9cc5c8,x-6,6.5,z-3,12,.5,1.8)
    continue
   }
   const isWall=rect.w>40||rect.h>40
   const tall=isWall?29:8
   this.block(this.world,isWall?wall:0x806550,x,tall/2,z,rect.w,tall,rect.h)
   if(!isWall)this.obstacle(x,tall/2,z,rect.w,tall,rect.h)
   this.block(this.world,isWall?0xa096a3:0xad8766,x,tall,z,rect.w+1,1.4,rect.h+1)
  }
  for(const side of [0,1]){
   this.block(this.world,wall,castleWidth/2,6,side*castleHeight,castleWidth,12,10)
   this.block(this.world,wall,side*castleWidth,6,castleHeight/2,10,12,castleHeight)
  }
 }
 private monsterModel(id:MonsterId):Model{
  const root=new Group()
  const {body,motion,color}=floorMonsters[id]
  for(const [x,y,z,w,h,d,tint] of body)this.block(root,tint,x,y,z,w,h,d)
  const limbs:Group[]=[]
  const count=motion==='scuttle'?3:motion==='stride'?2:0
  for(const side of [-1,1])for(let i=0;i<count;i++){
   const leg=new Group()
   leg.position.set(side*(i===0?4:5),5,(i-(count-1)/2)*5)
   const foot=this.block(leg,color,side*(motion==='scuttle'?2:0),-1.7,0,2.6,6,3)
   if(motion==='scuttle')foot.rotation.z=side*.68
   root.add(leg);limbs.push(leg)
  }
  const weapon=id==='knight'?new Group():undefined
  if(weapon){
   weapon.position.set(7,8,5)
   this.sword(weapon,color,11)
   root.add(weapon)
  }
  return {root,limbs,weapon}
 }
 private foeStyle(foe:Foe){return foe.monster??(foe.boss?'boss':foe.abyss?'abyss':foe.large?'mini':'foe')}
 private updateActors(time:number){
  const source=this.source
  const moving=Math.hypot(source.velocity.x,source.velocity.y)>20&&!source.bridge.paused
  const weapon=source.mode==='run'?source.bridge.loadout[source.bridge.slot]:undefined
  this.equip(weapon)
  this.hands.visible=!!weapon&&!source.bridge.paused
  this.supportHand.visible=!!weapon&&/Bow|Crossbow|Knives/i.test(weapon.name)
  const swing=source.elapsed<source.lastSwingUntil?1-(source.lastSwingUntil-source.elapsed)/150:0
  const action=Math.sin(swing*Math.PI)
  const thrust=!!weapon&&/Pike|Dagger/.test(weapon.name)
  this.hands.position.set(7-(weapon?.slot?1:thrust?2:7)*action,-7+(moving?Math.sin(time/99)*.34:0),-28-(thrust?11:2)*action)
  this.hands.rotation.set(.55+(weapon?.slot?-.25:thrust?.7:.3)*action,weapon?.slot?.2:-.25,.33-(weapon?.slot?.12:thrust?.15:1.55)*action)
  const present=new Set(source.foes.filter(foe=>foe.hp>0))
  for(const [foe,model] of this.actorsByFoe){
   if(present.has(foe))continue
   const key=this.foeStyle(foe)+foe.kind
   const pool=this.enemyPools.get(key)??[]
   model.root.removeFromParent()
   pool.push(model)
   this.enemyPools.set(key,pool)
   this.actorsByFoe.delete(foe)
  }
  for(const foe of present){
   let model=this.actorsByFoe.get(foe)
   if(!model){
    const type=this.foeStyle(foe)
    model=this.enemyPools.get(type+foe.kind)?.pop()??(foe.monster?this.monsterModel(foe.monster):this.model(type,foe.kind))
    this.actors.add(model.root)
    this.actorsByFoe.set(foe,model)
   }
   const size=foe.radius/8
   const dx=foe.x-model.root.position.x,dz=foe.y-model.root.position.z
   model.root.position.set(foe.x,foe.abyss&&foe.kind===2&&!foe.boss?3+Math.sin(time/130):0,foe.y)
   model.root.rotation.y=foe.strike>source.elapsed||foe.strikePreview||foe.miniWarning||Math.hypot(dx,dz)<.15?Math.atan2(source.player.x-foe.x,source.player.y-foe.y):Math.atan2(dx,dz)
   const motion=foe.monster?floorMonsters[foe.monster].motion:undefined
   const phase=time/125+foe.kind
   const pulse=motion==='pulse'?Math.sin(phase)*.07:0
   if(motion==='hover')model.root.position.y=1.5+Math.sin(phase)*1.4
   model.root.rotation.z=motion==='slither'?Math.sin(phase)*.16:0
   if(motion)model.limbs?.forEach((limb,i)=>{
    limb.rotation.x=Math.hypot(dx,dz)>.05?Math.sin(phase+i*Math.PI)*.45:0
   })
   model.root.scale.set(size*(1+pulse),size*(1-pulse)*(foe.strike>source.elapsed?.89:1),size)
   if(model.weapon)model.weapon.rotation.z=foe.strike>source.elapsed?-1:.3
   this.marker(foe.x,foe.y,foe.radius,0x211b2a,.52,true)
   if(foe.elite)this.marker(foe.x,foe.y,foe.radius+2,0xffcd78,.8)
   if(foe.hp<foe.max){
    const bar=foe.hp/foe.max*foe.radius*2
    this.marker(foe.x,foe.y,bar,0xdf877c,.95,false,true,1)
    const hp=this.markers[this.markerCount-1].mesh
    hp.position.y=24*size
    hp.scale.set(bar,1.1,.15)
    hp.quaternion.copy(this.camera.quaternion)
   }
  }
 }
 private marker(x:number,z:number,r:number,color:number,opacity:number,filled=false,straight=false,depth=2,angle?:number){
  let entry=this.markers[this.markerCount++]
  if(!entry){
   const mesh=new Mesh(this.ring,new MeshBasicMaterial({transparent:true,depthWrite:false,side:DoubleSide}))
   mesh.renderOrder=3
   entry={mesh}
   this.markers.push(entry)
   this.fx.add(mesh)
  }
  const mesh=entry.mesh
  mesh.visible=true
  mesh.geometry=straight?this.cube:filled?this.disc:angle===undefined?this.ring:this.arc
  mesh.material.color.setHex(color)
  mesh.material.opacity=opacity
  mesh.position.set(x,.45,z)
  mesh.rotation.set(0,-(angle??0),0)
  mesh.scale.set(r,straight?.4:1,straight?depth:r)
 }
 private beam(x:number,z:number,angle:number,length:number){
  this.marker(x+Math.cos(angle)*length/2,z+Math.sin(angle)*length/2,length,0xff7866,.92,false,true,2,angle)
 }
 private drawEffects(time:number){
  this.markerCount=0
  const source=this.source
  let insideWarning=false
  if(source.mode==='run'){
   const warnCircle=(x:number,z:number,radius:number)=>{
    this.marker(x,z,radius,circleWarningColor,1)
    if(Math.hypot(source.player.x-x,source.player.y-z)<radius)insideWarning=true
   }
   for(const h of source.hazards){
    if(h.life<=source.elapsed)continue
    if(source.elapsed<(h.activeAt??0)){
     warnCircle(h.x,h.y,h.r)
     continue
    }
    const radius=source.hazardRadius(h)
    if(h.style!=='wave')this.marker(h.x,h.y,radius,h.color,.38,true)
    this.marker(h.x,h.y,radius,h.color,.9)
    if(h.style){
     const color=h.color
     for(let i=0;i<8;i++){
      const angle=i*Math.PI/4
      const distance=h.style==='wave'?radius:radius*(i%2?.68:.4)
      const x=h.x+Math.cos(angle)*distance,z=h.y+Math.sin(angle)*distance
      this.marker(x,z,3,color,h.style==='cloud'?.29:.6,false,true,2)
      const particle=this.markers[this.markerCount-1].mesh
      particle.geometry=this.stone
      particle.position.y=3+(i%3)*2+Math.sin(time/126+i)*1.45
      particle.scale.set(h.style==='cloud'?6:3,h.style==='cloud'?4:3,3)
     }
    }
   }
   for(const f of source.foes){
    if(f.hp<=0)continue
    const preview=f.strikePreview
    if(preview){
     if(preview.angle===undefined)this.marker(f.x,f.y,preview.range,0xff7866,.85)
     else this.beam(f.x,f.y,preview.angle,preview.range)
    }
    const warning=f.miniWarning
    if(warning){
     if(warning.attack==='eruption'){
      const center=source.miniPoolCenter(warning.aim)
      warnCircle(center.x,center.y,25+f.phase*3)
     }else if(['phase','spin','slam','spiral','summon'].includes(warning.attack))this.marker(f.x,f.y,f.radius+9,0xff7866,.85)
     else this.beam(f.x,f.y,warning.angle,Math.min(135,Math.hypot(warning.aim.x-f.x,warning.aim.y-f.y)))
    }
   }
   for(const f of source.flashes){
    const p=f.life/f.max
    this.marker(f.x,f.y,f.r*(f.angle===undefined?1.05-p*.5:1),f.color,p,false,false,2,f.angle)
   }
  }
  this.circlePrompt.hidden=!insideWarning
  for(let index=0;index<Math.max(this.shots.length,source.shots.length);index++){
   const shot=source.mode==='run'?source.shots[index]:undefined
   let mesh=this.shots[index]
   if(shot&&!mesh){
    mesh=new Mesh(this.stone,new MeshBasicMaterial())
    this.shots.push(mesh)
    this.fx.add(mesh)
   }
   if(!mesh)continue
   mesh.visible=!!shot
   if(!shot)continue
   mesh.geometry=shot.crescent?this.torus:shot.root?this.cube:this.stone
   mesh.position.set(shot.x,shot.height??(shot.crescent?9:shot.root?2:6),shot.y)
   mesh.rotation.set(shot.crescent?Math.PI/2:0,-Math.atan2(shot.vy,shot.vx),0)
   mesh.scale.set(shot.crescent?6:shot.root?13:5,shot.crescent?6:2.5,2.6)
   mesh.material.color.setHex(shot.root?0xa9905c:elements[Object.keys(shot.effects)[0]]??(shot.friendly?0xffd486:0xff759a))
  }
  for(let index=0;index<Math.max(this.drops.length,source.drops.length);index++){
   const pickup=source.mode==='run'?source.drops[index]:undefined
   let model=this.drops[index]
   if(pickup&&!model){
    model=new Group()
    this.mesh(model,this.cylinder,0x7fddad,0,0,0,3.6,5,3.6)
    this.block(model,0xd3b682,0,3.5,0,3,2,3)
    this.drops.push(model)
    this.fx.add(model)
   }
   if(!model)continue
   model.visible=!!pickup
   if(!pickup)continue
   model.position.set(pickup.x,5+Math.sin(time/210)*1.6,pickup.y)
   model.rotation.y=time/620
  }
 }
 private placeCamera(time:number,snap:boolean){
  this.eye.setDirection(this.controls.yaw,this.controls.pitch)
  const {player,elapsed,rollUntil}=this.source
  const dodge=elapsed<rollUntil?1-(rollUntil-elapsed)/205:0
  this.eye.follow(player.x,player.y,dodge,Math.min(50,Math.max(0,time-this.lastTime)),snap)
  this.lastTime=time
 }
 frame(time:number){
  if(this.failed)return
  const {mode,player,visualRevision}=this.source
  const visible=!!player&&(mode==='castle'||mode==='run')
  this.renderer.domElement.hidden=!visible
  this.labels.hidden=!visible||mode!=='castle'
  this.display.hidden=!visible||this.source.bridge.paused
  this.aimDot.hidden=mode!=='run'||!this.controls.locked
  this.pointerPrompt.hidden=this.controls.locked
  this.dodgeMeter.hidden=mode!=='run'||!this.controls.locked
  this.dodgeMeter.value=Math.max(0,Math.min(1,1-(this.source.nextRoll-this.source.elapsed)/this.source.rollCooldown))
  this.doorPrompt.hidden=!this.controls.locked||!this.source.nearbyDoor()
  this.doorPrompt.textContent='E · Enter doorway'
  this.host.classList.toggle('has-experimental-view',visible)
  if(!visible)return
  const changed=visualRevision!==this.revision
  if(changed){
   this.eye.blockers.length=0
   this.world.clear()
   this.labels.replaceChildren()
   if(mode==='castle')this.castle()
   else this.dungeon()
   this.revision=visualRevision
  }
  this.placeCamera(time,changed||this.previousMode!==mode)
  this.previousMode=mode
  this.drawEffects(time)
  this.updateActors(time)
  for(const marker of this.markers.slice(this.markerCount))marker.mesh.visible=false
  if(mode==='castle')stations.forEach((s,index)=>{
   const label=this.labels.children[index] as HTMLSpanElement
   this.projected.set(s.x+s.w/2,25,s.y+23).project(this.camera)
   label.style.display=this.projected.z>=-1&&this.projected.z<=1?'':'none'
   label.style.left=(this.projected.x*.5+.5)*100+'%'
   label.style.top=(.5-this.projected.y*.5)*100+'%'
  })
  this.renderer.info.reset()
  this.renderer.render(this.scene,this.camera)
  if(this.hands.visible){
   this.renderer.autoClear=false
   this.renderer.clearDepth()
   this.renderer.render(this.handsScene,this.handsCamera)
   this.renderer.autoClear=true
  }
 }
 dispose(){
  this.renderer.domElement.removeEventListener('webglcontextlost',this.onContextLost)
  this.renderer.domElement.remove()
  this.labels.remove()
  this.display.remove()
  this.controls.dispose()
  this.host.classList.remove('has-experimental-view')
  const geometries=[this.cube,this.stone,this.cylinder,this.disc,this.ring,this.arc,this.floorPlane,this.torus]
  const materials:Material[]=[...this.materials.values(),...this.floorMaterials.values(),...this.markers.map(entry=>entry.mesh.material),...this.shots.map(mesh=>mesh.material)]
  for(const geometry of geometries)geometry.dispose()
  for(const material of materials)material.dispose()
  for(const texture of this.textures)texture.dispose()
  this.scene.clear()
  this.renderer.dispose()
  this.renderer.forceContextLoss()
 }
}
