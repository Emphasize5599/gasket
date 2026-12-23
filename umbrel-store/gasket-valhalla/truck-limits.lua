-- Appended to Valhalla's own graph.lua (3.9.3) when the image is built.
-- OpenStreetMap marks many roads closed to trucks as a weight or length limit for trucks only (maxweight:hgv=5 st).
-- Valhalla reads only the limits for all vehicles, so those roads looked open. This adds the truck-only limits.
--
-- They go into Valhalla's one-direction fields, and the limit for all vehicles stays in its own field. Valhalla checks
-- every limit on a road, so the stricter one counts.
-- Weights stay in Valhalla's units: short tons for "st" and "lbs", else the number as written. Valhalla turns short tons
-- into tonnes itself, for roads in the US.
--
-- Bridges with two limits, one for single trucks and a higher one for tractor-trailers (maxweight:hgv_articulated, or
-- maxweight:hgv:conditional=40 st @ (trailer)): Valhalla has one limit per road, so it gets the one for tractor-trailers. The one
-- for single trucks goes into maxaxles, as a number that stands for a weight. bans.js explains it and has the same STEPS.

local valhalla_ways_proc = ways_proc

-- Valhalla also applies these limits to cars. No car reaches these, so a truck-only limit never closes a road to one.
local LEAST = { maxweight = 3, maxlength = 6 }

local TAGS = {
  maxweight = { "maxweight:hgv", "maxweightrating:hgv", "maxweightrating" },
  maxlength = { "maxlength:hgv" },
}

-- Tractor-trailers only. The first tag that has a plain limit counts.
local SEMI = {
  maxweight = { "maxweight:hgv_articulated", "maxweightrating:hgv_articulated" },
  maxlength = { "maxlength:hgv_articulated" },
}
local STEPS = { 7, 10, 13, 15, 18, 20, 22, 25, 27, 29, 32, 36, 39, 42 } -- short tons

local WEIGHT_UNITS = { [""] = 1, t = 1, tonne = 1, tonnes = 1, st = 1, ton = 1, tons = 1, lb = 1 / 2000, lbs = 1 / 2000, kg = 1 / 1000 }

local function read(field, text)
  if text == nil or text:find("[@;]") then return nil end -- times and lists aren't a plain limit
  if field == "maxlength" then return normalize_measurement(text) end
  local s = text:lower():gsub("%s+", ""):gsub("(%d),(%d%d%d)", "%1%2"):gsub(",", ".")
  local number, unit = s:match("^(%d+%.?%d*)(%a*)$")
  local scale = unit and WEIGHT_UNITS[unit]
  number = tonumber(number)
  if not number or not scale then return nil end
  if unit == "" and number >= 1000 then scale = 1 / 2000 end -- "10000" can only be pounds
  return round(number * scale, 2)
end

local function semi_limit(field, kv)
  for _, tag in ipairs(SEMI[field]) do
    local v = read(field, kv[tag])
    if v then return math.max(v, LEAST[field]) end
  end
  if field ~= "maxweight" then return nil end
  for _, tag in ipairs({ "maxweight:hgv:conditional", "maxweight:conditional" }) do
    for part in (kv[tag] or ""):lower():gmatch("[^;]+") do
      local what, when = part:match("^%s*(.-)%s*@%s*(.-)%s*$")
      if what and when:gsub("[%s()]", "") == "trailer" then
        local v = read(field, what)
        if v then return math.max(v, LEAST[field]) end
      end
    end
  end
end

-- The number of axles that stands for a single-truck limit. In the US the number is short tons; elsewhere tonnes, and a
-- step in short tons is then a little lower than the limit, never higher.
local function road_step(limit)
  local n = 5
  for _, s in ipairs(STEPS) do if s <= limit then n = n + 1 end end
  return n
end

-- One tag with its ":conditional": the limit, and whether pickup and delivery are allowed.
local function limit(field, kv, tag)
  local value = read(field, kv[tag])
  if not value then return nil end
  local single = value
  local exempt = false
  for part in (kv[tag .. ":conditional"] or ""):lower():gmatch("[^;]+") do
    local what, when = part:match("^%s*(.-)%s*@%s*(.-)%s*$")
    if what then
      local place = when:gsub("[%s()]", "")
      if (what == "none" or what == "no" or what == "yes") and (place == "destination" or place == "delivery") then
        exempt = true
      elseif when:find("trailer") or when:find("axle") then
        -- "26 st" with "40 st @ (trailer)": the plain number is for single trucks. The highest one closes the road to all.
        local other = read(field, what)
        if other and other > value then value = other end
      end
    end
  end
  return value, exempt, single
end

function truck_limits(kv)
  local out = {}
  for field, tags in pairs(TAGS) do
    local semi = semi_limit(field, kv)
    if semi then out.semi = out.semi or {}; out.semi[field] = semi end
    for _, direction in ipairs({ "forward", "backward" }) do
      local value, exempt, single = nil, true, nil
      for _, tag in ipairs(tags) do
        for _, key in ipairs({ tag, tag .. ":" .. direction }) do
          local v, e, s = limit(field, kv, key)
          if v then
            if not single or s < single then single = s end
            if not value or v < value then value = v end
            exempt = exempt and e
          end
        end
      end
      if value then
        out[field .. "_" .. direction] = { value = math.max(value, LEAST[field]), exempt = exempt, single = single }
      end
    end
  end
  return out
end

function ways_proc(kv, nokeys)
  local limits = nokeys ~= 0 and truck_limits(kv) or {}
  local highway = kv["highway"]
  local filter, tags, poly, roads = valhalla_ways_proc(kv, nokeys)
  if filter == 0 then
    local ordinary = not (highway == "motorway" or highway == "motorway_link")
    local plain = function(field) return tags[field] and tonumber((tostring(tags[field]):match("^[%d.]+"))) end
    for field, semi in pairs(limits.semi or {}) do
      -- Weight: what tractor-trailers may do goes into every field that is stricter, and the lowest of those is kept for
      -- single trucks. Length has no such place, so there only a stricter limit counts, for every truck.
      local single, exempt, weight = nil, false, field == "maxweight"
      if weight then
        for _, f in ipairs({ field, field .. "_forward", field .. "_backward" }) do
          local v = plain(f)
          if v and v < semi then
            if not single or v < single then single = v end
            tags[f] = tostring(semi) .. (tostring(tags[f]):find("~", 1, true) and "~" or "")
          end
        end
      end
      for _, f in ipairs({ field .. "_forward", field .. "_backward" }) do
        local l = limits[f]
        if weight and l and l.single < semi then
          if not single then exempt = l.exempt or ordinary end
          if not single or l.single < single then single = l.single end
        end
        if l then
          l.value = weight and semi or math.min(l.value, semi)
        elseif not (plain(field) and plain(field) <= semi) then
          limits[f] = { value = semi }
        end
      end
      if single then
        local n = road_step(single)
        if not (plain("maxaxles") and plain("maxaxles") <= n) then tags["maxaxles"] = tostring(n) .. (exempt and "~" or "") end
      end
    end
    limits.semi = nil
    -- "delivery @ (19:00-07:00)" = only deliveries at those hours, free otherwise. Valhalla reads it as open only at those
    -- hours. It reads "destination" the right way.
    local hours = tags["hgv:conditional"]
    if hours then tags["hgv:conditional"] = (hours:gsub("^%s*[Dd]elivery%s*@", "destination @")) end
    for field, l in pairs(limits) do
      -- "~" = a trip may start or end on this road. Ordinary roads always get it, or a delivery there would find no route.
      -- Motorways have no addresses: only when the map says so.
      local mark = (l.exempt or ordinary) and "~" or ""
      local there = tags[field] and tonumber((tostring(tags[field]):match("^[%d.]+")))
      if not there then
        tags[field] = tostring(l.value) .. mark
      elseif l.value < there then
        tags[field] = tostring(l.value) -- shares the field with a limit for all vehicles, so no exception
      end
    end
  end
  return filter, tags, poly, roads
end
