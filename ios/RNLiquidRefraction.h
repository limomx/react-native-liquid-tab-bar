#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>

// Local coordinates relative to the moving capsule, in screen pixels.
// Outside the inner bevel return exactly zero, including the entire flat centre.
namespace RNLiquidRefraction {
struct Shift { float x, y; };
inline Shift displacement(float x, float y, float halfWidth, float halfHeight, float bevel) {
  const float radius = std::min(halfWidth, halfHeight);
  const float dx = x - std::clamp(x, radius - halfWidth, halfWidth - radius);
  const float dy = y - std::clamp(y, radius - halfHeight, halfHeight - radius);
  const float r2 = dx * dx + dy * dy;
  const float inner = radius - bevel;
  if (r2 <= inner * inner || r2 >= radius * radius) return {0, 0};
  const float r = std::sqrt(r2);
  const float t = (radius - r) / bevel;
  // A broad shoulder magnifies the edge without folding strokes back on
  // themselves. The sample joins the flat centre with zero slope.
  const float edge = std::min(1.f, t / .42f);
  const float wave = edge * (2.f - edge) * (1.f - t * t * (3.f - 2.f * t));
  // The short top/bottom margins run close to the baseline. Keep the
  // straight middle of the capsule optically flat over the centred label.
  const float shoulder = std::min(1.f, std::abs(dx) / (0.45f * r));
  const float gain = -0.42f * bevel * wave * shoulder / r;
  return {dx * gain, dy * gain};
}

inline void refract(uint8_t *out, const uint8_t *src, int width, int height,
                    float cx, float cy, float hw, float hh, float scale,
                    const uint8_t *selected = nullptr) {
  const float bevel = std::min(14.f * scale, 0.48f * std::min(hw, hh));
  const int xEnd = std::min(width, int(std::ceil(cx + hw)));
  const int yEnd = std::min(height, int(std::ceil(cy + hh)));
  // Outside the lens the destination already contains the resting artwork.
  const float radius = std::min(hw, hh);
  const uint8_t *inside = selected ? selected : src;
  for (int y = std::max(0, int(cy - hh)); y < yEnd; ++y) {
    for (int x = std::max(0, int(cx - hw)); x < xEnd; ++x) {
      const float px = x + .5f - cx, py = y + .5f - cy;
      const float dx = std::max(0.f, std::abs(px) - hw + radius);
      const float dy = std::max(0.f, std::abs(py) - hh + radius);
      if (dx * dx + dy * dy >= radius * radius) continue;
      auto *target = out + (y * width + x) * 4;
      const auto d = displacement(px, py, hw, hh, bevel);
      if (d.x == 0 && d.y == 0) {
        if (selected) std::copy_n(inside + (target - out), 4, target);
        continue;
      }
      const float u = x + d.x, v = y + d.y;
      if (u < 0 || v < 0 || u >= width - 1 || v >= height - 1) continue;
      const int i = int(u), j = int(v);
      const float a = u - i, b = v - j;
      const uint8_t *top = inside + (j * width + i) * 4;
      const uint8_t *bottom = top + width * 4;
      for (int channel = 0; channel < 4; ++channel) {
        const float t = top[channel] * (1 - a) + top[channel + 4] * a;
        const float s = bottom[channel] * (1 - a) + bottom[channel + 4] * a;
        target[channel] = uint8_t(t * (1 - b) + s * b + .5f);
      }
    }
  }
}
}
