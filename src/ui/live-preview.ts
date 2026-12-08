// Keep native pointer capture, keyboard focus, expanded disclosure panels and scroll
// positions while replacing the text and visuals derived from a decision in progress.
export function updatePreview(container:Element, html:string) {
  const template=document.createElement('template');
  template.innerHTML=html;
  updateChildren(container,template.content);
}
function updateChildren(current:Node, next:Node) {
  let oldChild=current.firstChild;
  for(const newChild of next.childNodes){
    if(!oldChild){current.appendChild(newChild.cloneNode(true));continue}
    const following=oldChild.nextSibling;
    if(oldChild.nodeName!==newChild.nodeName) current.replaceChild(newChild.cloneNode(true),oldChild);
    else if(!oldChild.isEqualNode(newChild)){
      if(oldChild instanceof Element && newChild instanceof Element) {
        for(const attr of [...oldChild.attributes]){
          if(attr.name==='open' && oldChild instanceof HTMLDetailsElement)continue;
          if(!newChild.hasAttribute(attr.name))oldChild.removeAttribute(attr.name);
        }
        for(const attr of newChild.attributes){
          if(oldChild.getAttribute(attr.name)!==attr.value)oldChild.setAttribute(attr.name,attr.value);
        }
        if(oldChild instanceof HTMLInputElement && newChild instanceof HTMLInputElement && oldChild.value!==newChild.value)oldChild.value=newChild.value;
        updateChildren(oldChild,newChild);
      } else oldChild.nodeValue=newChild.nodeValue;
    }
    oldChild=following;
  }
  while(oldChild){const following=oldChild.nextSibling;current.removeChild(oldChild);oldChild=following}
}
