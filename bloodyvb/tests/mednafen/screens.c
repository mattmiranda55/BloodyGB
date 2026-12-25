// screens <libretro core.so> <game> <out> <frames> <every>: run a game and write every n-th picture,
// both eyes side by side, one byte of red per dot.
#include <dlfcn.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "libretro.h"

static const uint8_t *picture; static unsigned width, height; static size_t pitch;
static void video(const void *d, unsigned w, unsigned h, size_t p) { if (d) { picture = d; width = w; height = h; pitch = p; } }
static void sample(int16_t l, int16_t r) { (void)l; (void)r; }
static size_t samples(const int16_t *d, size_t n) { (void)d; return n; }
static void poll(void) {}
static int16_t input(unsigned p, unsigned d, unsigned i, unsigned id) { (void)p; (void)d; (void)i; (void)id; return 0; }
static void quiet(enum retro_log_level l, const char *f, ...) { (void)l; (void)f; }
static bool environment(unsigned what, void *d) {
  static const char *const settings[][2] = { { "vb_color_mode", "black & red" }, { "vb_3dmode", "side-by-side" }, { "vb_cpu_emulation", "accurate" }, { "vb_anaglyph_preset", "disabled" }, { "vb_sidebyside_separation", "0" } };
  if (what == RETRO_ENVIRONMENT_GET_VARIABLE) {
    struct retro_variable *v = d; v->value = NULL;
    for (int i = 0; i < 5; i++) if (!strcmp(v->key, settings[i][0])) v->value = settings[i][1];
    return v->value != NULL;
  }
  if (what == RETRO_ENVIRONMENT_SET_PIXEL_FORMAT) return *(enum retro_pixel_format *)d == RETRO_PIXEL_FORMAT_XRGB8888;
  if (what == RETRO_ENVIRONMENT_GET_LOG_INTERFACE) { ((struct retro_log_callback *)d)->log = quiet; return true; }
  return false;
}
#define GET(f) __typeof__(f) *p_##f = dlsym(core, #f)
int main(int n, char **v) {
  void *core = n > 5 ? dlopen(v[1], RTLD_NOW) : NULL;
  if (!core) { fprintf(stderr, "%s\n", n > 5 ? dlerror() : "usage: screens core.so game out frames every"); return 1; }
  GET(retro_set_environment); GET(retro_set_video_refresh); GET(retro_set_audio_sample); GET(retro_set_audio_sample_batch);
  GET(retro_set_input_poll); GET(retro_set_input_state); GET(retro_init); GET(retro_load_game); GET(retro_run);
  p_retro_set_environment(environment); p_retro_set_video_refresh(video); p_retro_set_audio_sample(sample);
  p_retro_set_audio_sample_batch(samples); p_retro_set_input_poll(poll); p_retro_set_input_state(input); p_retro_init();
  FILE *f = fopen(v[2], "rb"), *out = fopen(v[3], "wb");
  if (!f || !out) { perror("open"); return 1; }
  fseek(f, 0, SEEK_END); size_t size = ftell(f); rewind(f);
  void *rom = malloc(size); if (fread(rom, 1, size, f) != size) return 1;
  struct retro_game_info game = { v[2], rom, size, NULL };
  if (!p_retro_load_game(&game)) { fprintf(stderr, "can't load %s\n", v[2]); return 1; }
  for (int i = 1, frames = atoi(v[4]), every = atoi(v[5]); i <= frames; i++) {
    p_retro_run();
    if (i % every == 0) for (unsigned y = 0; y < height; y++) for (unsigned x = 0; x < width; x++) fputc(((const uint32_t *)(picture + y * pitch))[x] >> 16 & 255, out);
  }
  return fclose(out);
}
