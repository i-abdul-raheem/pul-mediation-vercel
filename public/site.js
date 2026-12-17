'use strict';
for (const form of document.querySelectorAll('[data-intake]')) {
  const button = form.querySelector('button[type="submit"]');
  const availability = form.querySelector('[data-availability]');
  const status = form.querySelector('.form-status');
  const [success, failure, disabled, invalid, sending] = JSON.parse(form.dataset.messages);
  const show = message => { status.textContent = message; status.focus(); };
  fetch('/api/status', {cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
    if(data?.intakeEnabled){availability.hidden=true;button.disabled=false;}
  }).catch(()=>{});
  form.addEventListener('submit',async event=>{
    event.preventDefault(); if(button.disabled||!form.reportValidity()) return;
    for(const input of form.elements) input.removeAttribute('aria-invalid');
    const original=button.textContent; button.disabled=true;button.textContent=sending;
    try{
      const response=await fetch('/api/requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form))),cache:'no-store'});
      if(response.status===201){const data=await response.json();if(typeof data.requestId!=='string'||!data.requestId)throw new Error('Missing receipt');form.reset();show(success);}
      else if(response.status===400){const data=await response.json();for(const key of data.fields??[]){form.elements.namedItem(key)?.setAttribute('aria-invalid','true');}show(invalid);}
      else if(response.status===503){availability.hidden=false;show(disabled);return;}
      else show(failure);
    }catch{show(failure);}finally{button.textContent=original;button.disabled=!availability.hidden;}
  });
}
