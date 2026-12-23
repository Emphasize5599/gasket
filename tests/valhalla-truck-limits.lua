-- The truck-only limits, run through Valhalla's own graph.lua with truck-limits.lua added.
-- usage: luajit tests/valhalla-truck-limits.lua <graph.lua>
dofile(arg[1])
local failed, count = 0, 0
local function way(tags)
  local kv, n = { highway = "primary" }, 1
  for k, v in pairs(tags) do kv[k] = v; n = n + 1 end
  local filter, out = ways_proc(kv, n)
  assert(filter == 0, "the road was dropped")
  return out
end
local function check(name, tags, want)
  local out = way(tags)
  for k, v in pairs(want) do
    count = count + 1
    local got = out[k] ~= nil and tostring(out[k]) or "none"
    if got ~= v then failed = failed + 1; print(("%s: %s is %s, expected %s"):format(name, k, got, v)) end
  end
end
-- the same limit both ways
local function both(field, v, plain) return { [field .. "_forward"] = v, [field .. "_backward"] = v, [field] = plain or "none" } end

-- units, as Valhalla reads them: short tons for US units, else the number itself
for text, v in pairs({ ["5 st"] = "5", ["4.5 st"] = "4.5", ["9000 lbs"] = "4.5", ["9000lb"] = "4.5", ["9,000 lbs"] = "4.5", ["80000 lbs"] = "40",
  ["7.5"] = "7.5", ["7,5"] = "7.5", ["7.5 t"] = "7.5", ["7500 kg"] = "7.5", ["10000"] = "5", ["10 tons"] = "10" }) do
  check("maxweight:hgv=" .. text, { ["maxweight:hgv"] = text }, both("maxweight", v .. "~"))
end
for text, v in pairs({ ["30'"] = "9.14~", ["30 ft"] = "9.14~", ["22'0\""] = "6.71~", ["12"] = "12~", ["12 m"] = "12~" }) do
  check("maxlength:hgv=" .. text, { ["maxlength:hgv"] = text }, both("maxlength", v))
end
-- not a plain limit: ignored
for _, text in ipairs({ "none", "unsigned", "default", "10 @ (22:00-06:00)", "5 st;7 st", "5 bananas", "" }) do
  check("maxweight:hgv=" .. text, { ["maxweight:hgv"] = text }, both("maxweight", "none"))
end
-- the other tags
check("rating", { ["maxweightrating"] = "5 st" }, both("maxweight", "5~"))
check("rating for trucks", { ["maxweightrating:hgv"] = "7000 lbs" }, both("maxweight", "3.5~"))
check("strictest of three", { ["maxweight:hgv"] = "10 st", ["maxweightrating:hgv"] = "6 st", ["maxweightrating"] = "8 st" }, both("maxweight", "6~"))
-- the limit for every vehicle is left alone, and Valhalla checks both
check("both kinds", { ["maxweight"] = "20 st", ["maxweight:hgv"] = "5 st" }, both("maxweight", "5~", "20"))
check("stricter for all", { ["maxweight"] = "4 st", ["maxweight:hgv"] = "10 st" }, both("maxweight", "10~", "4"))
-- one direction
check("one way only", { ["maxweight:hgv:forward"] = "5 st" }, { maxweight_forward = "5~", maxweight_backward = "none" })
check("one way stricter", { ["maxweight:hgv"] = "10 st", ["maxweight:hgv:backward"] = "5 st" }, { maxweight_forward = "10~", maxweight_backward = "5~" })
check("shared field, truck stricter", { ["maxweight:forward"] = "20 st", ["maxweight:hgv"] = "5 st" }, { maxweight_forward = "5", maxweight_backward = "5~" })
check("shared field, all stricter", { ["maxweight:forward"] = "4 st", ["maxweight:hgv"] = "5 st" }, { maxweight_forward = "4", maxweight_backward = "5~" })
-- motorways: no exception for trips that start or end there, unless the map says so
check("motorway", { highway = "motorway", ["maxweight:hgv"] = "4.5 st" }, both("maxweight", "4.5"))
check("ramp", { highway = "motorway_link", ["maxweight:hgv"] = "4.5 st" }, both("maxweight", "4.5"))
for _, c in ipairs({ "none @ destination", "none @ (destination)", "none @ delivery", "none @ (delivery)", "no @ delivery" }) do
  check(c, { highway = "motorway", ["maxweight:hgv"] = "5 st", ["maxweight:hgv:conditional"] = c }, both("maxweight", "5~"))
end
check("night opening isn't an exception", { highway = "motorway", ["maxweight:hgv"] = "5 st", ["maxweight:hgv:conditional"] = "yes @ (19:00-06:00)" }, both("maxweight", "5"))
-- bridges posted for single trucks and for combinations: only what is closed to both is closed
check("trailer", { ["maxweight:hgv"] = "26 st", ["maxweight:hgv:conditional"] = "40 st @ (trailer)" }, both("maxweight", "40~"))
check("axles", { ["maxweight:hgv"] = "17", ["maxweight:hgv:conditional"] = "17@(axles=2);27@(axles=3);38@(axles>=5)" }, both("maxweight", "38~"))
check("seasonal, stricter", { ["maxweight:hgv"] = "20 st", ["maxweight:hgv:conditional"] = "7.5 st @ (Jan 15-Apr 15 AND axles=2)" }, both("maxweight", "20~"))
-- never low enough to stop a car
check("closed to all trucks", { ["maxweight:hgv"] = "0", ["maxlength:hgv"] = "4.5" }, both("maxweight", "3~"))
check("short", { ["maxlength:hgv"] = "4.5" }, both("maxlength", "6~"))
-- hours when only deliveries may use a road: Valhalla would open the road only at those hours; "destination" is right
for from, to in pairs({
  ["delivery @ (19:00-07:00)"] = "destination @ (19:00-07:00)",
  ["delivery @ (axles>=5 AND 07:00-19:00)"] = "destination @ (axles>=5 AND 07:00-19:00)",
  [" Delivery@19:00-07:00"] = "destination @19:00-07:00",
  ["no @ (19:00-07:00)"] = "no @ (19:00-07:00)",
  ["destination @ (20:00-06:00)"] = "destination @ (20:00-06:00)",
  ["yes @ delivery"] = "yes @ delivery",
}) do
  check("hgv:conditional=" .. from, { ["hgv:conditional"] = from }, { ["hgv:conditional"] = to })
end
-- roads without these tags come out exactly as before
check("nothing", { maxweight = "10 st", maxlength = "12" }, { maxweight = "10", maxlength = "12", maxweight_forward = "none", maxlength_forward = "none" })
check("Valhalla's own exception", { maxweight = "10 st", ["maxweight:conditional"] = "none @ destination" }, { maxweight = "10~" })
do count = count + 1; local f = ways_proc({}, 0); if f ~= 1 then failed = failed + 1; print("a way without tags is dropped") end end
print(("truck-only limits: %d checks, %d failed"):format(count, failed))
os.exit(failed == 0 and 0 or 1)
