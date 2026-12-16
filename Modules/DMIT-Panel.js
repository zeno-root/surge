// Local configuration only: [meter ID, HTTPS host without scheme, bearer token, quota in GB].
const nodes = [
  ["DMIT-US-3T","","",3300],
  ["DMIT-US-5T","","",5000],
  ["DMIT-US-7T","","",7000]
];
const pad = n => String(n).padStart(2,"0");
const tb = n => (n/1e12).toFixed(2);
const label = name => name.replace(/^DMIT-US-/, "🇺🇸 LAX-");
function row(node, data, now) {
  const {name, quota, used, time, start, reset, gap} = data;
  if (name !== node[0] || quota !== node[3]*1e9 || ![used,time,reset].every(Number.isSafeInteger)
      || used < 0 || reset <= time || Math.abs(time-now)>90) throw Error("invalid sample");
  const left = Math.max(0,quota-used);
  // Remaining capacity divided by projected demand at the cycle's average rate.
  const elapsed = time-start;
  const ready = Number.isSafeInteger(start) && elapsed>=300 &&
    reset-start>=28*86400 && reset-start<=31*86400;
  const coverage = !ready ? null : used===0 ? Infinity :
    (left/used)*(elapsed/(reset-time));
  const pct = (Math.round(used*10000/quota)/100).toFixed(2);
  const date = new Date(reset*1000);
  const month = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[date.getUTCMonth()];
  const days = Math.ceil((reset-time)/86400);
  return {time,coverage,gap,text:[
    label(name)+"  "+(gap ? "Data gap" : pct+"% used"),
    (gap ? "" : "⇅  "+tb(used)+" / "+tb(quota)+" TB  ·  ")+month+" "+pad(date.getUTCDate())+"  ·  "+days+"d"
  ].join("\n")};
}
function read(node) {
  return new Promise(resolve=>{
    const fail=()=>resolve({gap:true,text:label(node[0])+" · Refresh failed"});
    if (!node[1] || !node[2]) return resolve({gap:true,text:label(node[0])+" · Not configured"});
    const is3T=node[0]==="DMIT-US-3T";
    let expired=false;
    const timer=setTimeout(()=>{expired=true;fail();},is3T ? 10500 : 8500);
    function request(backup) {
      const route=is3T ? {policy:backup ? "🇺🇸DMIT-7T-VLESS" : "DIRECT",timeout:backup ? 5 : 4} : {};
      $httpClient.post({url:"https://"+node[1]+"/dmit-meter/v2",...route,
        headers:{Authorization:"Bearer "+node[2]},body:""}, (err,res,body)=>{
        if (expired) return;
        const status=Number(res?.status);
        if (is3T && !backup && (!status || status>=500 || status===408)) return request(true);
        clearTimeout(timer);
        if(err || status!==200) return fail();
        try {resolve(row(node,JSON.parse(body),Date.now()/1000));} catch (_) {fail();}
      });
    }
    request(false);
  });
}
function panel(rows) {
  const times=rows.filter(r=>r.time).map(r=>r.time);
  const at=new Date(Math.min(...times)*1000);
  const stamp=times.length ? pad(at.getHours())+":"+pad(at.getMinutes()) : "Offline";
  // Higher risk moves the needle clockwise. Use the least covered node.
  const min=rows.length && !rows.some(r=>r.gap || r.coverage==null)
    ? Math.min(...rows.map(r=>r.coverage)) : NaN;
  const [needle,color]=Number.isNaN(min) ? [50,"#A5ADBA"] :
    min>=1.2 ? [0,"#79CDB1"] : min>=1 ? [33,"#85AFE8"] :
    min>=0.8 ? [50,"#EDB477"] : min>=0.3 ? [67,"#EC929B"] : [100,"#E87983"];
  return {title:"DMIT Traffic  ·  "+stamp,content:rows.map(r=>r.text).join("\n\n"),
    icon:"gauge.with.dots.needle."+needle+"percent","icon-color":color};
}
if(typeof module!=="undefined") module.exports={row,panel,nodes};
if(typeof $done!=="undefined") {
  if(typeof $trigger!=="undefined" && ($trigger==="button" || $trigger==="auto-interval"))
    Promise.all(nodes.map(read)).then(rows=>$done(panel(rows))).catch(()=>$done(panel([{gap:true,text:"Refresh failed"}])));
  else $done({title:"DMIT Traffic",content:"Tap refresh to update",icon:"gauge.with.dots.needle.50percent","icon-color":"#A5ADBA"});
}
