/* ═══════════════════════════════════════════════════════════════════
   ACTION INSTALL TRACKER — time clock (clock.js)
   Shared by the Time Clock page, the dashboard, the Weekly Turn-In,
   Payroll and the Manager Portal, so hours and clock pay are worked
   out ONE way everywhere.

   Where it lives in Firebase:
     timeClock/<YYYY-MM-DD>/<punchId> = {
        personId, name,
        in:  clock-in time  (milliseconds),
        out: clock-out time (missing while still on the clock),
        rate: the person's hourly rate when they clocked in,
        manual: true  if the entry was typed in instead of punched,
        edited: true  if a time was changed afterwards (editedBy = who),
        approved / approvedBy / approvedAt  — set by a manager; locks it
     }
   The day a punch belongs to is the day of the clock-in.

   Settings (Manager Portal → Time Clock):
     installSettings/clock = { enabled, pay, otAfter, otMult }
       enabled  is the Time Clock switched on for this state
       pay      true  = clock hours are paid at the hourly rate
                false = hours are tracked only, no clock pay
       otAfter  hours in a Mon–Sun week before overtime starts (40)
       otMult   overtime multiplier (1.5)
   ═══════════════════════════════════════════════════════════════════ */
window.AIT_CLOCK=(function(){
    var DEF={pay:true,otAfter:40,otMult:1.5};
    var STALE_MS=16*3600*1000;   // an open punch older than this is treated as a forgotten clock-out
    var pad=function(n){return String(n).padStart(2,'0');};
    // enabled = is the Time Clock switched on for this state (off = the app behaves as if it isn't there)
    function settings(v){
        v=v||{};
        var a=parseFloat(v.otAfter),m=parseFloat(v.otMult);
        var def=(typeof AIT_LOC!=='undefined')?AIT_LOC.clockDefault:true;
        var en=v.enabled==null?def:!!v.enabled,payOpt=v.payOpt!=null?!!v.payOpt:(v.pay==null?DEF.pay:!!v.pay);
        return {enabled:en,payOpt:payOpt,pay:en&&payOpt,otAfter:(isNaN(a)||a<=0)?DEF.otAfter:a,otMult:(isNaN(m)||m<1)?DEF.otMult:m};
    }
    function dk(d){d=new Date(d);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
    function dateOf(key){return new Date(key+'T12:00:00');}
    function mondayKey(key){var d=dateOf(key),w=d.getDay();d.setDate(d.getDate()-w+(w===0?-6:1));return dk(d);}
    function weekKeys(date){var mon=dateOf(mondayKey(dk(date||new Date())));return Array.from({length:7},function(_,i){var d=new Date(mon);d.setDate(mon.getDate()+i);return dk(d);});}
    function addDays(key,n){var d=dateOf(key);d.setDate(d.getDate()+n);return dk(d);}
    // minutes on one punch. An open punch counts up to "now"; a forgotten one (open > 16 h) counts 0 until it is fixed.
    function mins(p,now){
        now=now||Date.now();
        var a=parseFloat(p&&p.in)||0,b=parseFloat(p&&p.out)||0;
        if(!a)return {min:0,live:false,stale:false};
        if(b)return {min:Math.max(0,Math.round((b-a)/60000)),live:false,stale:false};
        if(now-a>STALE_MS)return {min:0,live:false,stale:true};
        return {min:Math.max(0,Math.round((now-a)/60000)),live:true,stale:false};
    }
    var hrs=function(min){return Math.round((min||0)/60*100)/100;};                       // 7.5
    var fmtH=function(min){return hrs(min).toFixed(2);};                                  // "7.50"
    var fmtHM=function(min){min=Math.max(0,Math.round(min||0));return Math.floor(min/60)+'h '+pad(min%60)+'m';};
    var money=function(n){return '$'+(parseFloat(n)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});};
    function t12(ms){if(!ms)return '—';return new Date(ms).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});}
    function toInput(ms){if(!ms)return '';var d=new Date(ms);return pad(d.getHours())+':'+pad(d.getMinutes());}
    // "07:30" on a given day -> milliseconds (local time)
    function fromInput(key,hhmm){
        if(!key||!/^\d{1,2}:\d{2}/.test(hhmm||''))return null;
        var p=hhmm.split(':'),d=new Date(key+'T00:00:00');d.setHours(parseInt(p[0],10),parseInt(p[1],10),0,0);return d.getTime();
    }
    // a clock-out typed as an earlier time of day than the clock-in means the shift ran past midnight
    function outFromInput(key,hhmm,inMs){var o=fromInput(key,hhmm);if(o==null)return null;if(inMs&&o<=inMs)o+=24*3600*1000;return o;}

    /* Work out every person's days from the raw timeClock data.
       byDate  = { 'YYYY-MM-DD': { punchId: punch } }
       rateOf  = function(personId) -> hourly rate, used only for punches that have no rate saved on them
       returns { personId: { 'YYYY-MM-DD': day } }
       day = { key, min, regMin, otMin, pay, apprPay, pendPay, open, stale, edited, punches:[...] }
       Overtime: hours past otAfter in a Monday–Sunday week, in the order they were worked. */
    function calcAll(byDate,set,now,rateOf){
        set=settings(set);now=now||Date.now();
        var per={};
        Object.keys(byDate||{}).forEach(function(key){
            var day=byDate[key]||{};
            Object.keys(day).forEach(function(id){
                var p=day[id];if(!p||!p.personId||!p.in)return;
                (per[p.personId]=per[p.personId]||[]).push({key:key,id:id,p:p});
            });
        });
        var out={};
        Object.keys(per).forEach(function(pid){
            var list=per[pid].sort(function(a,b){return (a.p.in||0)-(b.p.in||0);});
            var days={},wk=null,used=0,cap=set.otAfter*60;
            list.forEach(function(x){
                var w=mondayKey(x.key);if(w!==wk){wk=w;used=0;}
                var m=mins(x.p,now),reg=Math.max(0,Math.min(m.min,cap-used)),ot=m.min-reg;used+=m.min;
                var rate=(x.p.rate!=null&&x.p.rate!=='')?(parseFloat(x.p.rate)||0):(rateOf?(parseFloat(rateOf(pid))||0):0);
                var pay=set.pay?Math.round((reg/60*rate+ot/60*rate*set.otMult)*100)/100:0;
                var d=days[x.key]||(days[x.key]={key:x.key,min:0,regMin:0,otMin:0,pay:0,apprPay:0,pendPay:0,open:false,stale:false,edited:false,approved:true,punches:[]});
                d.min+=m.min;d.regMin+=reg;d.otMin+=ot;d.pay+=pay;
                if(x.p.approved)d.apprPay+=pay;else{d.pendPay+=pay;d.approved=false;}
                if(m.live)d.open=true;if(m.stale)d.stale=true;if(x.p.edited||x.p.manual)d.edited=true;
                d.punches.push({id:x.id,key:x.key,p:x.p,min:m.min,regMin:reg,otMin:ot,live:m.live,stale:m.stale,rate:rate,pay:pay});
            });
            out[pid]=days;
        });
        return out;
    }
    // add up a person's days between two date keys (inclusive)
    function sum(days,fromKey,toKey){
        var T={min:0,regMin:0,otMin:0,pay:0,apprPay:0,pendPay:0,n:0,nDays:0,nOpen:0,nStale:0,nPending:0};
        Object.keys(days||{}).forEach(function(k){
            if((fromKey&&k<fromKey)||(toKey&&k>toKey))return;
            var d=days[k];T.min+=d.min;T.regMin+=d.regMin;T.otMin+=d.otMin;T.pay+=d.pay;T.apprPay+=d.apprPay;T.pendPay+=d.pendPay;
            T.n+=d.punches.length;if(d.min)T.nDays++;
            d.punches.forEach(function(x){if(x.live)T.nOpen++;if(x.stale)T.nStale++;if(!x.p.approved)T.nPending++;});
        });
        ['pay','apprPay','pendPay'].forEach(function(k){T[k]=Math.round(T[k]*100)/100;});
        return T;
    }
    // the punch a person is still clocked in on (newest), or null. stale = forgotten clock-out.
    function openPunch(byDate,pid,now){
        now=now||Date.now();var best=null;
        Object.keys(byDate||{}).forEach(function(key){var day=byDate[key]||{};Object.keys(day).forEach(function(id){
            var p=day[id];if(!p||p.personId!==pid||!p.in||p.out)return;
            if(!best||p.in>best.p.in)best={key:key,id:id,p:p,stale:(now-p.in)>STALE_MS};
        });});
        return best;
    }
    // every open punch for a person (so forgotten clock-outs can all be shown)
    function openPunches(byDate,pid,now){
        now=now||Date.now();var out=[];
        Object.keys(byDate||{}).forEach(function(key){var day=byDate[key]||{};Object.keys(day).forEach(function(id){
            var p=day[id];if(!p||(pid&&p.personId!==pid)||!p.in||p.out)return;
            out.push({key:key,id:id,p:p,stale:(now-p.in)>STALE_MS});
        });});
        return out.sort(function(a,b){return a.p.in-b.p.in;});
    }
    // does [a,b] overlap another punch of this person? (open punches run to "now")
    function overlaps(byDate,pid,a,b,exceptId,now){
        now=now||Date.now();var hit=false;b=b||now;
        Object.keys(byDate||{}).forEach(function(key){var day=byDate[key]||{};Object.keys(day).forEach(function(id){
            var p=day[id];if(hit||id===exceptId||!p||p.personId!==pid||!p.in)return;
            var pa=p.in,pb=p.out||((now-p.in)>STALE_MS?p.in+60000:now);
            if(a<pb&&pa<b)hit=true;
        });});
        return hit;
    }
    // a person's hourly rate: the rate a manager set on the roster, else their tier's rate
    function rateFor(person,tierRates){
        person=person||{};
        if(person.hourlyRate!=null&&person.hourlyRate!=='')return parseFloat(person.hourlyRate)||0;
        var tier=person.tier||'lead1',v=(tierRates&&tierRates[tier]!=null&&tierRates[tier]!=='')?tierRates[tier]:((typeof HOURLY_TIERS!=='undefined')?HOURLY_TIERS[tier]:0);
        return parseFloat(v)||0;
    }
    // CLOCK IN: starts a punch on today's date with the person's rate stamped on it
    function clockIn(db,me,rate,byDate){
        var now=Date.now(),o=openPunch(byDate,me.id,now);
        if(o&&!o.stale)return Promise.reject(new Error('open'));
        return Promise.resolve(db.ref('timeClock/'+dk(now)).push({personId:me.id,name:me.name||'',in:now,rate:parseFloat(rate)||0,ts:now}));
    }
    // CLOCK OUT: closes the punch they are on
    function clockOut(db,open){
        if(!open)return Promise.reject(new Error('none'));
        return Promise.resolve(db.ref('timeClock/'+open.key+'/'+open.id+'/out').set(Date.now()));
    }
    return {rateFor:rateFor,clockIn:clockIn,clockOut:clockOut,DEF:DEF,STALE_MS:STALE_MS,settings:settings,dk:dk,dateOf:dateOf,mondayKey:mondayKey,weekKeys:weekKeys,addDays:addDays,
        mins:mins,hrs:hrs,fmtH:fmtH,fmtHM:fmtHM,money:money,t12:t12,toInput:toInput,fromInput:fromInput,outFromInput:outFromInput,
        calcAll:calcAll,sum:sum,openPunch:openPunch,openPunches:openPunches,overlaps:overlaps};
})();
