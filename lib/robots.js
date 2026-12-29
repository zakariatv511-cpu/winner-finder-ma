// Small robots.txt reader: longest matching rule wins, Allow wins ties (RFC 9309).
function applicable(txt, agent) {
  const groups = [];
  let cur = null, lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const i = line.indexOf(':');
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase(), val = line.slice(i + 1).trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) groups.push((cur = { agents: [], rules: [], delay:0 }));
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if(cur && key==='crawl-delay' && /^\d+(\.\d+)?$/.test(val))cur.delay=Math.max(cur.delay,Number(val)*1000);
      if (cur && (key === 'allow' || key === 'disallow') && val) cur.rules.push({ allow: key === 'allow', val });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.includes(a)));
  return mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
}

export function crawlDelay(txt,agent='winningproductfinder'){
  return Math.max(1200,...applicable(txt,agent).map(g=>g.delay));
}

export function robotsAllows(txt, path, agent = 'productresearchbot') {
  const rules = applicable(txt,agent).flatMap(g=>g.rules);
  let best = null;
  for (const r of rules) {
    const end = r.val.endsWith('$');
    const re = new RegExp('^' + (end ? r.val.slice(0, -1) : r.val).split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (end ? '$' : ''));
    if (re.test(path) && (!best || r.val.length > best.val.length || (r.val.length === best.val.length && r.allow))) best = r;
  }
  return best ? best.allow : true;
}
