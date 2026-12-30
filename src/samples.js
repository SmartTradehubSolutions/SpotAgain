// Fictional UI samples. The only location supplied to the search is the first user badge.
function examples(){
  const people=['Maya Chen','Alex Park','Sam Reid','Jo Rivera','Emi Ito'];
  const themes=[['#ff925f','#78282c'],['#bdb6ff','#343477'],['#b3e3db','#174a46'],['#ffda65','#72431e'],['#ffa8c9','#762461']];
  return ['Design chat','Activity','Team notes'].map((title,j)=>{
    const c=blank(720,948),t=c.getContext('2d');t.scale(2,2);
    const ink='#202037',gray='#74778b',border='#eef0f6';
    function box(x,y,w,h,r,color){t.fillStyle=color;t.beginPath();t.roundRect(x,y,w,h,r);t.fill()}
    function text(v,x,y,size=14,color=ink,bold=400){t.fillStyle=color;t.font=bold+' '+size+'px "Segoe UI", Arial, sans-serif';t.fillText(v,x,y)}
    function dot(x,y,r,color){t.beginPath();t.fillStyle=color;t.arc(x,y,r,0,Math.PI*2);t.fill()}
    function person(i,x,y){
      const [bg,fg]=themes[i];
      dot(x+16,y+16,16,bg);t.save();t.translate(x+16,y+16);t.rotate((i-2)*.14);
      dot(-5,-2,1.8,fg);dot(5,-2,1.8,fg);t.strokeStyle=fg;t.lineWidth=2;t.lineCap='round';t.beginPath();t.arc(0,1,6,.38,2.76);t.stroke();t.restore();
      text(people[i],x+42,y+21,16,ink,700);
    }
    box(0,0,360,474,0,'white');
    box(0,0,360,64,0,['#f2efff','#e3f7f0','#ffefdf'][j]);
    const accent=['#6b51db','#137c64','#c26132'][j];
    text(['#','↗','▤'][j],22,40,23,accent,700);text(title,52,40,20,ink,700);
    for(let i=0;i<3;i++)dot(312+9*i,33,2,accent);
    if(j===0){
      person(0,22,87);text('9:41 AM',268,108,12,gray);
      text('The new cover is ready!',64,138,15);
      // Tiny poster artwork
      t.save();t.beginPath();t.roundRect(64,152,269,110,10);t.clip();
      box(64,152,269,110,0,'#262951');
      dot(276,198,47,'#fa794f');dot(261,186,27,'#ffdc72');
      for(let i=0;i<3;i++){
        t.beginPath();t.moveTo(54,260);t.quadraticCurveTo(105,180+27*i,215,220+17*i);t.quadraticCurveTo(286,245+16*i,350,170+29*i);t.lineTo(350,290);t.lineTo(54,290);t.fillStyle=['#a399ff','#6e57df','#3f36a0'][i];t.fill()
      }
      text('Orbit.',82,201,34,'white',700);t.restore();
      person(1,22,285);text('9:45 AM',268,306,12,gray);text('Love the colors.',64,334,15);
      person(0,22,358);text('9:46 AM',268,379,12,gray);text('I’ll send it to the team.',64,407,15);
      box(22,428,316,32,10,'#f3f4f8');text('Write a message…',36,449,13,gray);
    } else if(j===1){
      text('TODAY',22,95,11,gray,650);
      [2,0,3,0].forEach((i,k)=>{
        let y=116+88*k;box(22,y+1,4,31,2,['#70c3b4','#987bf4','#ffbe64','#987bf4'][k]);
        person(i,42,y);text(['2m','8m','1h','2h'][k],310,y+20,13,gray);
        text(['created a new task','pinned the cover design','joined your workspace','shared a new file'][k],84,y+49,14);
        if(k!==3)box(42,y+67,296,1,0,border);
      })
    } else {
      ['Launch plan','Weekly sync','Things to try'].forEach((v,k)=>{
        let y=81+k*129;
        box(17,y,326,116,12,border);box(18,y+1,324,114,11,'white');
        text(v,35,y+29,17,ink,700);
        text(['Three things left to ship.','Friday at 10 works best.','Collect feedback from the beta.'][k],35,y+53,14,gray);
        person([0,4,0][k],35,y+69);
        box(243,y+72,82,26,13,['#e6f6ef','#fff0dd','#eeebff'][k]);text(['   Ready','  Review','   Ideas'][k],254,y+89,12,['#1d694e','#995916','#5837ce'][k],600);
      })
    }
    return {name:['chat.png','activity.png','notes.png'][j],canvas:c};
  })
}
const sampleBox={x:38,y:168,w:268,h:76};
