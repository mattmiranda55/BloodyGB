-- Snake. Arrow keys or HJKL to turn, Q to stop.
local rows, cols = io.popen("stty size"):read("a"):match("(%d+) (%d+)")
rows, cols = tonumber(rows) - 2, tonumber(cols) // 2 - 1
os.execute("stty raw -echo min 0 time 1")
io.write("\27[2J\27[?25l") io.stdout:setvbuf("full")
local function at(x, y, s) io.write(("\27[%d;%dH%s"):format(y + 1, x * 2, s)) end
math.randomseed(os.time())
local snake, taken, dx, dy, score = {}, {}, 1, 0, 0
local function key(x, y) return y * 1000 + x end
local function grow(x, y) table.insert(snake, 1, { x, y }) taken[key(x, y)] = true at(x, y, "\27[41m  \27[0m") end
local fx, fy
local function food()
  repeat fx, fy = math.random(1, cols - 1), math.random(1, rows - 1) until not taken[key(fx, fy)]
  at(fx, fy, "\27[92m()\27[0m")
end
io.write("\27[2m")
for x = 1, cols - 1 do at(x, 0, "──") at(x, rows, "──") end
for y = 1, rows - 1 do io.write(("\27[%d;1H│"):format(y + 1)) at(cols, y, "│") end
io.write("\27[0m")
for x = 3, 6 do grow(x, rows // 2) end
food()
local turns = { A = { 0, -1 }, B = { 0, 1 }, C = { 1, 0 }, D = { -1, 0 }, k = { 0, -1 }, j = { 0, 1 }, l = { 1, 0 }, h = { -1, 0 } }
while true do
  at(1, rows + 1, "score " .. score .. "  ") io.flush()
  -- Waits a tenth of a second, or less if a key arrives.
  local typed = io.read(8) or ""
  if typed:find("[qQ\3]") then break end
  local t = turns[typed:sub(-1)]
  if t and (t[1] ~= -dx or t[2] ~= -dy) then dx, dy = t[1], t[2] end
  local x, y = snake[1][1] + dx, snake[1][2] + dy
  if x < 1 or y < 1 or x >= cols or y >= rows or taken[key(x, y)] then break end
  grow(x, y)
  if x == fx and y == fy then score = score + 1 food()
  else local last = table.remove(snake) taken[key(last[1], last[2])] = nil at(last[1], last[2], "  ") end
end
os.execute("stty sane")
io.write(("\27[?25h\27[%d;1H\27[0mscore %d\n"):format(rows + 2, score))
