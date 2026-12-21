import test from "node:test";
import assert from "node:assert/strict";
import {clockSummary, durationText, minutesFromHours} from "../../shared/work-duration";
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
