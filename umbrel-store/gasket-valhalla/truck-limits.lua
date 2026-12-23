-- Appended to Valhalla's own graph.lua (3.9.3) when the image is built.
-- OpenStreetMap marks many roads closed to trucks as a weight or length limit for trucks only (maxweight:hgv=5 st).
-- Valhalla reads only the limits for all vehicles, so those roads looked open. This adds the truck-only limits.
--
-- They go into Valhalla's one-direction fields, and the limit for all vehicles stays in its own field. Valhalla checks
-- every limit on a road, so the stricter one counts.
-- Weights stay in Valhalla's units: short tons for "st" and "lbs", else the number as written. Valhalla turns short tons
-- into tonnes itself, for roads in the US.

local valhalla_ways_proc = ways_proc

-- Valhalla also applies these limits to cars. No car reaches these, so a truck-only limit never closes a road to one.
local LEAST = { maxweight = 3, maxlength = 6 }

local TAGS = {
  maxweight = { "maxweight:hgv", "maxweightrating:hgv", "maxweightrating" },
  maxlength = { "maxlength:hgv" },
}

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

-- One tag with its ":conditional": the limit, and whether pickup and delivery are allowed.
local function limit(field, kv, tag)
  local value = read(field, kv[tag])
  if not value then return nil end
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
  return value, exempt
end

function truck_limits(kv)
  local out = {}
  for field, tags in pairs(TAGS) do
    for _, direction in ipairs({ "forward", "backward" }) do
      local value, exempt = nil, true
      for _, tag in ipairs(tags) do
        for _, key in ipairs({ tag, tag .. ":" .. direction }) do
          local v, e = limit(field, kv, key)
          if v then
            if not value or v < value then value = v end
            exempt = exempt and e
          end
        end
      end
      if value then
        out[field .. "_" .. direction] = { value = math.max(value, LEAST[field]), exempt = exempt }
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
    -- "delivery @ (19:00-07:00)" = only deliveries at those hours, free otherwise. Valhalla reads it as open only at those
    -- hours. It reads "destination" the right way.
    local hours = tags["hgv:conditional"]
    if hours then tags["hgv:conditional"] = (hours:gsub("^%s*[Dd]elivery%s*@", "destination @")) end
    for field, l in pairs(limits) do
      -- "~" = a trip may start or end on this road. Ordinary roads always get it, or a delivery there would find no route.
      -- Motorways have no addresses: only when the map says so.
      local mark = (l.exempt or not (highway == "motorway" or highway == "motorway_link")) and "~" or ""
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
