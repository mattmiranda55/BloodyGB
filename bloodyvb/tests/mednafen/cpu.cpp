// Runs the instructions from ../cases.mjs on Mednafen's CPU, and prints a checksum of each result.
// Reads 64 KB of memory, then cases of 35 words. See README.md.
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <cassert>
#include <boolean.h>
#include "mednafen/mednafen-types.h"
#include "mednafen/state.h"
#define private public
#include "mednafen/hw_cpu/v810/v810_cpu.cpp"

typedef v810_timestamp_t T;
static uint8_t mem[65536], base[65536];
static V810 cpu;

static uint8 MDFN_FASTCALL r8(T &, uint32 a) { return mem[a & 0xFFFF]; }
static uint16 MDFN_FASTCALL r16(T &, uint32 a) { return *(uint16_t *)(mem + (a & 0xFFFE)); }
static uint32 MDFN_FASTCALL r32(T &, uint32 a) { return *(uint32_t *)(mem + (a & 0xFFFC)); }
static void MDFN_FASTCALL w8(T &, uint32 a, uint8 v) { mem[a & 0xFFFF] = v; }
static void MDFN_FASTCALL w16(T &, uint32 a, uint16 v) { *(uint16_t *)(mem + (a & 0xFFFE)) = v; }
static void MDFN_FASTCALL w32(T &, uint32 a, uint32 v) { *(uint32_t *)(mem + (a & 0xFFFC)) = v; }
static int32 MDFN_FASTCALL event(const T now) { if (!cpu.in_bstr) cpu.Exit(); return now + 1; }
extern "C" int MDFNSS_StateAction(void *, int, int, SFORMAT *, const char *, bool) { return 1; }

static uint32_t hash(const uint32_t *w, int n, uint32_t h) { while (n--) h = (h ^ *w++) * 16777619u; return h; }

int main() {
  cpu.Init(V810_EMU_MODE_ACCURATE, true);
  cpu.SetMemReadHandlers(r8, r16, r32); cpu.SetMemWriteHandlers(w8, w16, w32);
  cpu.SetIOReadHandlers(r8, r16, r32); cpu.SetIOWriteHandlers(w8, w16, w32);
  for (int i = 0; i < 256; i++) { cpu.SetMemReadBus32(i, true); cpu.SetMemWriteBus32(i, true); }
  if (fread(base, 1, sizeof base, stdin) != sizeof base) return 1;
  uint32_t c[35], out[36];
  while (fread(c, 4, 35, stdin) == 35) {
    memcpy(mem, base, sizeof mem);
    memcpy(mem + (c[32] & 0xFFFF), &c[34], 4);
    cpu.Reset();
    cpu.v810_timestamp = 0;
    memcpy(cpu.P_REG, c, 128);
    cpu.S_REG[PSW] = c[33];
    cpu.SetPC(c[32]);
    cpu.next_event_ts = 1;
    cpu.Run(event);
    memcpy(out, cpu.P_REG, 128);
    out[32] = cpu.GetPC(); out[33] = cpu.S_REG[PSW]; out[34] = cpu.S_REG[ECR]; out[35] = cpu.S_REG[EIPC];
    uint32_t h = hash((uint32_t *)mem, 16384, hash(out + 1, 35, 2166136261u));
    fwrite(&h, 4, 1, stdout);
  }
}
