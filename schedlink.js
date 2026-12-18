/* ═══════════════════════════════════════════════════════════════════
   ACTION INSTALL TRACKER — schedule link (schedlink.js)

   On Log Installs: tap or start typing in the Customer box and the jobs
   booked on the Install Scheduler for this state drop down. Pick one and
   the customer name, job number, sold-by and what's being installed fill
   in on their own. Sold jobs from the sales tracker (this state's reps,
   last 30 days) come up too once you start typing, so a job that was
   never booked on the scheduler still fills in. Typing a name that is on
   neither still works exactly as before.

   Reads the scheduler's jobs (installSchedule/<state>/jobs) and the sales
   tracker's sold calls — never changes either. The sales tracker is only
   looked up when someone taps a Customer box, once, then remembered for
   10 minutes, so it adds almost nothing to database usage. To switch it OFF: delete the schedlink.js <script> line
   from install_log.html.
   ═══════════════════════════════════════════════════════════════════ */
(function(){
    if (typeof firebase === 'undefined' || typeof AIT_LOC === 'undefined') return;
    var es = (localStorage.getItem('aitLang') || 'en') === 'es';
    var jobs = {}, box = null, cur = null, hideT = null;
    var RANGE_DAYS = 14;   // how far either side of the day being logged to look when searching by name
    var SALES_DAYS = 30;   // how far back to look for sold jobs on the sales tracker
    var SALES_CACHE_MIN = 10;
    var SALES_FIREBASE = { apiKey:"AIzaSyDUMvkRqpHsXoxb67ckSUGABLeE2Vlaj4I", authDomain:"action-repo.firebaseapp.com", databaseURL:"https://action-repo-default-rtdb.firebaseio.com", projectId:"action-repo", storageBucket:"action-repo.firebasestorage.app", messagingSenderId:"156300739332", appId:"1:156300739332:web:cc92a074e3eeb504cb4651" };
    var SALES_LOCATION = { utah:'utah', arizona:'arizona' }[AIT_LOC.key];   // this state's name on the sales tracker
    var sales = [], salesState = 0;   // 0 = not asked yet, 1 = loading, 2 = ready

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

    // sold jobs from the sales tracker — read once, the first time a Customer box is tapped
    function loadSales(){
        if (salesState || !SALES_LOCATION) return; salesState = 1;
        var ck = 'aitSalesJobs_' + AIT_LOC.key;
        try { var c = JSON.parse(sessionStorage.getItem(ck)); if (c && Date.now() - c.t < SALES_CACHE_MIN * 60000){ sales = c.list; salesState = 2; return; } } catch(e){}
        var sdb;
        try { var app; try { app = firebase.app('sales'); } catch(e){ app = firebase.initializeApp(SALES_FIREBASE, 'sales'); } sdb = app.database(); } catch(e){ return; }
        var from = addDays(ymd(new Date()), -SALES_DAYS);
        sdb.ref('salespeople').once('value').then(function(s){
            var all = s.val() || {}, ids = Object.keys(all).filter(function(id){ return all[id] && all[id].locationId === SALES_LOCATION; });
            return Promise.all(ids.map(function(pid){
                return sdb.ref('callLogs').orderByKey().startAt(pid + '_' + from).endAt(pid + '_9999-12-31').once('value').then(function(snap){
                    var days = snap.val() || {}, out = [];
                    Object.keys(days).forEach(function(dayKey){
                        if (dayKey.indexOf(pid + '_') !== 0) return;
                        var date = dayKey.slice(pid.length + 1), calls = days[dayKey];
                        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !calls || typeof calls !== 'object') return;
                        Object.keys(calls).forEach(function(cid){
                            var c = calls[cid]; if (!c || typeof c !== 'object' || c.jobCancelled || !c.customerName || !(c.jobSold || c.sentToInstall)) return;
                            out.push({ key: dayKey + '__' + cid, customer: String(c.customerName), jobNumber: c.jobNumber ? String(c.jobNumber) : '', rep: all[pid].name || '', date: date, sent: !!c.sentToInstall });
                        });
                    });
                    return out;
                });
            }));
        }).then(function(lists){
            sales = [].concat.apply([], lists).sort(function(a, b){ return b.date.localeCompare(a.date); });
            salesState = 2;
            try { sessionStorage.setItem(ck, JSON.stringify({ t: Date.now(), list: sales })); } catch(e){}
            if (cur) show(cur);
        }).catch(function(){ salesState = 0; });
    }
    // sold jobs to offer: with nothing typed, only the ones marked "Sent to Install Team"; typing searches every sold job
    function salesMatches(text, skip){
        var q = String(text || '').trim().toLowerCase(), out = [];
        for (var i = 0; i < sales.length && out.length < 8; i++){
            var c = sales[i];
            if (skip.keys[c.key] || (c.jobNumber && skip.nums[c.jobNumber])) continue;
            if (q ? (c.customer + ' ' + c.jobNumber).toLowerCase().indexOf(q) < 0 : !c.sent) continue;
            out.push({ sale: c, i: i });
        }
        return out;
    }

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
        out = out.slice(0, 8);
        // then sold jobs from the sales tracker that are not already on the schedule
        var skip = { keys:{}, nums:{} };
        Object.keys(jobs).forEach(function(id){ var j = jobs[id]; if (!j) return; if (j.source && j.source.key) skip.keys[j.source.key] = 1; if (j.jobNumber && j.status !== 'cancelled') skip.nums[String(j.jobNumber)] = 1; });
        return out.concat(salesMatches(text, skip)).slice(0, 8);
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
        var html = '<div style="font-family:\'Oswald\',sans-serif;font-size:10px;font-weight:600;letter-spacing:.2em;text-transform:uppercase;color:var(--red,#dc2626);padding:9px 12px 6px">' + (es ? 'Trabajos agendados y vendidos' : 'Booked & sold jobs') + '</div>';
        list.forEach(function(m){
            if (m.sale){
                var c = m.sale, sb = [(es ? 'Vendido por ' : 'Sold by ') + h(c.rep || '—')];
                if (c.jobNumber) sb.push((es ? 'Trabajo #' : 'Job #') + h(c.jobNumber));
                sb.push(niceDate(c.date)); sb.push(es ? 'Ventas' : 'Sales tracker');
                html += '<div data-sl="s:' + m.i + '" style="padding:11px 12px;border-top:1px solid var(--wire,rgba(255,255,255,.06));cursor:pointer">' +
                    '<div style="font-family:\'Oswald\',sans-serif;font-size:15px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--text,#efefef)">' + h(c.customer) + '</div>' +
                    '<div style="font-size:12px;color:var(--muted,#888);margin-top:2px">' + sb.join(' · ') + '</div></div>';
                return;
            }
            var j = m.j, bits = [];
            if (j.jobType) bits.push(h(j.jobType));
            if (j.jobNumber) bits.push((es ? 'Trabajo #' : 'Job #') + h(j.jobNumber));
            bits.push(m.onDay ? (es ? 'Este día' : 'This day') : niceDate(j.date));
            if (m.mine) bits.push(es ? 'Tu cuadrilla' : 'Your crew');
            bits.push(es ? 'Agenda' : 'Schedule');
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
        var input = cur; if (!input) return;
        var id = cardId(input); if (!id) return;
        var rec = {}; try { rec = (entryCache() || {})[id] || {}; } catch(e){}
        var up, from;
        if (jobId.indexOf('s:') === 0){
            var c = sales[+jobId.slice(2)]; if (!c) return;
            up = { customerName: c.customer, salesCallKey: c.key }; from = 'sales tracker';
            if (c.jobNumber) up.jobNumber = c.jobNumber;
            if (c.rep) up.soldBy = c.rep;
        } else {
            var j = jobs[jobId]; if (!j) return;
            up = { customerName: j.customer || '', scheduleJobId: jobId }; from = 'install schedule';
            if (j.jobNumber) up.jobNumber = String(j.jobNumber);
            if (j.soldBy) up.soldBy = j.soldBy;
            if (j.jobType && !String(rec.whatInstalled || '').trim()) up.whatInstalled = j.jobType;   // never overwrite what the installer already wrote
        }
        input.value = up.customerName;   // so the box's own save (on blur) writes the same name, not the half-typed one
        clearTimeout(hideT); hide();
        try { db.ref(curPath() + '/' + id).update(up); } catch(e){ return; }
        try { if (typeof aud === 'function') aud(id, 'edit', 'Filled in from the ' + from + ' — ' + up.customerName + (up.jobNumber ? ', job #' + up.jobNumber : '')); } catch(e){}
        try { input.blur(); } catch(e){}
    }

    document.addEventListener('focusin', function(e){ if (isCustomer(e.target)){ clearTimeout(hideT); loadSales(); show(e.target); } });
    document.addEventListener('input', function(e){ if (isCustomer(e.target)) show(e.target); });
    document.addEventListener('focusout', function(e){ if (isCustomer(e.target)){ clearTimeout(hideT); hideT = setTimeout(hide, 180); } });
    window.addEventListener('resize', hide);
})();
