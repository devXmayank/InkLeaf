// Navigation uses screen pixels. Drawing keeps its own page-coordinate system.
export function tabletNavigation(desk, sheet, menu, isHand, fingerWrites, cancelInk) {
  const contacts = new Map();
  const ignores = new Set();
  let scale = 1;
  let penId = null, drawingTouch=null;
  const limit = n => Math.min(5, Math.max(0.5, n));

  function layout() {
    const css = getComputedStyle(desk);
    const available = desk.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    sheet.style.width = Math.max(1, Math.min(1000, available)) * scale + 'px';
  }

  function setScale(value) {
    scale = limit(value);
    let option = menu.querySelector('[data-pinch]');
    const match = Array.from(menu.options).find(o => !o.hasAttribute('data-pinch') && Math.abs(Number(o.value) - scale) < .001);
    if (match) {
      option?.remove();
      menu.value = match.value;
    } else {
      if (!option) {
        option = new Option();
        option.dataset.pinch = '';
        menu.add(option);
      }
      option.text = Math.round(scale * 100) + '%';
      option.value = String(scale);
      menu.value = option.value;
    }
    layout();
  }

  function geometry() {
    const [a,b] = contacts.values();
    if (!b) return { x:a.x, y:a.y, distance:0 };
    return { x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.hypot(b.x-a.x,b.y-a.y) };
  }
  function stop(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  desk.addEventListener('pointerdown', e => {
    if(e.target.closest('#holdPage'))return;
    if(e.pointerType==='pen'&&drawingTouch){cancelInk();ignores.add(drawingTouch.id);drawingTouch=null}
    if (e.pointerType === 'pen' && !isHand()) {
      penId = e.pointerId;
      for (const id of contacts.keys()) ignores.add(id);
      contacts.clear();
      return;
    }
    if (e.pointerType !== 'touch' && !isHand()) return;
    if(e.pointerType==='touch'&&!isHand()&&penId===null&&fingerWrites()&&contacts.size===0){
     if(!drawingTouch){drawingTouch={id:e.pointerId,x:e.clientX,y:e.clientY};return}
     cancelInk();contacts.set(drawingTouch.id,drawingTouch);desk.setPointerCapture(drawingTouch.id);drawingTouch=null;
    }
    if (penId !== null || contacts.size >= 2) ignores.add(e.pointerId);
    else contacts.set(e.pointerId, {x:e.clientX,y:e.clientY});
    desk.setPointerCapture(e.pointerId);
    stop(e);
  }, true);
  desk.addEventListener('pointermove', e => {
    if(drawingTouch?.id===e.pointerId){drawingTouch.x=e.clientX;drawingTouch.y=e.clientY;return}
    if (ignores.has(e.pointerId)) { stop(e); return; }
    if (!contacts.has(e.pointerId)) return;
    const old = geometry();
    contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const next = geometry();
    const before = sheet.getBoundingClientRect();
    const fx = (old.x-before.left)/before.width, fy = (old.y-before.top)/before.height;
    if (contacts.size === 2 && old.distance > 1 && next.distance > 1) setScale(scale*next.distance/old.distance);
    const after = sheet.getBoundingClientRect();
    desk.scrollBy(after.left + fx*after.width-next.x, after.top + fy*after.height-next.y);
    stop(e);
  }, true);
  function finish(e) {
    if(e.type!=='lostpointercapture'&&drawingTouch?.id===e.pointerId)drawingTouch=null;
    if (e.pointerId === penId && (e.type !== 'lostpointercapture' || e.target === sheet)) penId = null;
    if (e.type === 'lostpointercapture' && e.target !== desk) return;
    if (contacts.delete(e.pointerId) || ignores.delete(e.pointerId)) stop(e);
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) desk.addEventListener(event,finish,true);
  window.addEventListener('blur',()=>{contacts.clear(); ignores.clear(); drawingTouch=null; penId=null;});
  menu.onchange = () => setScale(Number(menu.value));
  return layout;
}
