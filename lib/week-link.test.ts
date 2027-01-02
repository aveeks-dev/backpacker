import { test } from "node:test";
import assert from "node:assert/strict";
import { previewWeek } from "./week-link.ts";
import { busyFromBlocks, busyIntervals, decodeWeek, encodeWeek, freeTogether } from "./friends.ts";
import type { TimeBlock } from "./calendar.ts";

const clock = (minute: number) => String(Math.floor(minute / 60)).padStart(2,"0") + ":" + String(minute % 60).padStart(2,"0");
const make = (i: number): TimeBlock => ({
  id: "secret-" + i, label: "private-label", days: ["M"], start: clock(i*30), end: clock(i*30+15),
});
const blocks = Array.from({length:31}, (_, i) => make(i));
const picks = {"demo-100":["001"]};

test("reject partial copies and allow an explicit classes-only link", () => {
  assert.equal(previewWeek("", picks, blocks, true).code, "");
  assert.throws(() => encodeWeek({name:"", picks, busy:busyFromBlocks(blocks)}), RangeError);
  const result = previewWeek("", picks, blocks, false);
  assert.deepEqual(decodeWeek(result.code), {name:"", picks, busy:[]});
  assert.equal(previewWeek("", {}, blocks, false).code, "");
  assert.equal(decodeWeek(previewWeek("", {}, blocks.slice(1), true).code)?.busy.length,30);
});

test("adjacent, overlapping and repeated intervals fit without disclosing labels", () => {
  const all: TimeBlock[] = blocks.flatMap(b => [b, {...b, days:["W","M"],end:clock(Number(b.id.slice(7))*30+30)}]);
  const {code,summary} = previewWeek("", {}, all, true);
  const decoded = decodeWeek(code);
  assert.ok(decoded);
  assert.deepEqual(decoded.busy,[{days:["M","W"],start:0,end:930}]);
  assert.doesNotMatch(Buffer.from(code,"base64url").toString()+summary,/private|secret/);
});

test("compaction preserves all weekday and weekend gaps down to a minute", () => {
  const days: TimeBlock["days"] = ["M","T","W","Th","F","S","Su"];
  const options = { days, from:0,to:1440,minLength:1 };
  for(let i=0;i<60;i++) {
    const list = Array.from({length:50},(_,j) => ({
      ...make(j%14), days:[days[(j+i)%7]],end:clock((j%14)*30+1+(j*i)%60),
    }));
    const decoded = decodeWeek(previewWeek("", {}, list, true).code);
    assert.ok(decoded);
    assert.deepEqual(freeTogether(busyIntervals(decoded.busy),options),freeTogether(busyIntervals(busyFromBlocks(list)),options));
  }
});

test("reject malformed days and times before normalizing and check course limits", () => {
  for (const block of [{...make(0),days:["M","bad"] as TimeBlock["days"]},{...make(0),start:"00:xx"}]) {
    assert.equal(previewWeek("",picks,[block],true).code,"");
  }
  const many = Object.fromEntries(Array.from({length:13},(_,i)=>["demo-"+i,["001"]]));
  assert.equal(previewWeek("",many,[],false).code,"");
  assert.equal(previewWeek("",{"demo-100":["001","002","003","004","005","006","007"]},[],false).code,"");
  assert.equal(previewWeek("",{"bad":["001"]},[],false).code,"");
  assert.equal(previewWeek("",{"demo-100":["001","x"]},[],false).code,"");
});
