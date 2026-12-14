/* ═══════════════════════════════════════════════════════════════════
   ACTION INSTALL TRACKER — database + locations (config.js)

   Every page loads this file. It connects to Firebase ONCE and points
   the page at the right state's data:

     Utah / All Pro → the original data, exactly where it has always been
     Arizona        → its own separate area ("arizona/…"), same project

   Each state has its own roster, logins, rates, jobs, recalls, time
   clock, PINs and history. Nothing is shared between them.

   The app ALWAYS opens on the location picker (index.html), the same
   as the sales tracker: the choice is kept only until the app/tab is
   closed. Picking a different state signs the last person out, because
   logins belong to one state.

   To add a state: add a line to AIT_LOCS and a tile in index.html.
   ═══════════════════════════════════════════════════════════════════ */
firebase.initializeApp({
    apiKey: "AIzaSyBdTIdrCajlNM4_BYgJxZwFe0KXKgKw7yM",
    authDomain: "install-tracker-30b1b.firebaseapp.com",
    databaseURL: "https://install-tracker-30b1b-default-rtdb.firebaseio.com",
    projectId: "install-tracker-30b1b",
    storageBucket: "install-tracker-30b1b.firebasestorage.app",
    messagingSenderId: "160965691779",
    appId: "1:160965691779:web:c42baf2dd271a275994eb6"
});

// root  = where that state's data lives ('' = top of the database)
// clock = whether the Time Clock starts switched on there (a manager can change it in Manager → Time Clock)
const AIT_LOCS = {
    utah:    { name: 'Utah',    root: '',        clock: false },   // Action Utah + All Pro (one crew)
    arizona: { name: 'Arizona', root: 'arizona', clock: true  }
};
const AIT_HUB = 'index.html';

const AIT_LOC = (function(){
    var page = location.pathname.split('/').pop() || AIT_HUB;
    var onHub = page === AIT_HUB, onPayroll = page === 'install_payroll.html';
    var key = sessionStorage.getItem('aitLoc');
    // no state picked yet → back to the picker. (Payroll is opened straight from the picker and has its own Utah / Arizona switch.)
    if (!AIT_LOCS[key]) {
        if (!onHub && !onPayroll) { location.replace(AIT_HUB); }
        key = 'utah';
    }
    var L = AIT_LOCS[key];
    var list = Object.keys(AIT_LOCS).map(function(k){ return { key: k, name: AIT_LOCS[k].name }; });
    // logins belong to one state: choosing a different one signs the current person out (sign-ins from before Arizona existed are Utah)
    function dropOtherSession(k){
        try { var s = JSON.parse(localStorage.getItem('ait_session')); if (s && (s.loc || 'utah') !== k) { localStorage.removeItem('ait_session'); localStorage.removeItem('installSelectedPerson'); } } catch(e) {}
    }
    function set(k){ if (!AIT_LOCS[k]) return; dropOtherSession(k); sessionStorage.setItem('aitLoc', k); }
    // the Utah / Arizona switch on the Manager and Payroll screens
    function switchTo(k){
        if (!AIT_LOCS[k] || k === key) return;
        set(k);
        sessionStorage.setItem('aitLocSwitch', '1');   // lets the Manager portal skip re-asking for the PIN right after a switch
        location.reload();
    }
    function switcherHTML(){
        return '<div class="ait-loc-switch no-print" style="display:inline-flex;gap:4px;padding:4px;border:1px solid var(--wire2);border-radius:999px;background:var(--s2)">' +
            list.map(function(l){
                var on = l.key === key;
                return '<button type="button" onclick="AIT_LOC.switchTo(\'' + l.key + '\')" style="font-family:\'Oswald\',sans-serif;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;padding:8px 16px;border:none;border-radius:999px;cursor:pointer;min-height:0;' +
                    (on ? 'background:var(--red);color:#fff' : 'background:transparent;color:var(--muted)') + '">' + l.name + '</button>';
            }).join('') + '</div>';
    }
    // true when the Time Clock is on AND paying hourly here — then jobs no longer ask for hours (that would pay the same hours twice)
    function clockPays(){ var v = (typeof AIT_CLOCKSET !== 'undefined' && AIT_CLOCKSET) || null; if (!v) return clockOn(); var en = v.enabled == null ? !!L.clock : !!v.enabled; return en && (v.pay == null ? true : !!v.pay); }
    function clockOn(){ var v = localStorage.getItem('aitClockOn_' + key); return v == null ? !!L.clock : v === '1'; }
    return { key: key, name: L.name, root: L.root, list: list, hub: AIT_HUB, set: set, switchTo: switchTo, switcherHTML: switcherHTML, clockOn: clockOn, clockPays: clockPays, clockDefault: !!L.clock };
})();

// a database handle for one state:  dbFor('arizona').ref('installLogs')  →  arizona/installLogs
function dbFor(locKey){
    var root = (AIT_LOCS[locKey] || AIT_LOCS.utah).root, real = firebase.database();
    return { ref: function(path){ return root ? real.ref(path ? root + '/' + path : root) : (path ? real.ref(path) : real.ref()); } };
}
// every page uses this one — it is already pointed at the current state
const db = dbFor(AIT_LOC.key);

// Time Clock on/off for this state. Remembered on the device so the tab bar can be drawn instantly;
// if a manager flips it, the page reloads once to pick up the change.
let AIT_CLOCKSET = null;
db.ref('installSettings/clock').on('value', function(s){
    AIT_CLOCKSET = s.val() || {};
    var on = AIT_CLOCKSET.enabled == null ? AIT_LOC.clockDefault : !!AIT_CLOCKSET.enabled;
    var was = AIT_LOC.clockOn();
    localStorage.setItem('aitClockOn_' + AIT_LOC.key, on ? '1' : '0');
    document.dispatchEvent(new CustomEvent('ait-clockset'));
    if (on !== was && !/install_manager\.html|index\.html$|\/$/.test(location.pathname)) location.reload();
});
