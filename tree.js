const ctx=document.querySelector('canvas').getContext('2d')
let seed=71
function rand(){return (seed=seed*16807%2147483647)/2147483647}
function dot(x,y,r,c){
 ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()
}
function glow(x,y,r){
 let g=ctx.createRadialGradient(x,y,0,x,y,r)
 g.addColorStop(0,'#fff6b8');g.addColorStop(.14,'#ffc347bb');g.addColorStop(1,'#ff760000')
 dot(x,y,r,g);dot(x,y,r*.09,'#fffde2')
}
for(let i=0;i<420;i++)dot(rand()*1100,rand()*1300,rand()*2.5,'#ffdfaa88')
ctx.fillStyle='#361a0c';ctx.fillRect(512,1100,76,160)
for(let t=10;t>=0;t--){
 let y=200+t*93,w=76+t*39
 for(let j=0;j<650;j++){
  let a=rand()*2-1,x=550+a*w,b=y+Math.abs(a)*90-rand()*155*(1-Math.abs(a))
  ctx.strokeStyle=['#08170e','#102319','#213625','#374627','#55522a'][Math.floor(rand()**1.6*5)]
  ctx.beginPath();ctx.moveTo(x-a*38,b-45);ctx.lineTo(x,b)
  for(let k=0;k<8;k++){
   let f=rand();ctx.moveTo(x-a*38*f,b-45*f);ctx.lineTo(x-a*38*f+rand()*34-17,b-45*f+rand()*28)
  }
  ctx.stroke()
 }
}
for(let t=0;t<9;t++){
 let w=65+t*48
 for(let i=-w;i<w;i+=4){
 let y=187+118*t+55*Math.cos(i/w*3)+i*.09
 dot(550+i,y+rand()*10,rand()*5,'#e5af55')
 if(rand()<.24)glow(550+i,y,18+rand()*26)
 }
}
for(let i=0;i<540;i++){
 let h=rand()*1010,x=550+(rand()-.5)*(.87*h+65)
 glow(x,h+176,rand()*29+6)
}
glow(550,96,125)
ctx.beginPath()
for(let i=0;i<10;i++){
 let r=i%2?38:81
 ctx.lineTo(550+r*Math.sin(i*Math.PI/5),96-r*Math.cos(i*Math.PI/5))
}
ctx.fillStyle='#ffdc78';ctx.fill();glow(550,96,52)
