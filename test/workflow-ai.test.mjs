import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suggest } from "../src/tarama/workflow-ai.mjs";

const commands = [
  {op:"open",id:"A"},
  {op:"update",id:"A",payload:{items:[{qty:2}],active:true}}
];
const edit = (path,value) => ({index:1,path,value});
const good = {setup:[0],batch:[1,edit(["payload","items",0,"qty"],0),edit(["payload","active"],false)]};

async function fileFor(t) {
  const dir = await mkdtemp(join(tmpdir(),"workflow-ai-"));
  t.after(() => rm(dir,{recursive:true,force:true}));
  return join(dir,"plan.json");
}

test("proposals are opt-in, loopback only and fail closed on conflicting options",async () => {
  const {traces,stats} = await suggest(commands);
  assert.deepEqual(traces,[]);
  assert.equal(stats.mode,"disabled");
  assert.equal(stats.calls,0);
  for (const url of ["https://127.0.0.1/v1","http://localhost/v1","http://127.0.0.1:65536/v1",
    "http://127.0.0.1@host/v1","http://user@127.0.0.1/v1","http://127.0.0.1/v1?x=2",
    "http://127.0.0.1/../v1","http://127.0.0.1.evil/v1","http://127.0.0.1/v1#"]) {
    const r = await suggest(commands,{url});
    assert.equal(r.stats.error,"invalid-local-url");
    assert.equal(r.stats.calls,0);
  }
  const clash = await suggest(commands,{url:"http://127.0.0.1/v1",offline:"a"});
  assert.equal(clash.stats.error,"conflicting-options");
  assert.equal(clash.stats.calls,0);
});

test("offline data cannot supply verdicts, methods, untyped edits or unsafe paths",async t => {
  const offline = await fileFor(t);
  const bad = [{...good,expected:{}},{...good,method:"reset"},{setup:[],batch:[]},
    ...[edit(["__proto__","polluted"],true),edit(["payload","constructor","prototype"],1),
      edit(["op"],"other"),edit(["new"],1),edit(["payload","active"],0),
      edit(["payload","items",0,"qty"],0.1),edit(["payload","items","0","qty"],5),2]
      .map(step => ({setup:[],batch:[step]}))];
  await writeFile(offline,JSON.stringify({traces:[good,...bad]}));
  const {traces,stats} = await suggest(commands,{offline});
  assert.equal(stats.calls,0);
  assert.equal(stats.accepted,1);
  assert.equal(stats.rejected,bad.length);
  assert.equal(stats.proposed,bad.length+1);
  assert.equal(traces[0].source,"offline-plan");
  const [first,second,third] = traces[0].batch;
  assert.deepEqual(first,commands[1]);
  assert.equal(second.payload.items[0].qty,0);
  assert.equal(third.payload.active,false);
  assert.equal(third.payload.items[0].qty,2);
  assert.equal(commands[1].payload.active,true);
  assert.equal({}.polluted,undefined);
  await writeFile(offline," ".repeat(16385));
  assert.equal((await suggest(commands,{offline})).stats.error,"plan-too-large");
  await writeFile(offline,JSON.stringify({traces:Array(13).fill(good)}));
  assert.equal((await suggest(commands,{offline})).stats.error,"invalid-plan");
  const unsafe = JSON.parse('[{"data":{"__proto__":{"x":0}}}]');
  assert.equal((await suggest(unsafe,{offline})).stats.error,"no-usable-commands");
});

test("simulated local HTTP model receives a bounded prefix and cannot redirect or flood",async t => {
  const requests = [];
  const server = createServer(async (req,res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push({path:req.url,body:JSON.parse(body)});
    if (requests.length === 2) return res.writeHead(307,{Location:"/unexpected"}).end();
    if (requests.length === 3) return res.end("x".repeat(33000));
    const content = JSON.stringify({traces:[good,good,{setup:[0],batch:[32]}]});
    res.end(JSON.stringify({choices:[{message:{content}}]}));
  });
  await new Promise((resolve,reject) => server.once("error",reject).listen(0,"127.0.0.1",resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/v1/";
  const input = [...commands,...Array(30).fill({op:"fill"}),{op:"never sent"}];
  const {traces,stats} = await suggest(input,{url,seed:12});
  assert.equal(requests[0].path,"/v1/chat/completions");
  assert.equal(requests[0].body.seed,12);
  assert.deepEqual(JSON.parse(requests[0].body.messages[1].content).commands,input.slice(0,32));
  assert.equal(stats.calls,1);
  assert.equal(stats.commandsShown,32);
  assert.equal(stats.rejected,1);
  assert.equal(stats.duplicates,1);
  assert.equal(stats.accepted,1);
  assert.equal(traces[0].source,"local-model");
  assert.equal((await suggest(commands,{url})).stats.error,"model-http-307");
  assert.equal((await suggest(commands,{url})).stats.error,"response-too-large");
  assert.equal(requests.length,3);
});
