import test from "node:test";
import assert from "node:assert/strict";
import {latestWorkFirst, overlapIds, timeProjectLabel, clockSummary, durationText, minutesFromHours} from "../../shared/work-duration";
const span = (startTime:string, endTime:string, userId="a", date="2026-12-21") => ({startTime,endTime,userId,date});
test("minute rounding and decimal display",()=>{
  assert.equal(minutesFromHours("0.08"),5);
  assert.equal(durationText(45),"45m");
  assert.equal(durationText(255),"4h 15m");
});
test("overlaps do not double count clock time",()=>{
  assert.deepEqual(clockSummary([span("09:05","10:05"),span("09:00","12:15")]),{covered:195,overlap:60,excluded:0});
});
test("overnight, separate staff and unclocked work",()=>{
  assert.deepEqual(clockSummary([span("23:30","00:30"),span("00:00","01:00","a","2026-12-22"),span("23:30","23:45","b"),span("","")]),{covered:105,overlap:30,excluded:1});
});
test("overlaps span sources, nested intervals and midnight but exclude adjacent work and other staff",()=>{
  const ids = overlapIds([
    {id:"log-1",...span("23:45","00:30")},
    {id:"entry-1",...span("00:01","00:10","a","2026-12-22")},
    {id:"entry-2",...span("00:10","00:15","a","2026-12-22")},
    {id:"adjacent",...span("00:30","00:40","a","2026-12-22")},
    {id:"other",...span("23:45","00:30","b")},
  ]);
  assert.deepEqual([...ids].sort(),["entry-1","entry-2","log-1"]);
});
test("project labels retain the linked identity",()=>{
  assert.equal(timeProjectLabel(112,{name:"Unknown Project",address:"TEST Road"}),"TEST Road (#112)");
  assert.equal(timeProjectLabel(112,null),"Project #112");
  assert.equal(timeProjectLabel(112,{name:"TEST",address:null}),"TEST");
});
test("latest completed work appears first across projects, tasks and midnight",()=>{
  const ordered = [span("09:45","09:50"),span("12:40","12:45"),span("23:55","00:10","a","2026-12-20"),span("00:00","00:05")].sort(latestWorkFirst);
  assert.deepEqual(ordered.map(x=>x.endTime),["12:45","09:50","00:10","00:05"]);
});
