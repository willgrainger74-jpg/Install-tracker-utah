/* ═══════════════════════════════════════════════════════════════════
   ACTION INSTALL TRACKER — schedule link (schedlink.js)

   On Log Installs: tap or start typing in the Customer box and the jobs
   booked on the Install Scheduler for this state drop down. Pick one and
   the customer name, job number, sold-by and what's being installed fill
   in on their own. Typing a name that isn't on the schedule still works
   exactly as before.

   Reads the scheduler's jobs (installSchedule/<state>/jobs) — never
   changes them. To switch it OFF: delete the schedlink.js <script> line
   from install_log.html.
   ═══════════════════════════════════════════════════════════════════ */
(function(){
    if (typeof firebase === 'undefined' || typeof AIT_LOC === 'undefined') return;
    var es = (localStorage.getItem('aitLang') || 'en') === 'es';
    var jobs = {}, box = null, cur = null, hideT = null;
    var RANGE_DAYS = 14;   // how far either side of the day being logged to look when searching by name

    firebase.database().ref('installSchedule/' + AIT_LOC.key + '/jobs').on('value', function(s){ jobs = s.val() || {}; if (cur) show(cur); }, function(){});

    function h(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
    function ymd(d){ return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    function toDate(s){ var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
    function addDays(s, n){ var d = toDate(s); d.setDate(d.getDate() + n); return ymd(d); }
    function lastDay(j){ return addDays(j.date, Math.max(1, parseInt(j.days, 10) || 1) - 1); }
    function niceDate(s){ return toDate(s).toLocaleDateString(es ? 'es-ES' : 'en-US', { weekday:'short', month:'short', day:'numeric' }); }
    function logDay(){ try { if (typeof selectedDate === 'string' && selectedDate) return selectedDate; } catch(e){} return ymd(new Date()); }
    function myId(){ try { return selected; } catch(e){ return localStorage.getItem('installSelectedPerson'); } }
    function cardId(input){ var m = /updateInstall\('([^']+)','customerName'/.exec(input.getAttribute('onchange') || ''); return m ? m[1] : null; }
    function isCustomer(el){ return el && el.tagName === 'INPUT' && !el.disabled && /'customerName'/.test(el.getAttribute('onchange') || ''); }

    // jobs on the day being logged come first (mine before the rest); typing also searches a couple of weeks either side
    function matches(text){
        var day = logDay(), q = String(text || '').trim().toLowerCase(), me = myId(), out = [];
        Object.keys(jobs).forEach(function(id){
            var j = jobs[id]; if (!j || !j.date || j.status === 'cancelled' || !j.customer) return;
            var onDay = day >= j.date && day <= lastDay(j);
            if (!q && !onDay) return;
            if (q){
                if (j.date > addDays(day, RANGE_DAYS) || lastDay(j) < addDays(day, -RANGE_DAYS)) return;
                if ([j.customer, j.jobNumber, j.address, j.city].join(' ').toLowerCase().indexOf(q) < 0) return;
            }
            var mine = !!(j.crew && me && j.crew[me]);
            out.push({ id:id, j:j, rank:(onDay ? 0 : 2) + (mine ? 0 : 1), mine:mine, onDay:onDay });
        });
        out.sort(function(a, b){ return a.rank - b.rank || String(a.j.time || '99').localeCompare(String(b.j.time || '99')) || String(a.j.customer).localeCompare(String(b.j.customer)); });
        return out.slice(0, 8);
    }

    function ensureBox(){
        if (box) return box;
        box = document.createElement('div'); box.id = 'schedlink'; box.className = 'no-print';
        box.style.cssText = 'position:absolute;z-index:99980;display:none;background:var(--s1,#111);border:1px solid var(--red,#dc2626);border-radius:12px;box-shadow:0 22px 44px -18px rgba(0,0,0,.9);overflow:hidden;max-height:320px;overflow-y:auto;-webkit-overflow-scrolling:touch';
        document.body.appendChild(box);
        // pointerdown, not click: the pick has to land before the box loses focus and saves the half-typed name
        box.addEventListener('pointerdown', function(e){
            var row = e.target.closest ? e.target.closest('[data-sl]') : null; if (!row) return;
            e.preventDefault(); pick(row.getAttribute('data-sl'));
        });
        return box;
    }
    function hide(){ if (box) box.style.display = 'none'; cur = null; }
    function show(input){
        if (!document.body.contains(input)){ hide(); return; }
        var list = matches(input.value); if (!list.length){ if (box) box.style.display = 'none'; cur = input; return; }
        cur = input; ensureBox();
        var html = '<div style="font-family:\'Oswald\',sans-serif;font-size:10px;font-weight:600;letter-spacing:.2em;text-transform:uppercase;color:var(--red,#dc2626);padding:9px 12px 6px">' + (es ? 'De la agenda de instalaciones' : 'From the install schedule') + '</div>';
        list.forEach(function(m){
            var j = m.j, bits = [];
            if (j.jobType) bits.push(h(j.jobType));
            if (j.jobNumber) bits.push((es ? 'Trabajo #' : 'Job #') + h(j.jobNumber));
            bits.push(m.onDay ? (es ? 'Este día' : 'This day') : niceDate(j.date));
            if (m.mine) bits.push(es ? 'Tu cuadrilla' : 'Your crew');
            html += '<div data-sl="' + h(m.id) + '" style="padding:11px 12px;border-top:1px solid var(--wire,rgba(255,255,255,.06));cursor:pointer">' +
                '<div style="font-family:\'Oswald\',sans-serif;font-size:15px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--text,#efefef)">' + h(j.customer) + '</div>' +
                '<div style="font-size:12px;color:var(--muted,#888);margin-top:2px">' + bits.join(' · ') + '</div></div>';
        });
        box.innerHTML = html;
        var r = input.getBoundingClientRect();
        box.style.left = (r.left + window.pageXOffset) + 'px';
        box.style.top = (r.bottom + window.pageYOffset + 4) + 'px';
        box.style.width = Math.max(r.width, 240) + 'px';
        box.style.display = 'block';
    }
    function pick(jobId){
        var j = jobs[jobId], input = cur; if (!j || !input) return;
        var id = cardId(input); if (!id) return;
        var rec = {}; try { rec = (entryCache() || {})[id] || {}; } catch(e){}
        var up = { customerName: j.customer || '', scheduleJobId: jobId };
        if (j.jobNumber) up.jobNumber = String(j.jobNumber);
        if (j.soldBy) up.soldBy = j.soldBy;
        if (j.jobType && !String(rec.whatInstalled || '').trim()) up.whatInstalled = j.jobType;   // never overwrite what the installer already wrote
        input.value = up.customerName;   // so the box's own save (on blur) writes the same name, not the half-typed one
        clearTimeout(hideT); hide();
        try { db.ref(curPath() + '/' + id).update(up); } catch(e){ return; }
        try { if (typeof aud === 'function') aud(id, 'edit', 'Filled in from the install schedule — ' + up.customerName + (up.jobNumber ? ', job #' + up.jobNumber : '')); } catch(e){}
        try { input.blur(); } catch(e){}
    }

    document.addEventListener('focusin', function(e){ if (isCustomer(e.target)){ clearTimeout(hideT); show(e.target); } });
    document.addEventListener('input', function(e){ if (isCustomer(e.target)) show(e.target); });
    document.addEventListener('focusout', function(e){ if (isCustomer(e.target)){ clearTimeout(hideT); hideT = setTimeout(hide, 180); } });
    window.addEventListener('resize', hide);
})();
