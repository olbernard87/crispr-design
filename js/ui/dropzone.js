/* ui/dropzone.js — the file drop zone, written once.
 *
 * The Design tab had a dashed drop zone with a title, a hint and the loaded
 * file name; the guide-check tab had a bare <input type="file"> in a label.
 * Same job, two appearances, and only one of them accepted a dragged file -
 * which is the worse half of the problem: a plain input looks like it cannot
 * take a drop, so nobody tries, and the tab that could was the only one that
 * told you so.
 *
 * Both now build from here. The accept list is a constant rather than a string
 * typed at each call: the two tabs already spelled the same five extensions in
 * two different orders, which is how a sixth gets added to one and not the
 * other.
 *
 * Pure markup and DOM wiring: no import, nothing above this layer. The caller
 * decides what a dropped file means.
 */
export const ACCEPT=".tsv,.txt,.csv,.xls,.xlsx";

/** One zone, as HTML. `hintId` is optional and only needed when the caller
 *  rewrites the hint later (the Design tab replaces it with a count). */
export function dropZone({id,inputId,title,hint,hintId,nameId,style}){
  return `<label class="drop" id="${id}"${style?` style="${style}"`:""}>
      <input type="file" id="${inputId}" accept="${ACCEPT}" hidden>
      <b>${title}</b>
      <span${hintId?` id="${hintId}"`:""}>${hint}</span>
      <span class="fname" id="${nameId}" hidden></span>
    </label>`;
}

/** Drag-and-drop on a zone. Idempotent per render: the markup is rebuilt each
 *  time, so the listeners go with the old nodes. */
export function wireDrop(zone,fn){
  if(!zone) return;
  ["dragenter","dragover"].forEach(ev=>zone.addEventListener(ev,e=>{
    e.preventDefault(); zone.classList.add("over"); }));
  ["dragleave","dragend"].forEach(ev=>zone.addEventListener(ev,e=>{
    e.preventDefault(); zone.classList.remove("over"); }));
  zone.addEventListener("drop",e=>{
    e.preventDefault(); zone.classList.remove("over");
    const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];
    if(f) fn(f);
  });
}

/** The loaded-file name shown inside a zone, in the caller's language. */
export function showName(nameId,name,fr){
  const e=document.getElementById(nameId); if(!e) return;
  e.textContent=name?(fr?"Chargé : ":"Loaded: ")+name:"";
  e.hidden=!name;
}
