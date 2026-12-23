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
check("trailer, single trucks", { ["maxweight:hgv"] = "26 st", ["maxweight:hgv:conditional"] = "40 st @ (trailer)" }, { maxaxles = "13~" })
check("axles", { ["maxweight:hgv"] = "17", ["maxweight:hgv:conditional"] = "17@(axles=2);27@(axles=3);38@(axles>=5)" }, both("maxweight", "38~"))
check("seasonal, stricter", { ["maxweight:hgv"] = "20 st", ["maxweight:hgv:conditional"] = "7.5 st @ (Jan 15-Apr 15 AND axles=2)" }, both("maxweight", "20~"))
-- a limit for single trucks and a higher one for tractor-trailers: the weight limit is the second, and maxaxles stands for the first
local function split(weight, axles, fields)
  local want = fields or { maxweight = weight, maxweight_forward = "none", maxweight_backward = "none" }
  want.maxaxles = axles
  return want
end
check("George Washington Bridge", { highway = "motorway", maxweight = "50000 lbs", ["maxweight:hgv_articulated"] = "80000 lbs", maxheight = "14'0\"" }, split("40", "13"))
check("as a trailer condition", { maxweight = "25 st", ["maxweight:hgv:conditional"] = "40 st @ (trailer)" }, split("40", "13"))
check("the tag comes before the condition", { maxweight = "28 st", ["maxweight:hgv_articulated"] = "34 st", ["maxweight:hgv:conditional"] = "37 st @ (trailer)" }, split("34", "14"))
check("rating", { maxweight = "15 st", ["maxweightrating:hgv_articulated"] = "35 st" }, split("35", "9"))
check("between two steps counts as the lower", { maxweight = "24 st", ["maxweight:hgv_articulated"] = "35 st" }, split("35", "12"))
check("below the scale", { maxweight = "5 st", ["maxweight:hgv_articulated"] = "9 st" }, split("9", "5"))
check("truck-only single limit", { ["maxweight:hgv"] = "20 st", ["maxweight:hgv:conditional"] = "20 st @ (axles=2); 34 st @ (axles>=4)", ["maxweight:hgv_articulated"] = "40 st" }, split(nil, "11~", both("maxweight", "40~")))
check("both kinds", { maxweight = "23 st", ["maxweight:hgv"] = "36 st", ["maxweight:hgv_articulated"] = "40 st" }, split(nil, "12", both("maxweight", "40~", "40")))
check("Valhalla's exception stays", { maxweight = "20 st", ["maxweight:conditional"] = "none @ destination", ["maxweight:hgv_articulated"] = "40 st" }, split("40~", "11"))
check("a real axle limit stays", { maxweight = "20 st", maxaxles = "3", ["maxweight:hgv_articulated"] = "40 st" }, split("40", "3"))
check("the same for both", { maxweight = "20 st", ["maxweight:hgv_articulated"] = "20 st" }, split("20", "none"))
check("stricter for tractor-trailers", { maxweight = "40 st", ["maxweight:hgv_articulated"] = "20 st" }, split(nil, "none", both("maxweight", "20~", "40")))
check("only for tractor-trailers", { ["maxweight:hgv_articulated"] = "15 st" }, split(nil, "none", both("maxweight", "15~")))
check("length only for tractor-trailers", { ["maxlength:hgv_articulated"] = "48'" }, both("maxlength", "14.63~"))
check("length, stricter for all", { maxlength = "30'", ["maxlength:hgv_articulated"] = "48'" }, both("maxlength", "none", "9.14"))
check("length, never raised", { maxlength = "12", ["maxlength:hgv"] = "11", ["maxlength:hgv_articulated"] = "15" }, both("maxlength", "11~", "12"))
check("no plain number", { maxweight = "20 st", ["maxweight:hgv_articulated"] = "none" }, split("20", "none"))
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
