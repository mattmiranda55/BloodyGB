-- Conway's Game of Life. Ctrl+C stops it.
local rows, cols = io.popen("stty size"):read("a"):match("(%d+) (%d+)")
rows, cols = (tonumber(rows) - 1) * 2, tonumber(cols)
math.randomseed(os.time())
local now = {}
for y = 1, rows do now[y] = {} for x = 1, cols do now[y][x] = math.random(4) == 1 and 1 or 0 end end
io.write("\27[2J\27[?25l")
for turn = 1, 2000 do
  local out = { "\27[H\27[31m" }
  for y = 1, rows, 2 do
    local a, b, line = now[y], now[y + 1], {}
    for x = 1, cols do line[x] = a[x] == 1 and (b[x] == 1 and "█" or "▀") or (b[x] == 1 and "▄" or " ") end
    out[#out + 1] = table.concat(line) .. (y < rows - 1 and "\n" or "")
  end
  io.write(table.concat(out), "\n\27[0mturn ", turn, "\27[?25h\27[?25l") io.flush()
  local next = {}
  for y = 1, rows do
    local up, at, down, line = now[(y - 2) % rows + 1], now[y], now[y % rows + 1], {}
    for x = 1, cols do
      local l, r = (x - 2) % cols + 1, x % cols + 1
      local n = up[l] + up[x] + up[r] + at[l] + at[r] + down[l] + down[x] + down[r]
      line[x] = (n == 3 or n == 2 and at[x] == 1) and 1 or 0
    end
    next[y] = line
  end
  now = next
end
io.write("\27[?25h\n")
