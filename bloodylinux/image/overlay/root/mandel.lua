-- The Mandelbrot set, two dots to a character. lua mandel.lua [columns]
local wide = tonumber(arg[1]) or tonumber((io.popen("stty size"):read("a"):match("%d+ (%d+)"))) or 80
wide = math.min(wide - 1, 120)
local high, deep = wide // 4 * 2, 60
local function depth(px, py)
  local a, b = px / wide * 3.2 - 2.2, (py / high - .5) * 2.4
  local x, y = 0, 0
  for i = 0, deep - 1 do
    local xx, yy = x * x, y * y
    if xx + yy > 4 then return i end
    x, y = xx - yy + a, 2 * x * y + b
  end
end
local ramp = { 233, 52, 88, 124, 160, 196, 203, 210, 217, 224, 231 }
local function shade(n) return n and ramp[math.min(#ramp, 1 + n // 2)] or 232 end
for y = 0, high - 1, 2 do
  local row = {}
  for x = 0, wide - 1 do row[#row + 1] = ("\27[38;5;%d;48;5;%dm▀"):format(shade(depth(x, y)), shade(depth(x, y + 1))) end
  print(table.concat(row) .. "\27[0m")
end
