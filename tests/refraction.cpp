#include "../ios/RNLiquidRefraction.h"
#include <cassert>
#include <vector>
int main() {
  using namespace RNLiquidRefraction;
  for (int direction : {-1, 1}) {
    const auto edge = displacement(direction * 55, 0, 60, 28, 10);
    assert(direction * edge.x < -2 && edge.y == 0);
    assert(displacement(direction * 61, 0, 60, 28, 10).x == 0);
    for (int y = -25; y <= 25; y++) {
      auto center = displacement(direction * 16, y, 60, 28, 10);
      assert(center.x == 0 && center.y == 0);
    }
  }
  // A vertical stroke straddling the lens has two colours on the same row.
  std::vector<uint8_t> neutral(160 * 80 * 4, 20);
  std::vector<uint8_t> accent(neutral.size(), 220);
  auto split = neutral;
  refract(split.data(), neutral.data(), 160, 80, 80, 40, 60, 30, 1, accent.data());
  assert(split[(40 * 160 + 19) * 4] == 20);
  assert(split[(40 * 160 + 20) * 4] == 220);
  assert(split[(40 * 160 + 139) * 4] == 220);
  assert(split[(40 * 160 + 140) * 4] == 20);
  assert(split[(12 * 160 + 23) * 4] == 20);
  std::vector<uint8_t> pixels(260 * 120 * 4);
  for (int i = 0; i < int(pixels.size()); ++i) pixels[i] = i % 193;
  for (int x : {-25, 0, 100, 180, 260, 290}) {
    auto frame = pixels;
    refract(frame.data(), pixels.data(), 260, 120, x, 60, 91, 51, 2);
    assert(frame != pixels);
    for (int i = 0; i < int(frame.size()); ++i) {
      const int dx = std::abs(i / 4 % 260 - x);
      if (dx < 35 || dx > 92) assert(frame[i] == pixels[i]);
    }
  }
}
