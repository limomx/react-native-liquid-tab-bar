package com.limomx.liquidtabbar

import android.content.Context
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import kotlin.math.abs
import kotlin.math.min

@RequiresApi(33)
class RNLiquidTabLensManager : SimpleViewManager<RNLiquidTabLens>() {
  override fun getName() = "RNLiquidTabLens"

  override fun createViewInstance(context: ThemedReactContext) = RNLiquidTabLens(context)

  @ReactProp(name = "tabAccent", customType = "Color")
  fun setAccent(view: RNLiquidTabLens, color: Int) = view.setInkColor("accent", color)

  @ReactProp(name = "tabNeutral", customType = "Color")
  fun setNeutral(view: RNLiquidTabLens, color: Int) = view.setInkColor("neutral", color)
}

// This view sits inside the animated capsule. Sample its actual native transform
// just before drawing, including spring frames that never cross the JS bridge.
@RequiresApi(33)
class RNLiquidTabLens(context: Context) : View(context), ViewTreeObserver.OnPreDrawListener {
  private val box = RectF()
  private val previous = RectF()
  private val density = resources.displayMetrics.density
  private var ink: View? = null
  private var material: View? = null
  private var inkEffect: RuntimeShader? = null
  private var rimEffect: RuntimeShader? = null

  init {
    try {
      inkEffect = RuntimeShader(INK_SHADER).apply { setFloatUniform("density", density) }
      rimEffect = RuntimeShader(RIM_SHADER).apply { setFloatUniform("density", density) }
    } catch (error: IllegalArgumentException) {
      Log.w("RNLiquidTabLens", "Using static tab artwork", error)
      inkEffect = null
    }
  }

  fun setInkColor(name: String, color: Int) {
    inkEffect?.setColorUniform(name, color)
    previous.setEmpty()
    invalidate()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (inkEffect != null && isHardwareAccelerated) {
      viewTreeObserver.addOnPreDrawListener(this)
    }
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnPreDrawListener(this)
    clearEffects()
    super.onDetachedFromWindow()
  }

  private fun clearEffects() {
    ink?.setRenderEffect(null)
    material?.setRenderEffect(null)
    ink = null
    material = null
    previous.setEmpty()
  }

  override fun onPreDraw(): Boolean {
    val capsule = parent as? View ?: return true
    val track = capsule.parent as? ViewGroup ?: return true
    if (track.tag != "liquid-tab-track" || !isShown || capsule.width == 0 || capsule.height == 0) {
      clearEffects()
      return true
    }
    val resting = abs(capsule.scaleX - 1f) < .0001f && abs(capsule.scaleY - 1f) < .0001f
    if (resting) {
      if (ink != null) clearEffects()
      return true
    }
    val artwork = ink ?: track.findViewWithTag<View>("liquid-tab-ink") ?: return true
    val surface = track.parent as? ViewGroup ?: return true
    box.set(0f, 0f, capsule.width.toFloat(), capsule.height.toFloat())
    capsule.matrix.mapRect(box)
    box.offset(capsule.left.toFloat(), capsule.top.toFloat())
    if (box == previous && ink === artwork) return true
    previous.set(box)
    ink = artwork
    val base = material ?: surface.findViewWithTag<View>("liquid-tab-material")
    // React Native transforms the 29 dp corners with the whole capsule.
    // Keep the colour boundary on that same ellipse while it stretches.
    val radius = min(29f * density, min(capsule.width, capsule.height) / 2f)
    val rx = radius * capsule.scaleX
    val ry = radius * capsule.scaleY

    // Only the transparent artwork is refracted. Its hit targets stay in place.
    inkEffect?.let { shader ->
      shader.setFloatUniform("corner", rx, ry)
      shader.setFloatUniform("lens", box.centerX() - artwork.left, box.centerY() - artwork.top,
        box.width() / 2f, box.height() / 2f)
      artwork.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "source"))
    }
    if (base != null && box.height() > base.height && base.height > 0) {
      material = base
      rimEffect?.let { shader ->
        shader.setFloatUniform("corner", rx, ry)
        shader.setFloatUniform("shape", box.centerX() + track.left - base.left,
          box.width() / 2f, box.height() / 2f, base.height / 2f)
        base.setRenderEffect(RenderEffect.createRuntimeShaderEffect(shader, "source"))
      }
    } else if (material != null) {
      material?.setRenderEffect(null)
      material = null
    }
    return true
  }
}

// Same local displacement as RNLiquidRefraction.h. Remap only the two tab
// colours so badges, disabled icons and antialiased edges retain their alpha.
private const val INK_SHADER = """
uniform shader source;
uniform float2 corner;
uniform float4 lens;
uniform float density;
layout(color) uniform half4 accent;
layout(color) uniform half4 neutral;

half4 main(float2 p) {
  float2 q = p - lens.xy;
  float radius = min(corner.x, corner.y);
  float2 axis = max(lens.zw - corner, float2(0.0));
  float2 delta = q - clamp(q, -axis, axis);
  float r = length(delta / corner) * radius;
  float bevel = min(14.0 * density, 0.48 * radius);
  float2 samplePoint = p;
  if (r < radius && r > radius - bevel) {
    float t = (radius - r) / bevel;
    float edge = min(1.0, t / 0.42);
    float wave = edge * (2.0 - edge) * (1.0 - smoothstep(0.0, 1.0, t));
    float shoulder = min(1.0, abs(delta.x) / (0.45 * r));
    samplePoint -= delta * (0.42 * bevel * wave * shoulder / r);
  }
  half4 pixel = source.eval(samplePoint);
  half3 a = accent.rgb * pixel.a;
  half3 b = neutral.rgb * pixel.a;
  if (min(distance(pixel.rgb, a), distance(pixel.rgb, b)) < 0.023) {
    pixel.rgb = mix(b, a, 1.0 - smoothstep(radius - 0.5, radius + 0.5, r));
  }
  return pixel;
}
"""

// Pull the frosted surface inward under the raised lens, fading both ends.
private const val RIM_SHADER = """
uniform shader source;
uniform float2 corner;
uniform float4 shape;
uniform float density;
half4 main(float2 p) {
  float h = shape.w;
  float lift = max(0.0, shape.z - h);
  float offset = max(0.0, 1.0 - lift / corner.y);
  float reach = shape.y - corner.x + corner.x * sqrt(max(0.0, 1.0 - offset * offset));
  float t = abs(p.x - shape.x) / max(reach, 1.0);
  half4 pixel = source.eval(p);
  if (t >= 1.0 || lift <= 0.0) return pixel;
  float inset = min(6.5 * density, lift * 0.64) * (1.0 - t * t * t * t);
  float depth = h - abs(p.y - h) - inset;
  float fade = (1.0 - smoothstep(0.55, 1.0, t)) * min(1.0, lift / (9.0 * density));
  float glow = (0.2 + 0.44 * smoothstep(0.0, 0.55, t)) * fade;
  float edge = glow * (1.0 - smoothstep(0.0, 0.8 * density, abs(depth)));
  return mix(pixel * smoothstep(-0.5, 0.5, depth), half4(1.0), edge);
}
"""
