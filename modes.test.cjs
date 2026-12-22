const assert = require("node:assert/strict");
const {Targets} = require("./src/modes.ts");
for (let size=1; size<=6; size++) {
  const ids = Array.from({length:size}, (_,i)=>String(i+1));
  for (const mode of ["standard","sequence","shuffle"]) {
    const targets = new Targets(ids,mode);
    let last;
    for(let n=0;n<100;n++) {
      const round = [];
      for(const id of ids) {
        const current = targets.current();
        assert.equal(current,targets.current());
        assert.ok(ids.includes(current));
        if(size>1) assert.notEqual(current,last);
        if(mode==="sequence") assert.equal(current,id);
        last=current;
        round.push(current);
        targets.advance();
      }
      if(mode==="shuffle") assert.deepEqual(round.sort(),ids);
    }
  }
}
console.log("OK");
