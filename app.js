(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const canvas = $("paintCanvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  const preview = $("previewCanvas"), pctx = preview.getContext("2d");
  const stack = $("canvasStack"), stage = $("stage");
  const state = {
    tool: "brush", color: "#39d98a", size: 12, opacity: 1, stabilizer: .2, spacing: .12,
    angle: 35, preset: "round", pressure: true, smoothing: true, drawing: false,
    points: [], start: null, curveMid: null, curveStage: 0, curveTangent: null, curveBendTangent: null, curveLastPointer: null, zoom: 1, pan: {x:0,y:0}, space: false,
    layers: [], activeLayer: 0, undo: [], redo: [], history: [], selectionPath: [], selectionMask: null, selectionBounds: null, selecting: false, stickerCount: 0
  };
  const palettes = [
    ["#101820","#FEE715","#F96167","#F9E795","#2F3C7E","#FBEAEB","#2BAE66","#FCF6F5"],
    ["#264653","#2A9D8F","#E9C46A","#F4A261","#E76F51","#F1FAEE","#457B9D","#1D3557"],
    ["#03045E","#0077B6","#00B4D8","#90E0EF","#CAF0F8","#6A4C93","#B8B8FF","#FFC6FF"],
    ["#1B1B1E","#373F51","#58A4B0","#A9BCD0","#D8DBE2","#F4F4F9","#E84855","#FFB400"],
    ["#2D1E2F","#563F1B","#9B7E46","#C9A66B","#E9D8A6","#6B9080","#A4C3B2","#CCE3DE"],
    ["#FFBE0B","#FB5607","#FF006E","#8338EC","#3A86FF","#06D6A0","#118AB2","#073B4C"]
  ];
  const toolNames = {brush:"Brush",pencil:"Pencil",ink:"Ink pen",calligraphy:"Calligraphy pen",eraser:"Eraser",line:"Straight line",curve:"Curve ruler",lasso:"Lasso selection",magic:"Magic select",pan:"Pan"};
  let activePointer = null, panStart = null, lastSmooth = null;

  const selectionOverlay=document.createElement("canvas");selectionOverlay.className="selection-outline";selectionOverlay.width=canvas.width;selectionOverlay.height=canvas.height;stack.appendChild(selectionOverlay);const sctx=selectionOverlay.getContext("2d");
  function updateSelectionButtons(){const has=!!state.selectionMask;["cropSelectionBtn","makeStickerBtn","deselectBtn"].forEach(id=>$(id).disabled=!has);}
  function clearSelection(){state.selectionMask=null;state.selectionBounds=null;state.selectionPath=[];sctx.clearRect(0,0,selectionOverlay.width,selectionOverlay.height);updateSelectionButtons();}
  function outline(path){sctx.clearRect(0,0,selectionOverlay.width,selectionOverlay.height);if(!path||path.length<2)return;sctx.save();sctx.lineWidth=2;sctx.setLineDash([6,4]);sctx.strokeStyle="#111";sctx.beginPath();sctx.moveTo(path[0].x,path[0].y);path.slice(1).forEach(p=>sctx.lineTo(p.x,p.y));sctx.closePath();sctx.stroke();sctx.lineDashOffset=5;sctx.strokeStyle="#fff";sctx.stroke();sctx.restore();}
  function maskFromPath(path){const m=document.createElement("canvas");m.width=canvas.width;m.height=canvas.height;const c=m.getContext("2d");c.fillStyle="#fff";c.beginPath();c.moveTo(path[0].x,path[0].y);path.slice(1).forEach(p=>c.lineTo(p.x,p.y));c.closePath();c.fill();const d=c.getImageData(0,0,m.width,m.height).data;let x0=m.width,y0=m.height,x1=0,y1=0,ok=false;for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++)if(d[(y*m.width+x)*4+3]){ok=true;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}return ok?{mask:m,bounds:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1}}:null;}
  function finishLasso(){if(state.selectionPath.length<3){clearSelection();return;}const r=maskFromPath(state.selectionPath);if(!r){clearSelection();return;}state.selectionMask=r.mask;state.selectionBounds=r.bounds;outline(state.selectionPath);updateSelectionButtons();toast("Lasso selection ready.");}
  function mergedArtwork(){const out=document.createElement("canvas");out.width=canvas.width;out.height=canvas.height;const c=out.getContext("2d");state.layers.forEach(l=>{if(l.visible)c.drawImage(l.canvas,0,0);});return out;}
  function magicSelect(pt){const src=mergedArtwork(),c=src.getContext("2d",{willReadFrequently:true}),im=c.getImageData(0,0,src.width,src.height),d=im.data,w=src.width,h=src.height,x=Math.max(0,Math.min(w-1,Math.floor(pt.x))),y=Math.max(0,Math.min(h-1,Math.floor(pt.y))),base=(y*w+x)*4,target=[d[base],d[base+1],d[base+2],d[base+3]],tol=+$('magicTolerance').value*2.55,seen=new Uint8Array(w*h),stackPts=[y*w+x],mask=document.createElement("canvas");mask.width=w;mask.height=h;const mc=mask.getContext("2d"),mi=mc.createImageData(w,h),md=mi.data;seen[y*w+x]=1;let x0=w,y0=h,x1=0,y1=0,count=0;while(stackPts.length){const n=stackPts.pop(),px=n%w,py=(n/w)|0,k=n*4,dist=Math.abs(d[k]-target[0])+Math.abs(d[k+1]-target[1])+Math.abs(d[k+2]-target[2])+Math.abs(d[k+3]-target[3]);if(dist>tol*4)continue;md[k]=md[k+1]=md[k+2]=md[k+3]=255;count++;x0=Math.min(x0,px);y0=Math.min(y0,py);x1=Math.max(x1,px);y1=Math.max(y1,py);for(const q of [px? n-1:-1,px<w-1?n+1:-1,py?n-w:-1,py<h-1?n+w:-1])if(q>=0&&!seen[q]){seen[q]=1;stackPts.push(q);}}if(!count){toast("No matching region found.");return;}mc.putImageData(mi,0,0);state.selectionMask=mask;state.selectionBounds={x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};sctx.clearRect(0,0,w,h);sctx.strokeStyle="#fff";sctx.setLineDash([5,4]);sctx.strokeRect(x0+.5,y0+.5,x1-x0,y1-y0);updateSelectionButtons();toast("Connected color region selected.");}
  function masked(source,mask){const out=document.createElement("canvas");out.width=source.width;out.height=source.height;const c=out.getContext("2d");c.drawImage(source,0,0);c.globalCompositeOperation="destination-in";c.drawImage(mask,0,0);return out;}
  function cropSelection(){if(!state.selectionMask)return;const b=state.selectionBounds;const cropped=state.layers.map(l=>{const m=masked(l.canvas,state.selectionMask),o=document.createElement("canvas");o.width=b.w;o.height=b.h;o.getContext("2d").drawImage(m,b.x,b.y,b.w,b.h,0,0,b.w,b.h);return o;});canvas.width=preview.width=selectionOverlay.width=b.w;canvas.height=preview.height=selectionOverlay.height=b.h;state.layers.forEach((l,i)=>{l.canvas.width=b.w;l.canvas.height=b.h;l.ctx.drawImage(cropped[i],0,0);});state.undo=[];state.redo=[];clearSelection();renderLayers();state.pan={x:0,y:0};setZoom(1);toast("Canvas cropped to selection.");}
  function downloadSticker(){if(!state.selectionMask)return;const b=state.selectionBounds,m=masked(mergedArtwork(),state.selectionMask),o=document.createElement("canvas");o.width=b.w;o.height=b.h;o.getContext("2d").drawImage(m,b.x,b.y,b.w,b.h,0,0,b.w,b.h);const layer=makeLayer("Sticker "+(++state.stickerCount));layer.ctx.drawImage(o,b.x,b.y);state.layers.push(layer);state.activeLayer=state.layers.length-1;renderLayers();o.toBlob(blob=>{if(blob){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="sticker-"+state.stickerCount+".png";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}});clearSelection();toast("Sticker created as a new layer and transparent PNG.");}
  function importSticker(file){if(!file)return;const url=URL.createObjectURL(file),img=new Image();img.onload=()=>{const l=makeLayer("Sticker "+(++state.stickerCount)),scale=Math.min(canvas.width*.42/img.width,canvas.height*.42/img.height,1),w=img.width*scale,h=img.height*scale;l.ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h);state.layers.push(l);state.activeLayer=state.layers.length-1;renderLayers();URL.revokeObjectURL(url);toast("Sticker imported as a new layer.");};img.onerror=()=>{URL.revokeObjectURL(url);toast("Could not open image.");};img.src=url;}
  // Clipboard paste: images become independent layers; plain text becomes a rendered text layer.
  function addImageBlobToCanvas(blob, layerName="Pasted image"){
    const url=URL.createObjectURL(blob),img=new Image();
    img.onload=()=>{const layer=makeLayer(layerName),scale=Math.min(canvas.width*.75/img.width,canvas.height*.75/img.height,1),w=img.width*scale,h=img.height*scale;layer.ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h);state.layers.push(layer);state.activeLayer=state.layers.length-1;renderLayers();URL.revokeObjectURL(url);toast("Clipboard image pasted as a new layer.");};
    img.onerror=()=>{URL.revokeObjectURL(url);toast("This clipboard image could not be read.");};img.src=url;
  }
  function addTextToCanvas(text){
    const clean=String(text||"").replace(/\r\n?/g,"\n").trim();if(!clean)return;
    const defaultSize=Math.max(12,Math.min(160,Math.round(state.size*3))),requested=prompt("Font size in pixels:",String(defaultSize));if(requested===null)return;
    const size=Math.max(6,Math.min(400,Number(requested)||defaultSize)),layer=makeLayer("Pasted text"),c=layer.ctx,pad=Math.ceil(size*.5),maxWidth=canvas.width-pad*2,lineHeight=size*1.25;
    c.font=`${size}px Arial, sans-serif`;c.textBaseline="top";c.fillStyle=state.color;const lines=[];
    clean.split("\n").forEach(paragraph=>{if(paragraph===""){lines.push("");return;}let line="";paragraph.split(/\s+/).forEach(word=>{const test=line?line+" "+word:word;if(line&&c.measureText(test).width>maxWidth){lines.push(line);line=word;}else line=test;});lines.push(line);});
    let y=Math.max(pad,(canvas.height-lines.length*lineHeight)/2);lines.forEach(line=>{if(line)c.fillText(line,pad,y);y+=lineHeight;});state.layers.push(layer);state.activeLayer=state.layers.length-1;renderLayers();toast("Clipboard text pasted as a new text layer.");
  }
  async function pasteFromClipboardButton(){
    if(!navigator.clipboard||!navigator.clipboard.read){toast("Clipboard read needs HTTPS and browser permission. Try Ctrl+V instead.");return;}
    try{const items=await navigator.clipboard.read();for(const item of items){const imageType=item.types.find(t=>t.startsWith("image/"));if(imageType){addImageBlobToCanvas(await item.getType(imageType));return;}if(item.types.includes("text/plain")){addTextToCanvas(await (await item.getType("text/plain")).text());return;}if(item.types.includes("text/html")){const html=await (await item.getType("text/html")).text();const text=new DOMParser().parseFromString(html,"text/html").body.innerText;if(text)addTextToCanvas(text);return;}}toast("No supported image or text snippet found in clipboard.");}
    catch(err){toast("Clipboard permission was blocked. Try Ctrl+V or allow clipboard access.");}
  }
  function handlePasteEvent(e){
    const items=Array.from(e.clipboardData?.items||[]),imageItem=items.find(item=>item.type.startsWith("image/"));
    if(imageItem){e.preventDefault();const blob=imageItem.getAsFile();if(blob)addImageBlobToCanvas(blob);return;}
    const plain=e.clipboardData?.getData("text/plain");
    const html=e.clipboardData?.getData("text/html");
    const text=plain||(html?new DOMParser().parseFromString(html,"text/html").body.innerText:"");
    if(text){e.preventDefault();addTextToCanvas(text);}
  }


  function makeLayer(name) {
    const c = document.createElement("canvas"); c.width=canvas.width; c.height=canvas.height;
    c.className="layer-canvas"; c.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
    stack.insertBefore(c, preview);
    return {name, canvas:c, ctx:c.getContext("2d"), visible:true};
  }
  function initLayers() {
    state.layers = [makeLayer("Sketch")]; state.activeLayer=0; renderLayers();
    ctx.clearRect(0,0,canvas.width,canvas.height);
    canvas.style.display="none";
  }
  function currentLayer(){return state.layers[state.activeLayer];}
  function renderLayers(){
    $("layersList").innerHTML="";
    state.layers.forEach((l,i)=>{
      l.canvas.style.display=l.visible?"block":"none";
      const row=document.createElement("div"); row.className="layer-item"+(i===state.activeLayer?" active":"");
      row.innerHTML=`<input type="checkbox" ${l.visible?"checked":""} aria-label="Toggle layer visibility"><span class="layer-name"></span>`;
      row.querySelector(".layer-name").textContent=l.name;
      row.querySelector("input").addEventListener("change",e=>{l.visible=e.target.checked;l.canvas.style.display=l.visible?"block":"none";});
      row.addEventListener("click",e=>{if(e.target.tagName!=="INPUT"){state.activeLayer=i;renderLayers();}});
      $("layersList").appendChild(row);
    });
  }
  function snapshot(){
    const l=currentLayer(); if(!l)return;
    state.undo.push({layer:state.activeLayer,data:l.ctx.getImageData(0,0,l.canvas.width,l.canvas.height)});
    if(state.undo.length>35)state.undo.shift(); state.redo=[];
  }
  function restore(entry){const l=state.layers[entry.layer];if(l)l.ctx.putImageData(entry.data,0,0);}
  function undo(){if(!state.undo.length)return;const e=state.undo.pop(),l=state.layers[e.layer];state.redo.push({layer:e.layer,data:l.ctx.getImageData(0,0,l.canvas.width,l.canvas.height)});restore(e);}
  function redo(){if(!state.redo.length)return;const e=state.redo.pop(),l=state.layers[e.layer];state.undo.push({layer:e.layer,data:l.ctx.getImageData(0,0,l.canvas.width,l.canvas.height)});restore(e);}
  function setTool(tool){if(tool!=="curve"&&state.curveStage!==0)clearCurve();state.tool=tool;document.querySelectorAll(".tool").forEach(b=>b.classList.toggle("active",b.dataset.tool===tool));$("toolName").textContent=toolNames[tool];$("statusText").textContent=tool==="curve"?"Curve ruler: drag to set start direction; move to pull curve; click to pin bend; click again to finish.":tool==="line"?"Drag to set the straight line length and angle, then release.":"Ready · "+toolNames[tool];}
  function pointFromEvent(e){
    const r=preview.getBoundingClientRect();
    return {x:(e.clientX-r.left)/r.width*canvas.width,y:(e.clientY-r.top)/r.height*canvas.height,p:state.pressure?(e.pressure||.5):1};
  }
  function brushConfig(c,pt){
    const pressure=state.pressure?Math.max(.08,Math.min(1,pt.p||.5)):1;
    let size=state.size*(state.tool==="ink"?(.65+.7*pressure):state.tool==="pencil"?.75+.35*pressure:state.tool==="calligraphy"?1:pressure);
    c.globalAlpha=state.opacity*(state.tool==="eraser"?1:1);
    c.fillStyle=state.tool==="eraser"?"#000":state.color;
    c.strokeStyle=state.tool==="eraser"?"#000":state.color;
    c.lineCap="round";c.lineJoin="round";
    if(state.tool==="calligraphy"||state.preset==="flat"){
      c.lineWidth=size;c.lineCap="butt";
    } else c.lineWidth=size;
    if(state.tool==="pencil"||state.preset==="texture")c.globalAlpha*=.55;
    if(state.preset==="soft"){c.shadowColor=state.color;c.shadowBlur=size*.55;}
    else c.shadowBlur=0;
    return {size,pressure};
  }
  function drawSegment(c,a,b){
    const cfg=brushConfig(c,b);
    if(state.tool==="calligraphy"||state.preset==="flat"){
      const angle=(state.angle-90)*Math.PI/180, dx=Math.cos(angle)*cfg.size*.55,dy=Math.sin(angle)*cfg.size*.55;
      c.beginPath();c.moveTo(a.x-dx,a.y-dy);c.lineTo(b.x-dx,b.y-dy);c.lineTo(b.x+dx,b.y+dy);c.lineTo(a.x+dx,a.y+dy);c.closePath();
      c.fillStyle=state.color;c.fill();
    }else{
      c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
      if(state.tool==="brush"||state.tool==="ink"||state.tool==="pencil"){
        c.beginPath();c.arc(b.x,b.y,Math.max(1,cfg.size/2),0,Math.PI*2);c.fillStyle=state.color;c.fill();
      }
    }
    c.shadowBlur=0;c.globalAlpha=1;
  }
  function drawStroke(points,c){
    if(points.length===1){const p=points[0];drawSegment(c,p,{...p});return;}
    for(let i=1;i<points.length;i++)drawSegment(c,points[i-1],points[i]);
  }
  function unitVector(a,b){const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;return{x:dx/len,y:dy/len};}
  function drawCurvePath(c,start,bend,end,firstTangent,bendTangent,previewOnly=false){
    const d1=Math.hypot(bend.x-start.x,bend.y-start.y),d2=Math.hypot(end.x-bend.x,end.y-bend.y);
    const h1=Math.max(12,Math.min(d1*.42,Math.hypot(firstTangent.x,firstTangent.y)*.65));
    const h2=Math.max(12,Math.min(Math.min(d1,d2)*.38,Math.max(18,d2*.42)));
    const t1=unitVector({x:0,y:0},firstTangent),tb=bendTangent||unitVector(start,bend),
      c1={x:start.x+t1.x*h1,y:start.y+t1.y*h1},c2={x:bend.x-tb.x*h2,y:bend.y-tb.y*h2},
      c3={x:bend.x+tb.x*h2,y:bend.y+tb.y*h2},c4={x:end.x-(end.x-bend.x)*.28,y:end.y-(end.y-bend.y)*.28};
    c.beginPath();c.moveTo(start.x,start.y);c.bezierCurveTo(c1.x,c1.y,c2.x,c2.y,bend.x,bend.y);c.bezierCurveTo(c3.x,c3.y,c4.x,c4.y,end.x,end.y);c.stroke();
  }
  function renderPreview(){
    pctx.clearRect(0,0,preview.width,preview.height);
    pctx.save();pctx.globalAlpha=state.opacity;pctx.strokeStyle=state.color;pctx.fillStyle=state.color;pctx.lineWidth=state.size;pctx.lineCap="round";pctx.lineJoin="round";
    if(state.tool==="line"&&state.start&&state.points.length){pctx.beginPath();pctx.moveTo(state.start.x,state.start.y);pctx.lineTo(state.points.at(-1).x,state.points.at(-1).y);pctx.stroke();}
    if(state.tool==="curve"&&state.start){
      if(state.curveStage===-1&&state.points.length){pctx.beginPath();pctx.moveTo(state.start.x,state.start.y);pctx.lineTo(state.points.at(-1).x,state.points.at(-1).y);pctx.stroke();}
      else if(state.curveStage===1&&state.curveMid){const end=state.curveMid,first=state.curveTangent||{x:end.x-state.start.x,y:end.y-state.start.y};pctx.beginPath();pctx.moveTo(state.start.x,state.start.y);const v=unitVector({x:0,y:0},first),handle=Math.max(12,Math.min(Math.hypot(end.x-state.start.x,end.y-state.start.y)*.45,Math.hypot(first.x,first.y)*.65));pctx.bezierCurveTo(state.start.x+v.x*handle,state.start.y+v.y*handle,end.x-(end.x-state.start.x)*.25,end.y-(end.y-state.start.y)*.25,end.x,end.y);pctx.stroke();}
      else if(state.curveStage===2&&state.curveMid&&state.points.length){drawCurvePath(pctx,state.start,state.curveMid,state.points[0],state.curveTangent,state.curveBendTangent,true);}
    }
    pctx.restore();
  }
  function onDown(e){
    if(e.button!==0)return; preview.setPointerCapture(e.pointerId);activePointer=e.pointerId;
    const pt=pointFromEvent(e);
    if(state.tool==="lasso"){clearSelection();state.selecting=true;state.selectionPath=[pt];outline(state.selectionPath);return;}
    if(state.tool==="magic"){clearSelection();magicSelect(pt);return;}
    if(state.tool==="pan"||state.space){panStart={x:e.clientX,y:e.clientY,pan:{...state.pan}};return;}
    if(state.tool==="curve"){
      if(state.curveStage===0){state.start=pt;state.points=[pt];state.curveStage=-1;state.drawing=true;state.curveLastPointer=pt;renderPreview();$("statusText").textContent="Drag to set the starting direction and length, then release. Move to pull the curve toward its bend.";return;}
      if(state.curveStage===1){state.curveMid=pt;if(!state.curveBendTangent)state.curveBendTangent={x:pt.x-state.start.x,y:pt.y-state.start.y};state.curveStage=2;state.points=[pt];state.curveLastPointer=pt;renderPreview();$("statusText").textContent="Bend pinned. Move to shape the outgoing curve, then click to finish.";return;}
      if(state.curveStage===2){const end=pt,c=currentLayer().ctx;snapshot();c.save();c.globalAlpha=state.opacity;c.strokeStyle=state.color;c.lineWidth=state.size;c.lineCap="round";c.lineJoin="round";drawCurvePath(c,state.start,state.curveMid,end,state.curveTangent,state.curveBendTangent);c.restore();clearCurve();$("statusText").textContent="Curve created.";return;}
    }
    snapshot();state.drawing=true;state.start=pt;state.points=[pt];lastSmooth=pt;
    if(state.tool==="line"){renderPreview();return;}
    if(state.tool==="eraser")currentLayer().ctx.globalCompositeOperation="destination-out";
    else currentLayer().ctx.globalCompositeOperation="source-over";
    drawStroke([pt],currentLayer().ctx);
  }
  function onMove(e){
    const pt=pointFromEvent(e);$("pointerText").textContent=`${Math.round(pt.x)} × ${Math.round(pt.y)} px`;
    if(state.selecting){const prev=state.selectionPath[state.selectionPath.length-1];if(Math.hypot(pt.x-prev.x,pt.y-prev.y)>3){state.selectionPath.push(pt);outline(state.selectionPath);}return;}
    if(panStart){state.pan.x=panStart.pan.x+(e.clientX-panStart.x);state.pan.y=panStart.pan.y+(e.clientY-panStart.y);applyTransform();return;}
    if(state.tool==="curve"&&state.curveStage===-1&&state.start&&state.drawing){state.points=[pt];renderPreview();return;}
    if(state.tool==="curve"&&state.curveStage===1&&state.start){const prev=state.curveLastPointer||state.start,dx=pt.x-prev.x,dy=pt.y-prev.y;if(Math.hypot(dx,dy)>0.5)state.curveBendTangent={x:dx,y:dy};state.curveMid=pt;state.curveLastPointer=pt;renderPreview();return;}
    if(state.tool==="curve"&&state.curveStage===2&&state.start){state.points=[pt];renderPreview();return;}
    if(!state.drawing&&state.tool!=="line")return;
    if(state.tool==="line"&&state.start){state.points=[pt];renderPreview();return;}
    if(!state.drawing)return;
    const amount=state.stabilizer*.82;
    const smooth={x:lastSmooth.x+(pt.x-lastSmooth.x)*(1-amount),y:lastSmooth.y+(pt.y-lastSmooth.y)*(1-amount),p:pt.p};
    drawSegment(currentLayer().ctx,lastSmooth,smooth);lastSmooth=smooth;state.points.push(smooth);
  }
  function onUp(e){
    if(state.selecting){state.selecting=false;finishLasso();return;}
    if(panStart){panStart=null;return;}
    if(state.tool==="curve"&&state.curveStage===-1&&state.start){const end=state.points.at(-1)||state.start;state.curveTangent={x:end.x-state.start.x,y:end.y-state.start.y};if(Math.hypot(state.curveTangent.x,state.curveTangent.y)<2){clearCurve();return;}state.drawing=false;state.curveStage=1;state.curveMid=end;state.curveLastPointer=end;state.curveBendTangent={x:state.curveTangent.x,y:state.curveTangent.y};renderPreview();$("statusText").textContent="Now move the cursor to pull the curve. Click to pin the bend point and its angle.";return;}
    if(state.tool==="line"&&state.start&&state.points.length){const end=state.points.at(-1),c=currentLayer().ctx;snapshot();c.globalAlpha=state.opacity;c.strokeStyle=state.color;c.lineWidth=state.size;c.lineCap="round";c.beginPath();c.moveTo(state.start.x,state.start.y);c.lineTo(end.x,end.y);c.stroke();c.globalAlpha=1;pctx.clearRect(0,0,preview.width,preview.height);state.start=null;state.points=[];}
    if(state.drawing){state.drawing=false;const c=currentLayer().ctx;c.globalCompositeOperation="source-over";c.globalAlpha=1;c.shadowBlur=0;state.start=null;state.points=[];}
  }
  function clearCurve(){state.start=null;state.curveMid=null;state.curveStage=0;state.curveTangent=null;state.curveBendTangent=null;state.curveLastPointer=null;state.points=[];state.drawing=false;pctx.clearRect(0,0,preview.width,preview.height);}
  preview.addEventListener("pointerdown",onDown);preview.addEventListener("pointermove",onMove);preview.addEventListener("pointerup",onUp);preview.addEventListener("pointercancel",onUp);
  function applyTransform(){stack.style.transform=`translate(${state.pan.x}px,${state.pan.y}px) scale(${state.zoom})`;$("zoomLabel").textContent=Math.round(state.zoom*100)+"%";}
  function setZoom(v){state.zoom=Math.max(.25,Math.min(3,v));applyTransform();}
  function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),1800);}
  function updateSettings(){
    state.size=+$("sizeRange").value;state.opacity=+$("opacityRange").value/100;state.stabilizer=+$("stabilizerRange").value/100;state.spacing=+$("spacingRange").value/100;state.angle=+$("angleRange").value;
    state.preset=$("brushPreset").value;state.pressure=$("pressureToggle").checked;state.smoothing=$("smoothingToggle").checked;
    $("sizeValue").textContent=state.size+" px";$("opacityValue").textContent=Math.round(state.opacity*100)+"%";$("stabilizerValue").textContent=Math.round(state.stabilizer*100)+"%";$("spacingValue").textContent=Math.round(state.spacing*100)+"%";$("angleValue").textContent=state.angle+"°";
  }
  ["sizeRange","opacityRange","stabilizerRange","spacingRange","angleRange","brushPreset","pressureToggle","smoothingToggle"].forEach(id=>$(id).addEventListener("input",updateSettings));
  function setColor(v,remember=true){if(!/^#[0-9a-f]{6}$/i.test(v))return;state.color=v;$("colorWheel").value=v;$("hexInput").value=v.toUpperCase();$("currentSwatch").style.background=v;if(remember){state.history=[v,...state.history.filter(x=>x!==v)].slice(0,12);renderHistory();}}
  $("colorWheel").addEventListener("input",e=>setColor(e.target.value));$("hexInput").addEventListener("change",e=>setColor(e.target.value));
  $("opacityColor").addEventListener("input",e=>{$("opacityRange").value=e.target.value;updateSettings();});
  function renderPalettes(){const g=$("paletteGrid");g.innerHTML="";palettes.flat().forEach(col=>{const b=document.createElement("button");b.className="palette-chip";b.style.background=col;b.title=col;b.addEventListener("click",()=>setColor(col));g.appendChild(b);});}
  function renderHistory(){const g=$("historyGrid");g.innerHTML="";state.history.forEach(col=>{const b=document.createElement("button");b.className="history-chip";b.style.background=col;b.title=col;b.addEventListener("click",()=>setColor(col,false));g.appendChild(b);});}
  $("randomPaletteBtn").addEventListener("click",()=>{const colors=palettes[Math.floor(Math.random()*palettes.length)];$("paletteGrid").innerHTML="";colors.forEach(col=>{const b=document.createElement("button");b.className="palette-chip";b.style.background=col;b.addEventListener("click",()=>setColor(col));$("paletteGrid").appendChild(b);});});
  $("clearHistoryBtn").addEventListener("click",()=>{state.history=[];renderHistory();});
  $("magicTolerance").addEventListener("input",e=>$("toleranceValue").textContent=e.target.value);
  $("cropSelectionBtn").addEventListener("click",cropSelection);$("makeStickerBtn").addEventListener("click",downloadSticker);
  $("deselectBtn").addEventListener("click",()=>{clearSelection();toast("Selection cleared.");});
  $("importStickerBtn").addEventListener("click",()=>$("stickerFileInput").click());
  $("stickerFileInput").addEventListener("change",e=>{importSticker(e.target.files[0]);e.target.value="";});
  $("pasteClipboardBtn").addEventListener("click",pasteFromClipboardButton);
  window.addEventListener("paste",handlePasteEvent);
  document.querySelectorAll(".tool").forEach(b=>b.addEventListener("click",()=>setTool(b.dataset.tool)));
  $("undoBtn").addEventListener("click",undo);$("redoBtn").addEventListener("click",redo);
  $("zoomInBtn").addEventListener("click",()=>setZoom(state.zoom*1.15));$("zoomOutBtn").addEventListener("click",()=>setZoom(state.zoom/1.15));$("fitBtn").addEventListener("click",()=>{state.pan={x:0,y:0};setZoom(1);});
  $("addLayerBtn").addEventListener("click",()=>{state.layers.push(makeLayer("Layer "+(state.layers.length+1)));state.activeLayer=state.layers.length-1;renderLayers();});
  $("deleteLayerBtn").addEventListener("click",()=>{if(state.layers.length===1){currentLayer().ctx.clearRect(0,0,canvas.width,canvas.height);}else{const l=state.layers.splice(state.activeLayer,1)[0];l.canvas.remove();state.activeLayer=Math.max(0,state.activeLayer-1);}renderLayers();});
  $("layerUpBtn").addEventListener("click",()=>moveLayer(-1));$("layerDownBtn").addEventListener("click",()=>moveLayer(1));
  function moveLayer(d){const i=state.activeLayer,j=i+d;if(j<0||j>=state.layers.length)return;[state.layers[i],state.layers[j]]=[state.layers[j],state.layers[i]];state.activeLayer=j;state.layers.forEach(l=>stack.insertBefore(l.canvas,preview));renderLayers();}
  function compositeCanvas(){
    const out=document.createElement("canvas");out.width=canvas.width;out.height=canvas.height;const c=out.getContext("2d");
    state.layers.forEach(l=>{if(l.visible)c.drawImage(l.canvas,0,0);});return out;
  }
  function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  $("exportBtn").addEventListener("click",()=>compositeCanvas().toBlob(b=>downloadBlob(b,"my-drawing.png")));
  const DB_NAME="MyDrawingStudio",STORE="projects";
  function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:"id"});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
  async function saveProject(){
    const db=await openDB(),layers=[];
    for(const l of state.layers)layers.push({name:l.name,visible:l.visible,data:l.canvas.toDataURL("image/png")});
    const project={id:"latest",name:$("canvasLabel").textContent,updated:new Date().toISOString(),width:canvas.width,height:canvas.height,layers};
    await new Promise((res,rej)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put(project);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});
    db.close();toast("Project saved in this browser.");
  }
  $("saveBtn").addEventListener("click",()=>saveProject().catch(()=>toast("Could not save project.")));
  async function loadProject(){
    const db=await openDB();const project=await new Promise((res,rej)=>{const req=db.transaction(STORE).objectStore(STORE).get("latest");req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});db.close();
    if(!project)return;
    canvas.width=preview.width=selectionOverlay.width=project.width;canvas.height=preview.height=selectionOverlay.height=project.height;
    state.layers.forEach(l=>l.canvas.remove());state.layers=[];
    for(const item of project.layers){const l=makeLayer(item.name);l.visible=item.visible;await new Promise(resolve=>{const im=new Image();im.onload=()=>{l.ctx.drawImage(im,0,0);resolve();};im.src=item.data;});state.layers.push(l);}
    state.activeLayer=0;$("canvasLabel").textContent=project.name;renderLayers();
  }
  $("newCanvasBtn").addEventListener("click",()=>{const w=prompt("Canvas width in pixels (e.g. 1600):","1600"),h=prompt("Canvas height in pixels (e.g. 1000):","1000");if(!w||!h||+w<100||+h<100||+w>6000||+h>6000)return;canvas.width=preview.width=selectionOverlay.width=+w;canvas.height=preview.height=selectionOverlay.height=+h;clearSelection();state.layers.forEach(l=>l.canvas.remove());state.layers=[];state.layers=[makeLayer("Sketch")];state.activeLayer=0;state.undo=[];state.redo=[];renderLayers();$("canvasLabel").textContent="Untitled canvas";});
  window.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&state.curveStage!==0){clearCurve();$("statusText").textContent="Curve cancelled.";return;}
    if(["INPUT","TEXTAREA","SELECT"].includes(document.activeElement.tagName))return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();undo();return;}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"){e.preventDefault();redo();return;}
    const keys={b:"brush",p:"pencil",i:"ink",c:"calligraphy",e:"eraser",l:"line",q:"curve",s:"lasso",m:"magic"};
    if(keys[e.key.toLowerCase()])setTool(keys[e.key.toLowerCase()]);
    if(e.code==="Space"){state.space=true;preview.style.cursor="grab";}
  });
  window.addEventListener("keyup",e=>{if(e.code==="Space"){state.space=false;preview.style.cursor="crosshair";}});
  if("serviceWorker" in navigator && location.protocol.startsWith("http"))window.addEventListener("load",()=>navigator.serviceWorker.register("service-worker.js").catch(()=>{}));
  initLayers();renderPalettes();setColor(state.color);updateSettings();setTool("brush");loadProject().catch(()=>{});
})();
