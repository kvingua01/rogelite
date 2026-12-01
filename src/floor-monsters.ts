type Part = [x:number,y:number,z:number,width:number,height:number,depth:number,color:number]
type Monster = {name:string; kind:number; role:'melee'|'ranged'|'special'; reach:number; color:number; motion:'stride'|'scuttle'|'pulse'|'hover'|'slither'; body:Part[]}

export const floorMonsters = {
 wolf:{name:'Corrupted Wolf',kind:0,role:'melee',reach:64,color:0xadb198,motion:'stride',body:[[-2,8,0,13,7,12,0x5c6652],[5,11,4,8,8,8,0x858c66],[8,8,9,7,4,5,0xaaa790],[-10,9,-7,5,4,7,0x54624a],[2,16,3,3,5,3,0x465140],[7,16,3,3,5,3,0x465140]]},
 spider:{name:'Poison Spider',kind:1,role:'ranged',reach:235,color:0x9bc65d,motion:'scuttle',body:[[0,7,-3,12,9,12,0x535142],[0,5,5,8,6,7,0x847956],[0,9,-3,5,5,6,0x8bb752]]},
 mushroom:{name:'Blighted Mushroom',kind:2,role:'special',reach:150,color:0xa2c787,motion:'pulse',body:[[0,6,0,7,12,7,0xc8b98b],[0,14,0,18,7,16,0x795975],[-4,18,1,4,2,4,0xd5a4ab],[5,17,3,4,2,4,0xe0b6a0]]},
 tree:{name:'Living Tree',kind:3,role:'melee',reach:63,color:0xa9905c,motion:'stride',body:[[0,9,0,10,17,8,0x73543f],[-7,12,0,6,4,6,0x775840],[7,15,2,6,5,6,0x775840],[0,19,0,17,5,11,0x68724a],[-5,21,-2,6,3,6,0x85965a]]},
 crawler:{name:'Thorn Crawler',kind:5,role:'special',reach:155,color:0xd9b57b,motion:'scuttle',body:[[0,6,0,16,8,12,0x64704b],[-5,12,-2,3,7,3,0xcbbf82],[0,14,0,3,9,3,0xcbbf82],[5,12,2,3,7,3,0xcbbf82]]},
 witch:{name:'Forest Witch',kind:6,role:'ranged',reach:235,color:0xcab2ef,motion:'hover',body:[[0,7,0,14,9,10,0x543b67],[0,14,0,8,8,7,0x826b8a],[0,17,0,12,2,11,0x391f50],[1,20,-1,5,5,5,0x542c68],[7,8,4,2,16,2,0x9d7a55],[7,17,4,4,4,4,0xc8a3e3]]},
 knight:{name:'Infernal Knight',kind:0,role:'melee',reach:31,color:0xffb480,motion:'stride',body:[[0,11,0,12,10,8,0x543a48],[0,18,0,8,7,8,0x6e4b55],[0,18,4,7,2,1,0xff8b53],[-7,13,1,4,6,6,0xa75343],[7,13,1,4,6,6,0xa75343]]},
 imp:{name:'Fire Imp',kind:1,role:'ranged',reach:235,color:0xff9863,motion:'hover',body:[[0,10,0,9,11,6,0xa94e48],[-8,13,-2,6,7,2,0x673447],[8,13,-2,6,7,2,0x673447],[0,16,1,9,7,7,0xca6052],[-3,20,1,2,4,2,0xffb17b],[3,20,1,2,4,2,0xffb17b]]},
 golem:{name:'Magma Golem',kind:2,role:'special',reach:93,color:0xf9a355,motion:'pulse',body:[[0,10,0,12,14,11,0x52444a],[-7,10,1,5,9,7,0x604b50],[7,10,1,5,9,7,0x604b50],[0,18,0,9,6,8,0x655154],[0,12,5,3,9,2,0xfa7b45],[0,18,4,6,2,2,0xffc279]]},
 serpent:{name:'Flame Serpent',kind:3,role:'special',reach:105,color:0xe98852,motion:'slither',body:[[-6,4,-5,7,6,5,0x944531],[0,5,-2,8,7,6,0xb74e32],[5,9,1,7,14,6,0xd75d38],[5,17,4,9,6,8,0xf38049],[5,17,8,6,2,1,0xffcc78]]},
 hound:{name:'Hellhound',kind:5,role:'melee',reach:55,color:0xfd8461,motion:'stride',body:[[-1,7,-1,15,7,13,0x4b323a],[5,12,4,9,8,8,0x784146],[7,10,8,8,4,6,0xcc4d3d],[-4,14,-4,3,7,3,0xe56448],[0,15,-4,3,9,3,0xe56448],[-9,9,-8,5,4,7,0x9b4439]]},
 warlock:{name:'Infernal Warlock',kind:6,role:'special',reach:225,color:0xffaa76,motion:'hover',body:[[0,7,0,14,11,11,0x642b3d],[0,13,0,10,8,8,0x8b4044],[0,18,0,7,8,7,0x413044],[-4,18,0,2,7,2,0xb35448],[4,18,0,2,7,2,0xb35448],[-8,11,4,3,3,3,0xff804f],[8,11,4,3,3,3,0xffad66]]},
} satisfies Record<string,Monster>
export type MonsterId=keyof typeof floorMonsters
export const monsterRosters:Partial<Record<number,MonsterId[]>>={
 1:['wolf','spider','mushroom','tree','crawler','witch'],
 2:['knight','imp','golem','serpent','hound','warlock'],
}
