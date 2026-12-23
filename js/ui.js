// ==================== TOAST ====================
function toast(msg) {
    const c=document.getElementById('toastContainer');
    const t=document.createElement('div'); t.className='toast'; t.textContent=msg; c.appendChild(t);
    setTimeout(()=>{t.classList.add('out');setTimeout(()=>t.remove(),200);},2500);
}

// Message avec un bouton (ex. « Annuler ») qui reste quelques secondes
function toastAction(msg, label, fn, ms = 8000) {
    const c = document.getElementById('toastContainer'); if (!c) return;
    const t = document.createElement('div'); t.className = 'toast toast-action';
    const span = document.createElement('span'); span.textContent = msg; t.appendChild(span);
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    let done = false;
    const close = () => { t.classList.add('out'); setTimeout(() => t.remove(), 200); };
    b.onclick = () => { if (done) return; done = true; close(); fn(); };
    t.appendChild(b); c.appendChild(t);
    setTimeout(() => { if (!done) close(); }, ms);
}

// ==================== LISTENERS ====================
function setupListeners() {
    document.addEventListener('click',e=>{
        if(!e.target.closest('.context-menu')) hideCtx();
        if(window.innerWidth <= 768 && !e.target.closest('#mainLogo') && !e.target.closest('#mainTabs')) {
            document.getElementById('mainTabs').classList.remove('show');
            const logo = document.getElementById('mainLogo');
            if(logo) logo.classList.remove('menu-open');
        }
    });
    document.getElementById('modalInput').addEventListener('keydown',e=>{if(e.key==='Enter')confirmModal();if(e.key==='Escape')closeModal();});
    document.addEventListener('keydown',e=>{
        if(e.key==='Escape'){closeModal();hideCtx();}
        if(S.currentView==='maquettes'||S.currentView==='hub')return;   // ces onglets ont leur propre « Annuler »
        if((e.ctrlKey||e.metaKey)&&e.key==='z'&&!e.shiftKey){e.preventDefault();if(undoStack.length){redoStack.push(JSON.stringify({habits:S.habits,data:S.data,moods:S.moods,transactions:S.transactions,finAccounts:S.finAccounts,blurAmounts:S.blurAmounts}));const p=JSON.parse(undoStack.pop());S.habits=p.habits;S.data=p.data;S.moods=p.moods;S.transactions=p.transactions||{};S.finAccounts=p.finAccounts||{cash:0,bank:0,mobile:0};S.blurAmounts=p.blurAmounts||false;save();updateBlurState();renderAll();toast('Annulé ↩');}}
        if((e.ctrlKey||e.metaKey)&&(e.key==='y'||(e.key==='z'&&e.shiftKey))){e.preventDefault();if(redoStack.length){undoStack.push(JSON.stringify({habits:S.habits,data:S.data,moods:S.moods,transactions:S.transactions,finAccounts:S.finAccounts,blurAmounts:S.blurAmounts}));const n=JSON.parse(redoStack.pop());S.habits=n.habits;S.data=n.data;S.moods=n.moods;S.transactions=n.transactions||{};S.finAccounts=n.finAccounts||{cash:0,bank:0,mobile:0};S.blurAmounts=n.blurAmounts||false;save();updateBlurState();renderAll();toast('Rétabli ↪');}}
    });
    document.getElementById('modalOverlay').addEventListener('click',e=>{if(e.target===document.getElementById('modalOverlay'))closeModal();});
}

// Toucher le titre d'un champ (« Nom du client »…) met le curseur dans le champ, partout dans l'app.
// Beaucoup de titres n'étaient pas reliés à leur champ : toucher le titre ne faisait rien.
document.addEventListener('click', e => {
    const lab = e.target.closest && e.target.closest('label');
    if (!lab || lab.control || e.target.closest('input, textarea, select, button, a, [contenteditable]')) return;
    let f = lab.nextElementSibling;
    while (f && !f.matches('input, textarea, select') && !f.querySelector('input:not([type=hidden]), textarea, select')) f = f.nextElementSibling;
    if (!f) f = lab.parentElement && lab.parentElement.querySelector('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select');
    if (f && !f.matches('input, textarea, select')) f = f.querySelector('input:not([type=hidden]), textarea, select');
    if (f && !f.disabled && f.type !== 'checkbox' && f.type !== 'radio') f.focus();
});
