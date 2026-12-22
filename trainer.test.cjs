const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const mocks = {
  expo: {requireNativeModule:()=>({getState:()=>undefined})},
  'react-native': {Platform:{OS:process.env.TRAINER_OS || 'test'}},
  'react-native-ble-plx': {
    State:{PoweredOn:'on', Unknown:'unknown'},
    BleManager:class {
      onStateChange(){ return {remove(){}} }
      async destroy(){}
    }
  }
};
for (const name of ['modes','protocol','trainer','stats','language']) {
  const js = ts.transpileModule(fs.readFileSync('src/'+name+'.ts','utf8'), {
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  const exports = {};
  new Function('require','exports',js)(id=>mocks[id],exports);
  mocks['./'+name]=exports;
}
const {record, combine} = mocks['./stats'];
const profiles = {players:['1','2'].map(id=>({id,name:id,games:{}})), showResults:true};
const session = {lastMode:'ten', scores:[400,800], misses:1, elapsedMs:5000};
assert.equal(record(profiles,[''],session),profiles);
const played=record(profiles,['1'],session);
const match={lastMode:'battle',scores:[],misses:0,elapsedMs:9000,battle:{times:[[200],[300,500],[]],points:[1,2,0]}};
const finished=record(played,['2','1',''],match);
assert.equal(finished.players[0].games.battle.wins,1);
assert.equal(finished.players[1].games.battle.wins,0);
const overall=Object.values(finished.players[0].games).reduce(combine);
assert.equal(overall.hits,4);
assert.equal(overall.best,300);
assert.equal(overall.totalMs,2000);
assert.equal(overall.activeMs,14000);
assert.equal(overall.games,2);
assert.equal(finished.players.length,2);
assert.deepEqual(JSON.parse(JSON.stringify(finished)),finished);
const {addProfile,removeProfile} = mocks['./stats'];
const history = finished.players[0].history;
assert.deepEqual(history.map(h=>h.mode),['battle','ten']);
assert.deepEqual(history[0].times,[300,500]);
assert.deepEqual(history[0].points,[1,2,0]);
assert.ok(history[0].date>0);
const cleaned=removeProfile(finished,'2');
assert.equal(cleaned.players.length,1);
assert.deepEqual(cleaned.players[0].history[0].opponents,['','1','']);
const extra=addProfile(finished,'Alex');
assert.equal(addProfile(removeProfile(extra.data,extra.player.id),'Chris').player.id,'4');
const {reactionSeries} = mocks['./stats'];
const sample = [
  {...history[1],date:5,stats:{hits:2,totalMs:820}},
  {...history[1],date:4,stats:{hits:0,totalMs:0}},
  history[0],
  {...history[1],date:1},
];
assert.deepEqual(reactionSeries(sample,'ten'),[{index:3,date:1,ms:600},{index:0,date:5,ms:410}]);
assert.equal(reactionSeries(sample,'battle')[0].ms,400);
assert.deepEqual(reactionSeries(sample,'rush'),[]);
assert.deepEqual(reactionSeries([],'standard'),[]);
const {translate}=mocks['./language'];
for(const [title,description] of Object.values(mocks['./modes'].modes)){
  assert.notEqual(translate(title),title);
  assert.notEqual(translate(description),description);
}
assert.equal(translate('Vítězí zelená.'),'Green wins.');
assert.equal(translate('Cíl: světlo 4.'),'Target: light 4.');
console.log('profiles, history, translations OK');
(async()=>{
  for (const mode of Object.keys(mocks['./modes'].modes)) {
    let state;
    const t = new mocks['./trainer'].Trainer(s=>state=s);
    try {
      for (const number of [3,1,2]) t.links.set(String(number),{id:String(number),number,state:'ready'});
      t.update({bluetooth:'on'});
      t.write = async (link,data,start)=>start?.() ?? true;
      t.checkLinks = t.scheduleReconnect = ()=>{};
      t.start({color:'green',sensor:'lightTap',beep:false},mode);
      const next = async()=>{clearTimeout(t.timer);await t.next();return state.activeLight};
      if (mode === 'battle' || mode === 'difference') {
        await next();
        const round = [...t.round];
        assert.equal(new Set(t.round.values()).size,2);
        if(mode==='difference'){
          assert.equal(round.length,3);
          const target=t.attempt.link;
          assert.equal(round.filter(([,color])=>color===t.round.get(target)).length,1);
          t.hit(round.find(([link])=>link!==target)[0]);
          assert.equal(state.misses,1);
          await next();
          t.hit(t.attempt.link);
          assert.equal(state.scores.length,1);
        } else {
          assert.equal(round.length,2);
          t.deadline=performance.now()+10000;
          t.hit(round[1][0]);
          t.hit(round[0][0]);
          assert.deepEqual(state.battle.points,[0,1]);assert.equal(state.battle.times[1].length,1);
          await next();
          t.deadline=performance.now()-1;
          t.hit([...t.round.keys()][0]);
          assert.equal(state.phase,'idle');
          assert.equal(state.battle.seconds,0);
          assert.deepEqual(state.battle.points,[0,1]);assert.equal(state.battle.times[1].length,1);
          t.start({color:'green',sensor:'lightTap',beep:false},mode,3,1);
          await new Promise(resolve=>setTimeout(resolve,450));
          assert.equal(t.round.size,3);
          t.setForeground(false);
          assert.equal(state.phase,'paused');
          t.setForeground(true);
          t.resume();
          await new Promise(resolve=>setTimeout(resolve,1600));
          assert.equal(state.phase,'idle');
          assert.equal(state.message,'Remíza.');
        }
        t.stop();
        console.log(mode,'OK');
        continue;
      }
      if(mode==='ten'||mode==='rush'){
        for(let i=0;i<(mode==='ten'?10:3);i++){
          await next();
          assert.equal(t.turnLimit,mode==='ten'?2000:3000);
          t.finishAttempt(t.attempt);
        }
        assert.equal(state.phase,'idle');
        console.log(mode,'OK');
        continue;
      }
      if(mode==='standard'){
        t.stop();
        t.start({color:'green',sensor:'lightTap',beep:false},mode,2,30,{duration:1,delay:500,random:true,limit:2000});
        await new Promise(resolve=>setTimeout(resolve,480));
        assert.equal(t.turnLimit,2000);
        t.hit(t.attempt.link);
        assert.ok(t.timer._idleTimeout>=250 && t.timer._idleTimeout<=750);
        await new Promise(resolve=>setTimeout(resolve,1200));
        assert.equal(state.phase,'idle');
        assert.equal(state.scores.length,1);
        t.start({color:'green',sensor:'lightTap',beep:false},mode);
      }
      const first=await next();
      t.setForeground(false);
      assert.equal(state.phase,'paused');
      t.setForeground(true);
      t.resume();
      assert.equal(await next(),first);
      t.hit(t.links.get(first));
      assert.equal(state.scores.length,1);
      const second=await next();
      assert.notEqual(first,second);
      t.finishAttempt(t.attempt);
      assert.equal(state.misses,1);
      const third=await next();
      if(mode==='sequence') assert.equal(first+second+third,'123');
      if(mode==='shuffle') assert.equal([first,second,third].sort().join(''),'123');
      t.stop();
      assert.equal(state.phase,'idle');
      assert.equal(state.activeLight,undefined);
      console.log(mode,'OK');
    } finally {t.dispose()}
  }
})();





