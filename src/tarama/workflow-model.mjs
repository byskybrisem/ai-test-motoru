// Optional structural adapter for declarative state machines. The graph is a
// search heuristic only. Neither a source literal nor a guard proves intent.
import ts from "typescript";
import {readFileSync} from "node:fs";
import {join} from "node:path";

const word = x => typeof x==="string" && x.length>0 && x.length<=80;
const list = x => Array.isArray(x) ? x : [x];
const object = x => x && typeof x==="object" && !Array.isArray(x);
function literal(n,depth=0) {
  if (!n || depth>6) return;
  if (ts.isStringLiteralLike(n)) return n.text;
  if (ts.isNumericLiteral(n)) return Number(n.text);
  if (n.kind===ts.SyntaxKind.TrueKeyword) return true;
  if (n.kind===ts.SyntaxKind.FalseKeyword) return false;
  if (ts.isArrayLiteralExpression(n)) return n.elements.slice(0,64).map(e=>literal(e,depth+1));
  if (!ts.isObjectLiteralExpression(n)) return;
  return Object.fromEntries(n.properties.slice(0,128)
    .filter(p=>ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name)||ts.isStringLiteral(p.name)))
    .map(p=>[p.name.text,literal(p.initializer,depth+1)]));
}

export function machines(root,files) {
  const models=new Map(), conflicts=new Set();
  for (const file of files.slice(0,200)) {
    const text=readFileSync(join(root,file),"utf8");
    if (text.length>300000 || !text.includes("transitions")) continue;
    const sf=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
    if (sf.parseDiagnostics.length) continue;
    function walk(n) {
      if (models.size>=64) return;
      if (ts.isObjectLiteralExpression(n) && n.properties.some(p=>p.name?.text==="transitions")) {
        const m=literal(n);
        const kind=m.kind??m.type;
        if (word(kind)&&word(m.initial)&&object(m.transitions)) {
          const edges=[];
          for (const [action,e] of Object.entries(m.transitions)) {
            if (!word(action)||!object(e)||!word(e.to)||!list(e.from).every(word)) continue;
            edges.push({action,from:list(e.from),to:e.to,role:word(e.role)?e.role:null});
          }
          if (models.has(kind)) conflicts.add(kind);
          if (edges.length) models.set(kind,{kind,initial:m.initial,edges,owner:m.owner,
            fields:object(m.fields)?m.fields:{},site:{dosya:file,satir:sf.getLineAndCharacterOfPosition(n.getStart()).line+1}});
        }
      }
      ts.forEachChild(n,walk);
    }
    walk(sf);
  }
  for (const kind of conflicts) models.delete(kind);
  return models;
}

// Bind a vocabulary to a *pair* of observed operations on the same entity.
function bind(models,commands) {
  for (const [i,c] of commands.entries()) {
    for (const type of ["kind","type","entityType"]) {
      const m=models.get(c[type]);
      if (!m) continue;
      for (const id of ["id","key","entityId"]) {
        if (!word(c[id])) continue;
        const next=commands.slice(i+1).find(d=>d[id]===c[id]);
        if (!next) continue;
        for (const op of ["action","op","type","event","command"]) {
          if (op===type || !word(c[op]) || !m.edges.some(e=>e.action===next[op])) continue;
          const key=names=>names.find(n=>Object.hasOwn(c,n)||Object.hasOwn(next,n));
          return {type,id,op,create:c[op],role:key(["role","actor"]),at:key(["at","time","timestamp"]),
            rev:key(["revision","version","expectedVersion"]),data:key(["data","payload","fields"])};
        }
      }
    }
  }
}

// Breadth-first, one shortest structural path per destination and one
// attempted edge per source. A rejected prefix is accounted for separately.
function *paths(row,K,time,setup) {
  const {model,id,rev,state}=row;
  const seen=new Set([state]), queue=[{state,path:[]}];
  for (const start of queue) {
    if (start.path.length>=6) continue;
    for (const edge of model.edges) {
      if (!edge.from.includes(start.state)) continue;
      const c={[K.id]:id,[K.op]:edge.action};
      if (K.at && time!==undefined) c[K.at]=time;
      if (K.rev) c[K.rev]=rev+start.path.length;
      if (K.role && word(edge.role??model.owner)) c[K.role]=edge.role??model.owner;
      const path=[...start.path,c];
      yield {setup:[...setup,...start.path],batch:[c],source:"transition",site:model.site};
      if (!seen.has(edge.to)) { seen.add(edge.to); queue.push({state:edge.to,path}); }
    }
  }
}

function fill(model,rows,commands,K,time) {
  const data=Object.create(null);
  for (const [key,f] of Object.entries(model.fields)) {
    if (!object(f)||!f.required) continue;
    if (word(f.target)) {
      const related=rows.find(r=>r.model.kind===f.target);
      if (!related) return;
      data[key]=related.id;
      continue;
    }
    const prior=commands.map(c=>c[K.data]?.[key]).find(v=>v!=null);
    let value=f.example??f.default??f.enum?.[0]??prior;
    if (value==null) {
      if (["boolean","flag","bool"].includes(f.type)) value=true;
      else if (["time","timestamp","datetime"].includes(f.type)) value=time;
      else if (["array","tags"].includes(f.type)) value=["sample"];
      else if (Number.isFinite(f.minimum)||["int","number","integer"].includes(f.type))
        value=Math.max(f.minimum??0,Math.min(1,f.maximum??1));
      else value="sample";
    }
    if (value===undefined) return;
    data[key]=value;
  }
  return data;
}

export function *graphTraces(models,commands) {
  const K=bind(models,commands);
  if (!K) return;
  const rows=[], prefix=[];
  let time;
  for (const c of commands) {
    if (K.at) time=c[K.at]??time;
    const model=models.get(c[K.type]);
    const id=c[K.id];
    if (model && word(id) && c[K.op]===K.create) {
      rows.push({model,id,state:model.initial,rev:1});
    } else {
      const row=rows.find(r=>r.id===id);
      if (row) {
        const match=row.model.edges.find(e=>e.from.includes(row.state)&&e.action===c[K.op]);
        if (match) row.state=match.to;
        row.rev++;
      }
    }
    prefix.push(c);
  }
  // Connect entities by typed references. Try each on its own dependency
  // closure, so a failure cannot poison unrelated chains.
  const queue=rows.map(r=>paths(r,K,time,prefix));
  if (K.data) {
    const pending=[...models.values()].filter(m=>!rows.some(r=>r.model===m));
    for (let pass=0;pass<5&&pending.length;pass++) {
      for (const model of pending.slice()) {
        const data=fill(model,rows,commands,K,time);
        if (!data) continue;
        const id="trace"+rows.length;
        const c={[K.id]:id,[K.type]:model.kind,[K.op]:K.create,[K.data]:data};
        if (K.role&&word(model.owner)) c[K.role]=model.owner;
        if (K.at&&time!==undefined) c[K.at]=time;
        const deps=new Set();
        for (const fk of Object.values(data)) {
          const row=rows.find(r=>r.id===fk);
          for (const cmd of row?.extra??[]) deps.add(cmd);
        }
        const setup=[...prefix,...deps];
        const row={id,model,state:model.initial,rev:1,extra:[...deps,c]};
        yield {setup,batch:[c],source:"related",site:model.site};
        queue.push(paths(row,K,time,[...setup,c]));
        rows.push(row);
        pending.splice(pending.indexOf(model),1);
      }
    }
  }
  while (queue.length) {
    const gen=queue.shift(), x=gen.next();
    if (!x.done) {yield x.value;queue.push(gen);}
  }
  // Exercise alternative branches before the full public trace locks them.
  for (let i=1;i<commands.length;i++) {
    const c=commands[i], init=commands.slice(0,i).find(x=>x[K.id]===c[K.id] && x[K.op]===K.create);
    const model=init && models.get(init[K.type]);
    if (!model) continue;
    const edge=model.edges.find(e=>e.action===c[K.op]);
    for (const alt of model.edges) {
      if (!edge || alt===edge || !alt.from.some(s=>edge.from.includes(s))) continue;
      const changed={...c,[K.op]:alt.action};
      if (K.role&&alt.role) changed[K.role]=alt.role;
      yield {setup:commands.slice(0,i),batch:[changed],source:"branch",site:model.site};
    }
  }
}
