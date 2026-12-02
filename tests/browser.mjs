import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright-core'

const host='http://127.0.0.1:4178'
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4178','--strictPort'],{stdio:'inherit'})
let browser
try {
 for(let attempt=0;;attempt++){
  try {if((await fetch(host)).ok)break} catch{/* Wait for Vite. */}
  if(attempt>=30)throw new Error('Vite did not become ready')
  await new Promise(resolve=>setTimeout(resolve,200))
 }
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 const page=await browser.newPage({viewport:{width:1280,height:800}})
 const errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 const read=fn=>page.evaluate(async source=>{
  const {game}=await import('/src/main.ts')
  return Function('g','return ('+source+')(g)')(game)
 },fn.toString())
 const atStation=async name=>{
  await page.evaluate(async name=>{
   const {game}=await import('/src/main.ts')
   const {stations,stationPoint}=await import('/src/castle.ts')
   const station=stations.find(s=>s.name===name)
   const point=stationPoint(station)
   game.scene.player.setPosition(point.x,point.y+(station.south?23:-23))
  },name)
  await page.keyboard.press('KeyE')
 }
 const walk=async (key,axis,limit,direction)=>{
  await page.keyboard.down(key)
  try{
   const deadline=Date.now()+6500
   while(Date.now()<deadline){
    const position=await read(g=>[g.scene.player.x,g.scene.player.y])
    if((position[axis==='x'?0:1]-limit)*direction>=0)return
    await page.waitForTimeout(25)
   }
   throw new Error('Castle walk timed out at '+await read(g=>[g.scene.player.x,g.scene.player.y]))
  } finally {await page.keyboard.up(key)}
 }
 await page.goto(host)
 await page.locator('canvas').waitFor()
 await page.getByRole('button',{name:/Enter the Keep/}).click()
 assert.deepEqual(await read(g=>[g.scene.mode,g.scene.player.x,g.scene.player.y]),['castle',440,270])
 await page.keyboard.press('KeyE')
 assert.equal(await read(g=>g.paused),false)
 await walk('KeyA','x',101,-1)
 await page.keyboard.down('KeyW')
 await page.waitForTimeout(1100)
 await page.keyboard.up('KeyW')
 assert.ok(await read(g=>g.scene.player.y>=193),JSON.stringify(await read(g=>[g.scene.player.x,g.scene.player.y])))
 await walk('KeyD','x',130,1)
 await walk('KeyW','y',112,-1)
 await page.getByText(/Press E · Talk to Mara/).waitFor()
 await page.keyboard.press('KeyE')
 await page.getByRole('heading',{name:'Blacksmith',exact:true}).waitFor()
 const smithPosition=await read(g=>g.scene.player.y)
 await page.keyboard.down('KeyS')
 await page.waitForTimeout(170)
 await page.keyboard.up('KeyS')
 assert.equal(await read(g=>g.scene.player.y),smithPosition)
 await page.keyboard.press('Escape')
 assert.equal(await read(g=>g.scene.player.y),smithPosition)
 for(const name of ['Main Hall','Training Grounds','Alchemist','Treasury','Watchtower']){
  await atStation(name)
  await page.getByRole('heading',{name:name==='Main Hall'?'The steward':name,exact:true}).waitFor()
  await page.keyboard.press('Escape')
 }
 await read(g=>g.scene.player.setPosition(440,270))
 await walk('KeyS','y',337,1)
 await walk('KeyD','x',787,1)
 await walk('KeyW','y',285,-1)
 await page.getByText(/Press E · Enter the dungeon/).waitFor()
 await page.keyboard.press('KeyE')
 await page.getByRole('button',{name:/Begin descent/}).click()
 await page.waitForSelector('.status')
 assert.match(await page.locator('.status').innerText(),/100 \/ 100 HP/)
 await page.keyboard.press('KeyR')
 await page.getByText(/No relics collected this run/).waitFor()
 await page.keyboard.press('KeyR')
 await page.keyboard.down('KeyD')
 await page.waitForTimeout(350)
 await page.keyboard.up('KeyD')
 assert.ok(await read(g=>g.scene.player.x)>270)
 await page.keyboard.press('Space')
 await page.waitForTimeout(130)
 assert.ok(await read(g=>g.scene.nextRoll>g.scene.elapsed&&g.scene.invulnerable>=g.scene.rollUntil))
 await page.keyboard.press('KeyQ')
 const canvas=page.locator('canvas')
 assert.match(await page.locator('.selected').innerText(),/Wooden Bow/)
 assert.deepEqual(await read(g=>g.loadout.map(w=>w.slot)),[0,1])
 await canvas.hover()
 await page.mouse.wheel(0,100)
 await page.locator('.selected').filter({hasText:'Rusty Sword'}).waitFor()
 await page.keyboard.press('KeyQ')
 await page.keyboard.press('Tab')
 await page.getByRole('img',{name:'Expanded dungeon map'}).waitFor()
 await page.keyboard.press('Tab')
 const id=await read(g=>g.rooms[0].neighbors[0])
 await read(g=>{g.scene.player.setPosition(488,144)})
 await page.keyboard.down('KeyD')
 await page.waitForTimeout(530)
 await page.keyboard.up('KeyD')
 assert.equal(await read(g=>g.scene.foes.length),3)
 assert.ok(await read(g=>g.scene.foes.every(f=>f.hp>=42&&f.damage>=14)))
 assert.deepEqual(await read(g=>[g.room.id,g.scene.locked]),[id,true],JSON.stringify(await read(g=>({p:[g.scene.player.x,g.scene.player.y],paused:g.paused,menu:g.menu}))))
 const timing=await read(async g=>{
  const {enemyTiming}=await import('/src/balance.ts')
  const scene=g.scene,p=scene.player
  const melee=scene.foes.find(foe=>foe.role==='melee')
  const ranged=scene.foes.find(foe=>foe.role==='ranged')
  if(!melee||!ranged)return null
  const health=g.hp
  melee.x=240;melee.y=144;melee.next=scene.elapsed;melee.strike=0;melee.meleeInRangeSince=undefined
  p.setPosition(180,144)
  scene.shots=[];scene.flashes=[];scene.hazards=[]
  scene.enemy(melee,.05)
  const chasing=melee.x<240&&melee.sprite.angle===0&&melee.sprite.scaleX===1
  const methods=['lineBetween','strokeCircle','fillCircle']
  const originals=methods.map(method=>scene.fx[method])
  let indicators=0
  methods.forEach((method,i)=>{scene.fx[method]=function(...args){indicators++;return originals[i].apply(this,args)}})
  scene.renderFX(0)
  methods.forEach((method,i)=>{scene.fx[method]=originals[i]})
  p.setPosition(melee.x-16,melee.y)
  scene.invulnerable=0
  const before=melee.attacks
  scene.enemy(melee,.016)
  scene.elapsed+=999
  scene.enemy(melee,.016)
  const waited=melee.attacks===before&&g.hp===health
  p.setPosition(melee.x-60,melee.y)
  scene.enemy(melee,.016)
  p.setPosition(melee.x-16,melee.y)
  scene.elapsed+=1
  scene.enemy(melee,.016)
  const reset=melee.attacks===before
  scene.elapsed+=1000
  scene.enemy(melee,.016)
  const strikeDamage=health-g.hp
  const meleeOnCooldown=Math.abs(melee.next-scene.elapsed-enemyTiming.meleeCooldown/.75)<.001&&melee.attacks===before+1
  scene.enemy(melee,.016)
  scene.elapsed+=999
  scene.enemy(melee,.016)
  const repeatWait=melee.attacks===before+1
  scene.elapsed+=1
  scene.enemy(melee,.016)
  const repeatAttack=melee.attacks===before+2
  const afterStrike=melee.x
  p.setPosition(melee.x-60,melee.y)
  scene.enemy(melee,.016)
  const meleeMovedOnCooldown=melee.x<afterStrike&&melee.attacks===before+2
  ranged.x=320;ranged.y=144;ranged.next=scene.elapsed
  const shots=scene.shots.length
  scene.enemy(ranged,.016)
  const fired=scene.shots.length-shots
  const location={x:ranged.x,y:ranged.y}
  scene.enemy(ranged,.016)
  const rangedCooldown=Math.abs(ranged.next-scene.elapsed-enemyTiming.rangedCooldown/.75)<.001&&scene.shots.length===shots+fired
  const rangedMovedOnCooldown=Math.hypot(ranged.x-location.x,ranged.y-location.y)>0
  p.setPosition(ranged.x-28,ranged.y)
  const closePosition={x:ranged.x,y:ranged.y}
  scene.enemy(ranged,.016)
  const rangedHeldGround=ranged.x===closePosition.x&&ranged.y===closePosition.y
  g.hp=health;scene.invulnerable=scene.elapsed+1000
  return {chasing,indicators,waited,reset,repeatWait,repeatAttack,strikeDamage,baseDamage:melee.damage,meleeOnCooldown,meleeMovedOnCooldown,fired,rangedCooldown,rangedMovedOnCooldown,rangedHeldGround,
   upright:melee.sprite.angle===0&&ranged.sprite.angle===0}
 })
 assert.ok(timing?.chasing&&timing.indicators===0&&timing.waited&&timing.reset&&timing.repeatWait&&timing.repeatAttack&&timing.strikeDamage===Math.round(timing.baseDamage*.75)&&timing.meleeOnCooldown&&timing.meleeMovedOnCooldown&&
  timing.fired===1&&timing.rangedCooldown&&timing.rangedMovedOnCooldown&&timing.rangedHeldGround&&timing.upright,JSON.stringify(timing))
 const blinkGuard=await read(g=>{
  const scene=g.scene
  const foe=scene.foes[0]
  const x=foe.x,y=foe.y,health=g.hp
  scene.player.setPosition(256,144)
  scene.miniBlink(foe,0)
  return foe.x===x&&foe.y===y&&g.hp===health
 })
 assert.ok(blinkGuard)
 const charger=await read(g=>{
  const scene=g.scene
  const foe=scene.spawn(300,144,3)
  foe.role='special';foe.next=scene.elapsed
  scene.player.setPosition(220,144)
  scene.enemy(foe,.016)
  const closedBy=300-foe.x
  const chased=closedBy>0&&closedBy<3&&foe.attacks===0&&!foe.strikePreview
  foe.sprite.destroy()
  scene.foes.pop()
  return chased
 })
 assert.ok(charger)
 const eliteTiming=await read(g=>{
  const scene=g.scene,player=scene.player
  const elite=scene.spawn(305,145,2)
  elite.elite=true;elite.role='special';elite.next=scene.elapsed
  player.setPosition(240,145)
  const shots=scene.shots.length
  scene.enemy(elite,.016)
  const immediate=scene.shots.length===shots+3&&elite.next>scene.elapsed&&elite.sprite.angle===0
  scene.enemy(elite,.016)
  const cooledDown=scene.shots.length===shots+3
  elite.sprite.destroy()
  scene.foes.pop()
  scene.shots.length=shots
  return immediate&&cooledDown
 })
 assert.ok(eliteTiming)
 await read(g=>{const f=g.scene.foes[0];g.scene.player.setPosition(f.x-38,f.y);g.scene.nextAttack=0})
 const area=await page.locator('canvas').boundingBox()
 const point=await read(g=>({x:g.scene.foes[0].x,y:g.scene.foes[0].y}))
 await page.mouse.click(area.x+area.width*point.x/512,area.y+area.height*point.y/288)
 await page.waitForTimeout(450)
 assert.ok(await read(g=>g.scene.foes.some(f=>f.hp<f.max)))
 await page.keyboard.press('KeyQ')
 await read(g=>{const f=g.scene.foes[0];g.scene.player.setPosition(f.x-18,f.y);g.scene.nextAttack=0})
 const melee=await read(g=>({x:g.scene.foes[0].x,y:g.scene.foes[0].y,total:g.scene.foes.reduce((sum,f)=>sum+f.hp,0)}))
 await page.mouse.click(area.x+area.width*melee.x/512,area.y+area.height*melee.y/288)
 await page.waitForTimeout(80)
 assert.ok(await read(g=>g.scene.foes.reduce((sum,f)=>sum+f.hp,0))<melee.total)
 const waveProgress=await read(g=>{
  const scene=g.scene
  g.enter(g.room.id,1,0)
  g.contract={name:'Blunted Oath',remaining:1}
  const enemyKinds=scene.foes.map(foe=>foe.kind)
  for(const foe of scene.foes.slice(0,2))scene.damage(foe,10000)
  scene.update(0,16)
  const partial=[scene.wave,scene.foes.length,scene.locked,g.room.cleared,g.roomsSinceHealing,g.contract.remaining]
  scene.damage(scene.foes[0],10000)
  scene.update(0,16)
  const middle=[scene.wave,scene.foes.length,scene.locked,g.room.cleared,g.roomsSinceHealing,g.contract.remaining]
  enemyKinds.push(...scene.foes.map(foe=>foe.kind))
  const safeSpawn=scene.foes.every(foe=>foe.x>20&&foe.x<492&&foe.y>20&&foe.y<268&&Math.hypot(foe.x-scene.player.x,foe.y-scene.player.y)>=76)
  for(const foe of scene.foes)scene.damage(foe,10000)
  scene.update(0,16)
  return {partial,middle,safeSpawn,enemyKinds,final:[g.room.cleared,scene.locked,g.blessed('Blunted Oath'),g.roomsSinceHealing]}
 })
 assert.deepEqual(waveProgress.partial,[1,1,true,false,0,1])
 assert.deepEqual(waveProgress.middle,[2,3,true,false,0,1])
 assert.ok(waveProgress.safeSpawn)
 assert.ok(!waveProgress.enemyKinds.includes(4))
 assert.deepEqual(waveProgress.final,[true,false,true,1])
 await read(g=>{g.scene.player.setPosition(17,144)})
 await page.waitForTimeout(120)
 assert.equal(await read(g=>g.room.kind),'Entry')
 await read(g=>g.enter(g.rooms.find(r=>r.kind==='Shop').id,0,0))
 await page.keyboard.press('KeyG')
 await page.getByText('Dungeon provisions',{exact:true}).waitFor()
 const offers=await page.locator('.panel .cards button').allTextContents()
 assert.deepEqual(offers,['Large potion17 gold','Field tonic22 gold','Dodge draught12 gold','Leave shop'])
 await read(g=>g.gold(80))
 await page.getByRole('button',{name:'Leave shop'}).click()
 await page.keyboard.press('KeyG')
 const balance=await read(g=>g.save.gold)
 await page.getByRole('button',{name:/^Field tonic/}).click()
 assert.equal(await read(g=>g.save.gold),balance-22)
 assert.ok(await read(g=>g.statsBonus>=.08))
 await page.getByRole('button',{name:'Leave shop'}).click()
 await page.keyboard.press('KeyI')
 await page.getByRole('heading',{name:'Equipped weapons'}).waitFor()
 assert.equal(await page.getByRole('button',{name:/Equip /}).count(),0)
 assert.deepEqual(await read(g=>g.loadout.map(w=>w?.name)),['Rusty Sword','Wooden Bow'])
 await page.keyboard.press('KeyI')
 await read(g=>g.craft())
 assert.equal(await read(g=>g.menu),'run')
 await read(g=>g.enter(g.rooms.find(r=>r.kind==='Treasure').id,0,0))
 await page.keyboard.press('KeyG')
 const beforeChest=await read(g=>g.save.materials)
 await page.evaluate(()=>{
  const open=[...document.querySelectorAll('.panel button')].find(button=>button.textContent==='Open chest')
  open.addEventListener('click',()=>{
   const original=Math.random
   Math.random=()=>0.05
   setTimeout(()=>{Math.random=original},0)
  },{capture:true,once:true})
 })
 await page.getByRole('button',{name:'Open chest'}).click()
 assert.equal(await read(g=>g.save.materials),beforeChest+1)
 assert.equal(await page.locator('.panel .cards button').count(),1)
 await page.locator('.panel .cards button').first().click()
 assert.equal(await read(g=>g.menu),'run')
 assert.ok(await read(g=>g.levels.size===1&&g.equipped.filter(Boolean).length===1))
 await read(async g=>{
  // Controlled loot fixtures for evolution and the discovery HUD.
  const {relics}=await import('/src/data.ts')
  const compass=relics.find(r=>r.name==='Glass Compass')
  for(let i=0;i<3;i++)g.addRelic(compass,()=>{})
 })
 assert.equal(await read(g=>g.relicLevel('Glass Compass')),3)
 assert.equal(await read(g=>(g.mapMarkup(true).match(/<rect/g)||[]).length),await read(g=>g.rooms.length))
 await read(async g=>{
  const {relics}=await import('/src/data.ts')
  g.resetRelics()
  for(const name of ['Blood Chalice','Cinder Heart','Rime Seal','Glass Compass','Sun Bell','Thunder Rune'])g.addRelic(relics.find(r=>r.name===name),()=>{})
 })
 assert.deepEqual(await read(g=>[g.levels.size,g.equipped.filter(Boolean).length,g.activeRelics[0].name]),[6,3,'Blood Chalice'])
 assert.equal(await page.locator('.hud-relic').count(),3)
 await page.keyboard.press('KeyR')
 await page.getByRole('heading',{name:'Relic equipment'}).waitFor()
 assert.ok(await read(g=>g.paused))
 assert.match(await page.locator('.relic-equipment').innerText(),/100% power/)
 await page.getByTitle('Unequip Rime Seal',{exact:true}).click()
 assert.match(await page.locator('.relic-equipment').innerText(),/100% power/)
 await page.getByTitle('Unequip Cinder Heart',{exact:true}).click()
 assert.match(await page.locator('.relic-equipment').innerText(),/100% power/)
 await page.getByRole('button',{name:/Sun Bell/}).click()
 await page.getByTitle('Equip Sun Bell in slot 3',{exact:true}).click()
 assert.deepEqual(await read(g=>g.activeRelics.map(r=>[r.name,g.relicKey(r)])),[['Blood Chalice','E'],['Sun Bell','F']])
 await page.getByRole('button',{name:/Thunder Rune/}).click()
 assert.ok(await page.getByTitle('Equip Thunder Rune in slot 2',{exact:true}).isDisabled())
 await page.keyboard.press('KeyR')
 await page.keyboard.press('KeyF')
 await page.waitForFunction(async()=>{const{game}=await import('/src/main.ts');return game.relicCharge(game.activeRelics[1])<1})
 assert.equal(await read(g=>g.relicCharge(g.activeRelics[0])),260)
 await page.keyboard.press('KeyR')
 await page.getByTitle('Unequip Sun Bell',{exact:true}).click()
 await page.getByTitle('Unequip Blood Chalice',{exact:true}).click()
 await page.keyboard.press('KeyR')
 assert.equal(await read(g=>g.paused),false)
 await read(g=>{g.hp=50;g.scene.activate()})
 assert.equal(await read(g=>g.hp),50)
 await read(async g=>{
  const {relics}=await import('/src/data.ts')
  for(const [index,name] of ['Blood Chalice','Cinder Heart','Rime Seal'].entries())g.equipRelic(relics.find(r=>r.name===name),index)
 })
 await page.keyboard.press('KeyE')
 await page.waitForFunction(async()=>{const{game}=await import('/src/main.ts');return game.relicCharge(game.activeRelics[0])===0})
 assert.ok(Math.abs(await read(g=>g.hp)-79)<.01)
 await read(g=>{g.gold(600);g.save.blueprints.push('Grave Axe');g.persist()})

 const miniReport=await read(async g=>{
  const {minibosses}=await import('/src/miniboss.ts')
  const {weapons}=await import('/src/data.ts')
  const scene=g.scene
  const report=[]
  const original=Math.random
  Math.random=()=>.99
  try{
   g.resetRelics();g.blessings.clear();g.statsBonus=0
   const start=(floor,patch)=>{
    g.beginFloor(floor)
    const room=g.rooms.find(r=>r.kind==='Miniboss'&&r.patch===patch)??g.rooms.findLast(r=>r.kind==='Combat'&&r.patch===patch)
    room.kind='Miniboss'
    g.enter(room.id,0,0)
    scene.player.setPosition(220,144)
    scene.invulnerable=Infinity
    return scene.foes[0]
   }
   for(const [floor,profiles] of minibosses.entries()){
    for(const [patch,profile] of profiles.entries()){
     let foe=start(floor,patch)
     const attacks=new Set()
     const stages=[]
     for(const [phase,ratio] of [1,.69,.34].entries()){
      foe.hp=foe.max*ratio
      const activity=()=>scene.foes.length+scene.shots.length+scene.hazards.length+scene.flashes.length
      const before=activity()
      scene.enemy(foe,.016)
      if(phase>0){
       if(foe.miniWarning?.attack!=='phase'||activity()!==before)throw Error('Missing phase warning')
       scene.elapsed=foe.miniWarning.at
       scene.enemy(foe,.016)
      }
      const special=phase===0||activity()>before
      stages.push({current:foe.phase,special})
      const use=scene.useMiniAttack
      let executed
      scene.useMiniAttack=function(foe,attack,aim){executed=attack;return use.call(this,foe,attack,aim)}
      for(const attack of profile.phases[phase]){
       foe.miniWarning=undefined;foe.next=scene.elapsed
       foe.x=268;foe.y=144
       foe.attacks=profile.phases[phase].indexOf(attack)
       executed=undefined
       scene.enemy(foe,.016)
       const warning=foe.miniWarning
       if(executed||!warning||warning.at<=scene.elapsed)continue
       const line=scene.fx.lineBetween,circle=scene.fx.strokeCircle
       let visible=false
       scene.fx.lineBetween=function(...args){visible=true;return line.apply(this,args)}
       scene.fx.strokeCircle=function(...args){visible=true;return circle.apply(this,args)}
       scene.renderFX(0)
       scene.fx.lineBetween=line;scene.fx.strokeCircle=circle
       scene.elapsed=warning.at
       scene.enemy(foe,.016)
       if(visible&&executed===attack&&foe.next>scene.elapsed&&foe.strike>scene.elapsed&&foe.sprite.angle===0)attacks.add(attack)
      }
      scene.useMiniAttack=use
     }
     foe=start(floor,patch)
     g.slot=0;g.loadout[0]=weapons[0]
     foe.x=270;foe.y=144;foe.resistUntil=Infinity
     scene.player.setPosition(232,144)
     let hits=0
     while(foe.hp>0&&hits<45){scene.attack(0);hits++;scene.elapsed+=350}
     report.push({name:profile.name,stages,attacks:attacks.size,hits})
    }
   }
   const weaponsTest=[]
   for(const weapon of weapons){
    const target=start(0,0)
    target.x=271;target.y=144;target.resistUntil=Infinity
    scene.player.setPosition(240,144)
    g.slot=weapon.slot;g.loadout[weapon.slot]=weapon
    scene.attack(0)
    for(const shot of scene.shots)scene.collision(shot,138,.138)
    weaponsTest.push({name:weapon.name,damage:target.max-target.hp,expected:weapon.damage})
   }
   const target=start(0,0)
   const {relics}=await import('/src/data.ts')
   const forks=relics.find(r=>r.name==='Forked Bolt')
   for(let i=0;i<3;i++)g.addRelic(forks,()=>{})
   g.save.upgrades.Marksmanship=2
   g.slot=1;g.loadout[1]=weapons.find(w=>w.name==='Storm Staff')
   target.x=267;target.y=144;target.resistUntil=Infinity
   scene.player.setPosition(245,144)
   Math.random=()=>0
   scene.attack(0)
   for(const shot of scene.shots)scene.collision(shot,98,.098)
   const maxVolley=g.loadout[1].damage*1.24*1.6*1.24
   const actualVolley=target.max-target.hp
   delete g.save.upgrades.Marksmanship
   g.resetRelics()
   const walker=start(0,0)
   walker.next=Infinity
   const pillar=scene.pillars[0]
   walker.x=pillar.x-32;walker.y=pillar.y
   scene.player.setPosition(pillar.x+100,pillar.y)
   for(let frame=0;frame<180;frame++){scene.elapsed+=16;scene.enemy(walker,.016)}
   const clearedPillar=walker.x>pillar.x+25&&scene.arenaOpen(walker,walker.radius)
   scene.shots=[];scene.flashes=[]
   scene.hazards=[{x:300,y:120,r:25,damage:20,color:0xff3333,life:scene.elapsed+650}]
   const fill=scene.fx.fillCircle
   let circles=0
   scene.fx.fillCircle=function(...args){circles++;return fill.apply(this,args)}
   scene.renderFX(0)
   const before=circles
   scene.elapsed+=650
   scene.renderFX(0)
   const after=circles
   scene.fx.fillCircle=fill
   return {report,weaponsTest,actualVolley,maxVolley,before,after,clearedPillar}
  }finally{Math.random=original}
 })
 for(const profile of miniReport.report){
  assert.deepEqual(profile.stages,[{current:0,special:true},{current:1,special:true},{current:2,special:true}],profile.name)
  assert.ok(profile.attacks>=4,profile.name)
  assert.ok(profile.hits>=25&&profile.hits<=40,JSON.stringify(profile))
 }
 for(const weapon of miniReport.weaponsTest)assert.ok(Math.abs(weapon.damage-weapon.expected)<.01,JSON.stringify(weapon))
 assert.ok(Math.abs(miniReport.actualVolley-miniReport.maxVolley)<.01,JSON.stringify(miniReport))
 assert.equal(miniReport.before,1)
 assert.equal(miniReport.after,1)
 assert.ok(miniReport.clearedPillar)
 await read(async g=>{
  const {weapons}=await import('/src/data.ts')
  g.beginFloor(0)
  g.enter(g.rooms.find(r=>r.kind==='Miniboss').id,0,0)
  g.loadout= g.save.loadout.map(name=>weapons.find(w=>w.name===name)??null)
  g.slot=0
 })
 const miniBalances=await read(g=>[g.save.gold,g.save.materials,g.levels.size])
 await read(g=>g.scene.damage(g.scene.foes[0],100000))
 await page.getByText('Miniboss reward',{exact:true}).waitFor()
 const minibossChoices=page.locator('.panel .cards button')
 assert.equal(await minibossChoices.count(),2)
 const offered=await minibossChoices.evaluateAll(buttons=>buttons.map(button=>button.firstChild.textContent))
 assert.equal(new Set(offered).size,2)
 await minibossChoices.nth(1).click()
 assert.ok(await page.evaluate(async name=>(await import('/src/main.ts')).game.levels.has(name),offered[1]))
 assert.deepEqual(await read(g=>[g.save.gold,g.save.materials,g.levels.size]),[miniBalances[0]+24,miniBalances[1],miniBalances[2]+1])
 for(const [name,material] of [['Skeleton King','Cursed Bone'],['Blighted Guardian','Blighted Heart'],['Fallen King','Infernal Core']]){
  await read(g=>g.enter(g.rooms.find(r=>r.kind==='Boss').id,0,0))
  assert.equal(await page.locator('.boss').innerText(),name)
  const dodge=await read(g=>{
   const scene=g.scene,foe=scene.foes[0],health=g.hp
   foe.x=100;foe.y=100;foe.attacks=0;foe.strikePreview=undefined
   scene.pending=[]
   scene.player.setPosition(126,100)
   foe.next=scene.elapsed
   const attacks=foe.attacks
   scene.invulnerable=0
   scene.hazards=[]
   scene.enemy(foe,.016)
   const warned=!!foe.strikePreview||scene.hazards.some(h=>h.activeAt>scene.elapsed)
   scene.player.setPosition(126,210)
   const queued=scene.pending.shift()
   if(foe.strikePreview&&queued){
    scene.elapsed=queued.time
    queued.execute()
   }
   return {health,after:g.hp,damage:foe.damage,max:foe.max,warned,attacked:foe.attacks===attacks+1&&foe.next>scene.elapsed}
  })
  assert.equal(dodge.health,dodge.after)
  assert.ok(dodge.damage>=24&&dodge.max>=570&&dodge.warned&&dodge.attacked,JSON.stringify(dodge))
  await read(g=>g.scene.damage(g.scene.foes[0],100000))
  await page.getByText('Main boss defeated',{exact:true}).waitFor()
  const rewardNames=await page.locator('.panel .cards button').evaluateAll(buttons=>buttons.map(button=>button.firstChild.textContent))
  const relicNames=await page.evaluate(async()=> (await import('/src/data.ts')).relics.map(r=>r.name))
  assert.equal(new Set(rewardNames).size,3)
  assert.ok(rewardNames.every(name=>relicNames.includes(name)))
  await page.getByText(new RegExp('^\\+1 '+material)).waitFor()
  assert.equal(await page.evaluate(async material=>(await import('/src/main.ts')).game.save.bossMaterials[material],material),1)
  await page.locator('.panel .cards button').first().click()
  const equip=page.getByRole('button',{name:/^Keep /})
  if(await equip.isVisible())await equip.click()
 }
 await page.getByRole('button',{name:'Complete normal run'}).click()
 await page.getByText('The Fallen King is slain',{exact:true}).waitFor()
 await page.getByRole('button',{name:'Return to castle'}).click()
 assert.equal(await read(g=>g.save.victories),1)
 assert.equal(await read(g=>g.save.materials),1)
 assert.deepEqual(await read(g=>Object.values(g.save.bossMaterials)),[1,1,1,0])
 await read(g=>{
  g.newRun()
  g.enter(g.rooms.find(r=>r.kind==='Boss').id,0,0)
  g.scene.damage(g.scene.foes[0],100000)
 })
 await page.getByText('Main boss defeated',{exact:true}).waitFor()
 await page.locator('.panel .cards button').first().click()
 await read(g=>g.hurt(9999))
 await page.getByText('Fallen in battle',{exact:true}).waitFor()
 assert.deepEqual(await read(g=>Object.values(g.save.bossMaterials)),[2,1,1,0])
 await page.getByRole('button',{name:'Return to castle'}).click()
 const annex=()=>read(g=>g.scene.castleWalls.some(wall=>wall.kind==='annex'&&wall.x===(g.scene.player.x<200?168:788)))
 await atStation('Blacksmith')
 assert.ok(await annex())
 await page.getByText(/Cursed Bone 2 · Blighted Heart 1 · Infernal Core 1 · Abyssal Essence 0/).waitFor()
 const axe=page.locator('.forge-recipe').filter({has:page.getByRole('heading',{name:'Grave Axe',exact:true})})
 await axe.getByText('Ready to craft',{exact:true}).waitFor()
 await axe.getByText('Blueprint discovered',{exact:true}).waitFor()
 const beforeCraft=await read(g=>g.save.gold)
 await axe.getByRole('button',{name:'Craft Grave Axe'}).click()
 assert.equal(await read(g=>g.save.gold),beforeCraft-30)
 await axe.getByText('Crafted',{exact:true}).waitFor()
 await axe.getByRole('button',{name:'Equip Grave Axe'}).click()
 await axe.getByText('Equipped',{exact:true}).waitFor()
 assert.deepEqual(await read(g=>g.save.loadout),['Grave Axe','Wooden Bow'])
 assert.deepEqual(await read(g=>Object.values(g.save.bossMaterials)),[0,1,1,0])
 await page.getByRole('button',{name:'Workshop upgrades'}).click()
 await page.getByRole('button',{name:/^Forge 0/}).click()
 assert.equal(await annex(),false)
 await page.keyboard.press('Escape')
 await atStation('Watchtower')
 assert.ok(await annex())
 await page.getByRole('button',{name:/^Fleet Step 0/}).click()
 assert.equal(await annex(),false)
 await page.keyboard.press('Escape')
 await atStation('Training Grounds')
 await page.getByRole('button',{name:/^Melee Attack Speed 0/}).click()
 await page.getByRole('button',{name:/^Ranged Attack Speed 0/}).click()
 await page.getByRole('button',{name:/^Vitality 0/}).click()
 await page.reload()
 await page.getByText('The Last Keep',{exact:true}).waitFor()
 assert.equal(await read(g=>g.scene.mode),'castle')
 assert.ok(await read(g=>g.scene.castleWalls.every(wall=>wall.kind!=='annex')))
 assert.deepEqual(await read(g=>[g.save.upgrades.Vitality,g.save.unlocked.includes('Grave Axe'),g.save.victories,...g.save.loadout]),[1,true,1,'Grave Axe','Wooden Bow'])
 await atStation('Dungeon Gate')
 await page.getByText('Swift Foes',{exact:true}).waitFor()
 await page.getByRole('button',{name:/Begin descent/}).click()
 assert.deepEqual(await read(g=>g.loadout.map(w=>w?.name)),['Grave Axe','Wooden Bow'])
 const attackDelays=await read(g=>{
  const scene=g.scene,delays=[]
  for(const slot of [0,1]){
   g.slot=slot
   scene.attack(0)
   delays.push((scene.nextAttack-scene.elapsed)/g.loadout[slot].delay)
  }
  return delays
 })
 assert.ok(attackDelays.every(delay=>Math.abs(delay-1/1.1)<.001))

 const balances=await read(g=>[g.save.gold,g.save.materials])
 await read(g=>g.hurt(9999))
 await page.getByText('Fallen in battle',{exact:true}).waitFor()
 assert.equal(await read(g=>g.scene.mode),'castle')
 assert.deepEqual(await read(g=>[g.save.gold,g.save.materials]),balances)
 assert.ok(await read(g=>g.save.unlocked.includes('Grave Axe')))
 const enterAbyss=async ()=>{
  const size=await read(g=>{
   g.newRun()
   g.beginFloor(2)
   g.enter(g.rooms.find(r=>r.kind==='Boss').id,0,0)
   g.scene.damage(g.scene.foes[0],100000)
   return g.rooms.length
  })
  await page.getByText('Main boss defeated',{exact:true}).waitFor()
  await page.locator('.panel .cards button').first().click()
  await page.getByRole('button',{name:'Stay in the throne room'}).click()
  assert.equal(await read(g=>g.room.portal),true)
  await page.keyboard.press('KeyG')
  await page.getByRole('button',{name:'Enter the Abyss'}).click()
  assert.deepEqual(await read(g=>[g.floor,g.rooms.length]),[3,Math.round(size*3/8)])
  await page.getByText('4 · Abyssal Depths',{exact:true}).waitFor()
 }
 await enterAbyss()
 await page.keyboard.press('Tab')
 await page.getByRole('heading',{name:'Abyssal Depths',exact:true}).waitFor()
 await page.keyboard.press('Tab')
 const abyssCombat=await read(async g=>{
  const scene=g.scene
  const {abyssEnemies,overlordPhases}=await import('/src/abyss.ts')
  const room=g.rooms.find(r=>r.kind==='Combat')
  const profiles=[]
  const perform=scene.abyssAttack
  let executed
  scene.abyssAttack=function(foe,attack,aim){executed=attack;return perform.call(this,foe,attack,aim)}
  for(const [index,expected] of abyssEnemies.slice(0,4).entries()){
   g.enter(room.id,0,0)
   if(!scene.foes.some(f=>f.kind===index)){
    for(const foe of scene.foes)scene.damage(foe,10000)
    scene.update(0,16)
   }
   if(scene.foes.some(f=>f.kind===4))throw Error('Abyssal Sorcerer spawned in a combat wave')
   const foe=scene.foes.find(f=>f.kind===index)
   scene.player.setPosition(index===0||index===3?240:215,141)
   scene.invulnerable=Infinity
   foe.x=280;foe.y=141;foe.next=scene.elapsed
   const x=foe.x,shots=scene.shots.length
   if(index===0||index===3){
    foe.meleeInRangeSince=undefined
    executed=undefined
    scene.enemy(foe,.016)
    if(executed)throw Error('Melee attack skipped its wait')
    scene.elapsed+=1001
   }
   executed=undefined
   scene.enemy(foe,.016)
   profiles.push({name:foe.abyss.name,attack:executed,expected:expected.patterns[0],worked:scene.foes.length===3&&Math.abs(foe.next-scene.elapsed-expected.cooldown*(foe.elite?.85:1)/.75-(foe.strikePreview?520:0))<.001&&foe.sprite.angle===0&&
    (foe.x!==x||scene.shots.length>shots||scene.pending.length>0||scene.foes.some(f=>f.summoned))})
  }
  g.enter(g.rooms.find(r=>r.kind==='Boss').id,0,0)
  const boss=scene.foes[0],stages=[]
  for(const [phase,ratio] of [1,.74,.49,.24].entries()){
   scene.player.setPosition(225,145)
   boss.x=276;boss.y=145;boss.hp=boss.max*ratio
   scene.invulnerable=Infinity
   const activity=()=>scene.hazards.length+scene.shots.length+scene.foes.length+scene.flashes.length
   const before=activity()
   scene.enemy(boss,.016)
   const transition=phase===0||activity()>before||!!boss.strikePreview
   scene.pending=[];boss.strikePreview=undefined
   boss.x=276;boss.y=145;boss.attacks=0;boss.next=scene.elapsed
   const expected=overlordPhases[phase].patterns[0]
   executed=undefined
   scene.enemy(boss,.016)
   stages.push({phase:boss.phase,attack:executed,expected,worked:(boss.strike>scene.elapsed||!!boss.strikePreview)&&boss.next>scene.elapsed&&boss.sprite.angle===0&&transition})
  }
  scene.abyssAttack=perform
  const {weapons}=await import('/src/data.ts')
  const old=g.loadout[0]
  g.loadout[0]=weapons.find(w=>w.name==='Abyssal Greatsword');g.slot=0
  scene.player.setPosition(185,145);boss.x=310;boss.y=145
  const before=boss.hp
  for(let hit=0;hit<4;hit++)scene.attack(0)
  const crescent=scene.shots.find(shot=>shot.crescent)
  if(crescent)scene.collision(crescent,555,.555)
  g.loadout[0]=old
  return {profiles,stages,health:boss.max,damage:boss.damage,crescentHit:boss.hp<before}
 })
 assert.equal(abyssCombat.profiles.length,4)
 assert.equal(abyssCombat.stages.length,4)
 for(const [phase,result] of abyssCombat.stages.entries()){
  assert.equal(result.phase,phase)
  assert.equal(result.attack,result.expected,JSON.stringify(result))
  assert.ok(result.worked,JSON.stringify(result))
 }
 for(const result of abyssCombat.profiles){
  assert.equal(result.attack,result.expected,JSON.stringify(result))
  assert.ok(result.worked,JSON.stringify(result))
 }
 assert.ok(abyssCombat.health>=2700&&abyssCombat.damage>=54&&abyssCombat.crescentHit)
 const closeRangeSafety=await read(g=>{
  const scene=g.scene
  const health=g.hp
  scene.invulnerable=0
  scene.player.setPosition(236,144)
  const shot=scene.projectile(236,144,0,150,200,20,false)
  scene.collision(shot,16,.016)
  const projectileGrace=g.hp===health&&shot.canHitAt>scene.elapsed
  const boss=scene.foes.find(foe=>foe.boss)
  scene.miniPool(scene.player,boss,25,400)
  const pool=scene.hazards.at(-1)
  return {projectileGrace,groundWarning:pool.activeAt===scene.elapsed+1000}
 })
 assert.deepEqual(closeRangeSafety,{projectileGrace:true,groundWarning:true})
 await read(g=>{
  for(const foe of g.scene.foes)g.scene.damage(foe,100000)
  const random=Math.random
  Math.random=()=>0
  try{g.clear()}finally{Math.random=random}
 })
 await page.getByText(/\+1 Abyssal Essence/).waitFor()
 await page.locator('.panel .cards button').first().click()
 await page.locator('.abyss-victory').getByText('The Abyssal Overlord is slain',{exact:true}).waitFor()
 assert.deepEqual(await read(g=>[g.save.victories,g.save.abyssVictories,g.save.bossMaterials['Abyssal Essence'],g.save.blueprints.includes('Abyssal Greatsword')]),[2,1,1,true])
 await page.getByRole('button',{name:'Return to castle'}).click()
 await enterAbyss()
 const abyssWallet=await read(g=>[g.save.gold,g.save.bossMaterials,g.save.victories,g.save.abyssVictories])
 await read(g=>g.hurt(9999))
 await page.getByText(/Normal victory recorded/).waitFor()
 await page.reload()
 await page.getByText('The Last Keep',{exact:true}).waitFor()
 assert.deepEqual(await read(g=>[g.save.gold,g.save.bossMaterials,g.save.victories,g.save.abyssVictories]),abyssWallet)
 const healing=await read(g=>{
  const scene=g.scene
  const rewards=[]
  const waveSizes=[]
  g.newRun()
  const normal=g.rooms.filter(room=>room.kind==='Combat')
  const clearRoom=(room)=>{
   g.enter(room.id,0,0)
   for(let wave=0;wave<Math.max(1,scene.totalWaves);wave++){
    if(scene.totalWaves)waveSizes.push(scene.foes.length)
    for(const foe of scene.foes)scene.damage(foe,10000)
    scene.update(0,16)
   }
   if(room.healingRewards?.length)rewards.push({room,floor:g.floor})
   if(room.kind==='Miniboss')g.resume()
  }
  for(const room of normal.slice(0,3))clearRoom(room)
  const countBeforeMiniboss=g.roomsSinceHealing
  const earlyHeal=rewards.length
  const miniboss=g.rooms.find(room=>room.kind==='Miniboss')
  clearRoom(miniboss)
  const first=rewards[0]?.room
  const countAfterFour=g.roomsSinceHealing
  g.enter(0,0,0)
  g.enter(first.id,0,0)
  const survivesReentry=scene.drops.includes(first.healingRewards[0])
  const accessible=first.healingRewards.every(d=>d.x>21&&d.x<491&&d.y>22&&d.y<266&&scene.arenaOpen(d,12))
  g.clear()
  const countAfterReclear=g.roomsSinceHealing
  g.beginFloor(1)
  const transferred=g.room.healingRewards?.[0]
  if(transferred){
   g.hp=50
   scene.player.setPosition(transferred.x,transferred.y)
   scene.update(0,16)
  }
  const collected=!!transferred&&!scene.drops.includes(transferred)&&g.room.healingRewards.length===0&&g.hp===85
  for(const room of g.rooms.filter(room=>room.kind==='Combat').slice(0,4))clearRoom(room)
  return {rewards:rewards.length,waveSizes,countBeforeMiniboss,earlyHeal,minibossReward:first===miniboss,countAfterFour,countAfterReclear,survivesReentry,accessible,collected,final:g.roomsSinceHealing}
 })
 assert.equal(healing.rewards,2)
 assert.deepEqual([healing.countBeforeMiniboss,healing.earlyHeal,healing.minibossReward],[3,0,true])
 assert.ok(healing.waveSizes.every(size=>size===3))
 assert.ok(healing.survivesReentry&&healing.accessible&&healing.collected,JSON.stringify(healing))
 assert.deepEqual([healing.countAfterFour,healing.countAfterReclear,healing.final],[0,0,0])
 const checkFloorMonsters=async()=>read(async g=>{
  const {floorMonsters,monsterRosters}=await import('/src/floor-monsters.ts')
  const {encounters,enemyTiming,regularAttackRate,waveCount}=await import('/src/balance.ts')
  const scene=g.scene
  const results=[]
  for(const floor of [1,2]){
   g.beginFloor(floor)
   const room=g.rooms.find(room=>room.kind==='Combat')
   let waves=true
   const seen=new Set()
   for(let i=0;i<22;i++){
    g.enter(room.id,0,0)
    waves&&=scene.totalWaves===waveCount(encounters.enemies[floor])&&scene.foes.length===3&&
     scene.foes.every(f=>monsterRosters[floor].includes(f.monster))
    scene.foes.forEach(f=>seen.add(f.monster))
   }
   const mechanics=[]
   for(const id of monsterRosters[floor]){
    g.enter(room.id,0,0)
    scene.foes.forEach(f=>f.sprite.destroy())
    scene.foes=[]
    scene.pillars=[]
    scene.hazards=[]
    scene.player.setPosition(230,144)
    scene.invulnerable=Infinity
    const profile=floorMonsters[id]
    const foe=scene.spawn(205,144,profile.kind,false,false,false,id)
    const base=scene.spawn(205,144,profile.kind,false,false,false)
    const stats=foe.hp===base.hp&&foe.damage===base.damage
    scene.enemy(foe,0)
    const cooldown=enemyTiming[foe.role+'Cooldown']/regularAttackRate
    const expectedCooldown=foe.role==='melee'?Math.max(1000,cooldown):cooldown
    const ready=foe.attacks===1&&!foe.strikePreview&&Math.abs(foe.next-scene.elapsed-expectedCooldown)<.001
    const effects=[scene.shots.length,scene.pending.length,scene.hazards[0]?.style??null,
     !!foe.charge,!!scene.shots[0]?.root,!!scene.shots[0]?.seeking]
    let capped=true
    const hitPlayer=scene.hitPlayer
    const elapsed=scene.elapsed
    const invulnerable=scene.invulnerable
    const hits=[]
    try{
     scene.hitPlayer=amount=>hits.push(amount)
     if(id==='knight'||id==='hound'){
      scene.player.setPosition(220,144)
      if(id==='hound')scene.enemy(foe,0)
      for(const pending of scene.pending){
       scene.elapsed=pending.time
       pending.execute()
       if(id==='hound')scene.enemy(foe,0)
      }
      capped=hits.length===2
      // The first knight strike took place before the damage recorder was installed.
      if(id==='knight')hits.push(foe.damage/3)
      capped&&=Math.abs(hits.reduce((sum,n)=>sum+n,0)-foe.damage)<.001
     }
     if(id==='spider'||id==='crawler'||id==='warlock'){
      scene.invulnerable=0
      for(const shot of scene.shots){
       shot.x=scene.player.x;shot.y=scene.player.y;shot.canHitAt=0
       scene.collision(shot,0,0)
      }
      capped=hits.length===1&&hits[0]===foe.damage
     }
    }finally{
     scene.hitPlayer=hitPlayer
     scene.elapsed=elapsed
     scene.invulnerable=invulnerable
    }
    if(g.renderer3d){
     scene.visualRevision++
     g.renderer3d.frame(performance.now())
    }
    mechanics.push({id,stats,ready,effects,capped,visible:!g.renderer3d||!!g.renderer3d.actorsByFoe.get(foe)})
   }
   results.push({floor,waves,seen:seen.size,mechanics})
  }
  return results
 })
 const checkCircleWarnings=()=>read(async g=>{
  const {circleWarningColor}=await import('/src/art.ts')
  const scene=g.scene
  const results=[]
  for(const [floor,monster] of [[0,null],[1,'mushroom'],[2,'warlock'],[3,null]]){
   g.beginFloor(floor)
   g.enter(g.rooms.find(room=>room.kind==='Combat').id,0,0)
   scene.pillars=[]
   scene.hazards=[]
   scene.shots=[]
   scene.player.setPosition(256,144)
   const started=scene.elapsed
   const foe=scene.foes[0]
   if(monster){
    foe.x=232;foe.y=144;foe.attacks=2
    scene.monsterAttack(foe,monster,0)
   }else scene.miniPool(scene.player,foe,25,400)
   const [area]=scene.hazards
   const {x,y,r,activeAt}=area
   const visuals=()=>{
    const renderer=g.renderer3d
    if(renderer){
     renderer.drawEffects(performance.now())
     return renderer.markers.slice(0,renderer.markerCount).filter(({mesh})=>mesh.position.x===x&&mesh.position.z===y)
      .map(({mesh})=>[mesh.geometry===renderer.disc?'fill':mesh.geometry===renderer.ring?'outline':'other',mesh.scale.x,mesh.material.color.getHex()])
    }
    const draws=[]
    const fx=scene.fx,stroke=fx.strokeCircle,fill=fx.fillCircle,style=fx.lineStyle
    let color
    try{
     fx.lineStyle=function(width,tint,alpha){color=tint;return style.call(this,width,tint,alpha)}
     fx.strokeCircle=function(cx,cy,radius){if(cx===x&&cy===y)draws.push(['outline',radius,color]);return stroke.call(this,cx,cy,radius)}
     fx.fillCircle=function(cx,cy,radius){if(cx===x&&cy===y)draws.push(['fill',radius]);return fill.call(this,cx,cy,radius)}
     scene.renderFX(0)
    }finally{
     fx.strokeCircle=stroke;fx.fillCircle=fill;fx.lineStyle=style
    }
    return draws
   }
   const warning=visuals()
   const promptInside=!g.renderer3d||!g.renderer3d.circlePrompt.hidden
   const hits=[]
   const hitPlayer=scene.hitPlayer
   const enemy=scene.enemy
   try{
    scene.hitPlayer=amount=>hits.push(amount)
    scene.enemy=()=>{}
    scene.invulnerable=0
    scene.player.setPosition(x,y)
    scene.elapsed=activeAt-2
    scene.update(0,1)
    const safeDuringWarning=hits.length===0
    scene.player.setPosition(x+r+1,y)
    const stillFixed=scene.hazardRadius(area)===r&&JSON.stringify(visuals())===JSON.stringify(warning)
    const promptOutside=!g.renderer3d||g.renderer3d.circlePrompt.hidden
    scene.update(0,1)
    const safeOutside=hits.length===0
    const active=visuals()
    scene.player.setPosition(x+r-1,y)
    scene.update(0,1)
    const hitOnEntry=hits.length===1&&hits[0]===area.damage
    hits.length=0
    if(area.hit)area.hit.spent=false
    scene.elapsed=activeAt-1
    scene.update(0,1)
    results.push({
     floor,oneSecond:activeAt===started+1000,safeDuringWarning,safeOutside,stillFixed,
     underfootCue:promptInside&&promptOutside,hitOnEntry,

     outlineOnly:JSON.stringify(warning)===JSON.stringify([['outline',r,circleWarningColor]]),
     matchingArea:active.some(([type,radius])=>type==='fill'&&radius===r),
     damagedInside:hits.length===1&&hits[0]===area.damage,
    })
   }finally{
    scene.hitPlayer=hitPlayer
    scene.enemy=enemy
   }
  }
  return results
 })
 const circleChecks=await checkCircleWarnings()
 assert.deepEqual(circleChecks,[0,1,2,3].map(floor=>({
  floor,oneSecond:true,safeDuringWarning:true,safeOutside:true,stillFixed:true,
  outlineOnly:true,matchingArea:true,damagedInside:true,underfootCue:true,hitOnEntry:true,
 })))
 const forestAndFortress=await checkFloorMonsters()
 const expectedEffects={
  wolf:[0,0,null,true,false,false],spider:[3,0,null,false,false,false],
  mushroom:[0,0,'cloud',false,false,false],tree:[1,0,null,false,true,false],
  crawler:[8,0,null,false,false,false],witch:[1,0,null,false,false,true],
  knight:[0,2,null,false,false,false],imp:[1,2,null,false,false,false],
  golem:[0,0,'wave',false,false,false],serpent:[0,0,'fire',false,false,false],
  hound:[0,1,null,true,false,false],warlock:[5,2,null,false,false,false],
 }
 for(const {waves,seen,mechanics} of forestAndFortress){
  assert.ok(waves)
  assert.equal(seen,6)
  for(const {id,stats,ready,effects,capped} of mechanics){
   assert.ok(stats&&ready&&capped,id)
   assert.deepEqual(effects,expectedEffects[id],id)
  }
 }
 // Opt-in renderer uses the same Phaser scene, hitboxes, HUD, and save.
 const progression=await read(g=>{
  g.castle()
  return JSON.stringify(g.save)
 })
 assert.equal(await page.locator('.experimental-world').count(),0)
 await atStation('Main Hall')
 const steward=page.getByRole('heading',{name:'The steward',exact:true})
 await steward.click()
 await steward.waitFor()
 assert.equal(await page.locator('h2 button').count(),0)
 await page.keyboard.press('Escape')
 const openGraphics=async()=>{
  await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'Graphics',exact:true}).click()
  await page.getByRole('heading',{name:'Graphics',exact:true}).waitFor()
 }
 await openGraphics()
 await page.getByRole('button',{name:'Experimental First-Person 3D',exact:true}).click()
 await page.locator('.experimental-world').waitFor()
 assert.equal(await read(g=>g.graphicsMode),'3d')
 assert.equal(await read(g=>JSON.stringify(g.save)),progression)
 await page.getByRole('button',{name:'Back',exact:true}).click()
 await page.keyboard.press('Escape')
 const capture=async()=>{
  const viewport=await page.locator('.experimental-world').boundingBox()
  await page.mouse.click(viewport.x+viewport.width/2,viewport.y+viewport.height/2)
  await page.waitForFunction(()=>document.pointerLockElement?.id==='game')
 }
 await capture()
 const camera=await read(g=>{
  const {camera,controls}=g.renderer3d
  controls.yaw=Math.PI/2
  controls.pitch=0
  g.scene.player.setPosition(440,270)
  g.renderer3d.frame(performance.now())
  return {perspective:camera.isPerspectiveCamera,eye:[...camera.position.toArray()]}
 })
 assert.deepEqual(camera,{perspective:true,eye:[440,17,270]})
 const rotation=await read(g=>{
  const controls=g.renderer3d.controls
  const initial=controls.yaw
  let travel=0
  for(let i=0;i<8;i++){
   const before=controls.yaw
   document.dispatchEvent(new MouseEvent('mousemove',{movementX:400,movementY:20}))
   travel+=Math.atan2(Math.sin(before-controls.yaw),Math.cos(before-controls.yaw))
  }
  const pitch=controls.pitch
  controls.yaw=initial;controls.pitch=0
  return {travel,pitch}
 })
 assert.ok(rotation.travel>Math.PI*2&&rotation.pitch<0)
 await walk('KeyW','x',455,1)
 assert.ok(Math.abs(await read(g=>g.scene.player.y)-270)<2)
 assert.ok(await read(g=>g.renderer3d.world.children.length)>50)
 if(process.env.CURSED_KNIGHT_TEST_CAPTURES)await page.screenshot({path:'/tmp/cursed-knight-3d-castle.png'})
 await atStation('Dungeon Gate')
 await page.getByRole('button',{name:'Begin descent'}).click()
 await capture()
 assert.deepEqual(await checkFloorMonsters(),forestAndFortress)
 assert.deepEqual(await checkCircleWarnings(),circleChecks)
 await read(g=>g.beginFloor(0))
 for(let floor=0;floor<4;floor++){
  await read(g=>{
   g.enter(g.rooms.find(r=>r.kind==='Combat').id,0,0)
   g.scene.invulnerable=Infinity
  })
  // Explicitly progress the fixture to the next floor after each rendered check.
  const rendering=await read(g=>{
   const renderer=g.renderer3d
   const target=g.scene.foes[0]
   renderer.controls.yaw=Math.atan2(target.x-g.scene.player.x,target.y-g.scene.player.y)
   renderer.frame(performance.now())
   const actor=renderer.actorsByFoe.get(target)
   return {actor:!!actor&&Math.abs(actor.root.position.x-target.x)<6&&Math.abs(actor.root.position.z-target.y)<6,
    rendered:renderer.renderer.info.render.triangles>200,floor:g.floor}
  })
  assert.deepEqual(rendering,{actor:true,rendered:true,floor})
  if(floor<3)await read(g=>g.beginFloor(g.floor+1))
 }
 await read(g=>{
  const scene=g.scene
  g.beginFloor(0)
  g.enter(g.rooms.find(r=>r.kind==='Miniboss').id,0,0)
  const mini=scene.foes[0]
  scene.player.setPosition(220,144)
  mini.x=255;mini.y=144;mini.next=scene.elapsed;mini.attacks=0;mini.miniWarning=undefined
  scene.invulnerable=Infinity
  scene.enemy(mini,.016)
  g.renderer3d.frame(performance.now())
 })
 assert.ok(await read(g=>g.renderer3d.markers.some(({mesh})=>mesh.visible&&mesh.material.color.getHex()===0xff7866)))
 if(process.env.CURSED_KNIGHT_TEST_CAPTURES)await page.screenshot({path:'/tmp/cursed-knight-3d-dungeon.png'})
 await read(g=>{
  const scene=g.scene
  g.beginFloor(0)
  g.enter(g.rooms.find(r=>r.kind==='Combat').id,0,0)
  scene.player.setPosition(220,144)
  scene.invulnerable=Infinity
  scene.nextAttack=0
  g.slot=1
  for(const foe of scene.foes){foe.slowPower=1;foe.slow=Infinity;foe.next=Infinity}
  const foe=scene.foes[0]
  foe.x=267;foe.y=144
  g.renderer3d.controls.yaw=Math.PI/2
  g.renderer3d.controls.pitch=0
  g.renderer3d.frame(performance.now())
 })
 const viewport=await page.locator('.experimental-world').boundingBox()
 await page.mouse.move(viewport.x+viewport.width/2,viewport.y+viewport.height/2)
 await read(g=>{g.renderer3d.controls.yaw=Math.PI/2;g.renderer3d.controls.pitch=0})
 await page.mouse.click(viewport.x+viewport.width/2,viewport.y+viewport.height/2)
 let connected=false
 for(let attempt=0;attempt<50&&!connected;attempt++){
  await page.waitForTimeout(40)
  connected=await read(g=>g.scene.foes.some(foe=>foe.hp<foe.max))
 }
 assert.ok(connected,JSON.stringify(await read(g=>({aim:g.scene.aimAngle,player:[g.scene.player.x,g.scene.player.y],targets:g.scene.foes.map(f=>[f.x,f.y]),shots:g.scene.shots.map(s=>[s.x,s.y,s.friendly]),next:g.scene.nextAttack}))))
 const meleeHp=await read(g=>{
  const scene=g.scene
  const foe=scene.foes.find(foe=>foe.hp===foe.max)
  g.slot=0;scene.nextAttack=0
  foe.x=245;foe.y=153
  return foe.hp
 })
 await page.mouse.click(viewport.x+viewport.width/2,viewport.y+viewport.height/2)
 await page.waitForFunction(async hp=>{
  const {game}=await import('/src/main.ts')
  return !game.scene.foes.some(foe=>foe.x===245&&foe.y===153&&foe.hp===hp)
 },meleeHp)
 const viewmodel=await read(g=>{
  const {renderer3d:r,scene}=g
  const swing=scene.lastSwingUntil
  scene.lastSwingUntil=0
  r.frame(performance.now())
  const idle=r.hands.rotation.z
  const melee=r.heldWeapon.children.map(part=>part.scale.toArray()).join()
  scene.lastSwingUntil=scene.elapsed+75
  r.frame(performance.now())
  const animated=Math.abs(r.hands.rotation.z-idle)>.5
  g.slot=1
  r.frame(performance.now())
  const ranged=r.heldWeapon.children.map(part=>part.scale.toArray()).join()
  g.slot=0;scene.lastSwingUntil=swing
  return {animated,distinct:melee!==ranged,visible:r.hands.visible}
 })
 assert.deepEqual(viewmodel,{animated:true,distinct:true,visible:true})
 await page.keyboard.press('Space')
 await page.waitForFunction(async()=>{
  const {game}=await import('/src/main.ts')
  return game.scene.nextRoll>game.scene.elapsed
 })
 await page.keyboard.press('KeyR')
 await page.waitForFunction(()=>document.pointerLockElement===null)
 assert.equal(await read(g=>g.menu),'relics')
 await page.keyboard.press('KeyR')
 await capture()
 const collision=await read(g=>{
  const scene=g.scene
  const {renderer3d}=g
  scene.player.setPosition(220,144)
  scene.pillars=[{x:250,y:144,r:12}]
  scene.drawRoom()
  renderer3d.controls.yaw=Math.PI/2
  renderer3d.controls.pitch=0
  renderer3d.frame(performance.now())
  const clear=!renderer3d.eye.blockers.some(block=>block.containsPoint(renderer3d.camera.position))
  const shot=scene.projectile(227,144,0,225,245,20,true)
  let travel=true
  for(let i=0;i<12&&travel;i++)travel=scene.collision(shot,16,.016)
  scene.shots=[]
  return clear&&!travel&&shot.x<250&&renderer3d.camera.position.x===220
 })
 assert.ok(collision)
 const returnToClassic=page.getByRole('button',{name:'Return to Classic 2D',exact:true})
 await page.keyboard.press('Escape')
 await page.getByRole('heading',{name:'Take a breath'}).waitFor()
 await page.waitForFunction(()=>document.pointerLockElement===null)
 assert.equal(await returnToClassic.count(),0)
 assert.equal(await page.getByRole('button',{name:'Graphics',exact:true}).count(),0)
 await page.getByRole('button',{name:'Settings and controls'}).click()
 assert.equal(await page.getByRole('button',{name:'Graphics',exact:true}).count(),0)
 assert.equal(await read(g=>localStorage.getItem('cursed-knight-graphics')),'3d')
 const afterCombat=await read(g=>{
  g.castle()
  return JSON.stringify(g.save)
 })
 assert.ok(JSON.parse(afterCombat).gold>=JSON.parse(progression).gold)
 await page.keyboard.press('Escape')
 const castlePosition=await read(g=>[g.scene.player.x,g.scene.player.y])
 await returnToClassic.click()
 assert.equal(await page.locator('.experimental-world').count(),0)
 assert.deepEqual(await read(g=>[g.scene.player.x,g.scene.player.y]),castlePosition)
 assert.equal(await read(g=>g.menu),'castle')
 assert.equal(await read(g=>g.scene.firstPerson),undefined)
 assert.equal(await read(g=>localStorage.getItem('cursed-knight-graphics')),'2d')
 await openGraphics()
 await page.getByRole('button',{name:'Experimental First-Person 3D',exact:true}).click()
 await page.locator('.experimental-world').waitFor()
 await page.reload()
 await page.locator('.experimental-world').waitFor()
 assert.equal(await read(g=>JSON.stringify(g.save)),afterCombat)
 await page.locator('.experimental-world').dispatchEvent('webglcontextlost')
 assert.equal(await page.locator('.experimental-world').count(),0)
 assert.equal(await read(g=>localStorage.getItem('cursed-knight-graphics')),'2d')
 assert.deepEqual(errors,[])
 console.log('Chromium smoke test passed')
} finally {
 await browser?.close()
 server.kill()
}
