#import <React/RCTViewManager.h>
#import <UIKit/UIKit.h>
#import "RNLiquidRefraction.h"
#include <vector>

@interface RNLiquidGlassView : UIView
@property(nonatomic, copy) NSString *tabLensState;
@property(nonatomic, strong) UIColor *tabAccent;
@property(nonatomic, strong) UIColor *tabNeutral;
@property(nonatomic, assign) BOOL dark;
@property(nonatomic, assign) BOOL interactive;
@property(nonatomic, assign) BOOL clear;
@property(nonatomic, assign) CGFloat glassRadius;
@property(nonatomic, strong) UIVisualEffectView *backdrop;
@end
@implementation RNLiquidGlassView {
  __weak UIView *_ink;
  CADisplayLink *_lensClock;
  CFTimeInterval _lensUntil;
  CALayer *_hiddenMask;
  __weak UIView *_material;
  CAShapeLayer *_materialMask;
  CAGradientLayer *_caustic;
  CAShapeLayer *_causticPath;
  __weak UIView *_capsule;
  CAShapeLayer *_capsuleMask;
  CAShapeLayer *_outline;
  CALayer *_refracted;
  int _slowFrames;
  CGRect _lastBox;
  CFTimeInterval _refreshArtworkUntil;
  int _sourceWidth;
  std::vector<uint8_t> _source;
  std::vector<uint8_t> _selected;
}
- (instancetype)initWithFrame:(CGRect)frame {
  if ((self = [super initWithFrame:frame])) {
    self.userInteractionEnabled = NO;
    self.backdrop = [[UIVisualEffectView alloc] initWithEffect:nil];
    self.backdrop.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.backdrop.clipsToBounds = YES;
    self.backdrop.layer.cornerCurve = kCACornerCurveContinuous;
    [self addSubview:self.backdrop];
    [self updateMaterial];
  }
  return self;
}
// The tab's native glass remains behind the text. During a transition only,
// composite the transparent tab artwork with a local displacement at the rim.
// Never sample the app window or the page underneath the bar.
- (void)setTabLensState:(NSString *)value {
  if ([_tabLensState isEqualToString:value]) return;
  BOOL initial = !_tabLensState.length;
  _tabLensState = [value copy];
  if (!value.length) {
    [self stopLens];
    return;
  }
  if (initial && ![value hasPrefix:@"drag"]) return;
  [self startLens];
}

- (void)startLens {
  if (!self.window || UIAccessibilityIsReduceTransparencyEnabled() || UIAccessibilityIsReduceMotionEnabled()) return;
  const CFTimeInterval now = CACurrentMediaTime();
  _lensUntil = now + .71;
  _refreshArtworkUntil = now + .12;
  _sourceWidth = 0;
  if (_lensClock) return;
  _lensClock = [CADisplayLink displayLinkWithTarget:self selector:@selector(drawLens:)];
  const float fps = self.window.screen.maximumFramesPerSecond;
  if (@available(iOS 15.0, *)) {
    _lensClock.preferredFrameRateRange = CAFrameRateRangeMake(MIN(60.f, fps), fps, fps);
  }
  [_lensClock addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
}

- (void)didMoveToWindow {
  [super didMoveToWindow];
  if (!self.window) [self stopLens];
}

- (void)stopLens {
  [_lensClock invalidate];
  _lensClock = nil;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  if (_ink.layer.mask == _hiddenMask) _ink.layer.mask = nil;
  if (_material.layer.mask == _materialMask) _material.layer.mask = nil;
  [_caustic removeFromSuperlayer];
  _caustic = nil;
  _causticPath = nil;
  _materialMask = nil;
  _material = nil;
  if (_capsule.layer.mask == _capsuleMask) _capsule.layer.mask = nil;
  [_outline removeFromSuperlayer];
  _outline = nil;
  _capsule = nil;
  _capsuleMask = nil;
  [_refracted removeFromSuperlayer];
  [CATransaction commit];
  _ink = nil;
  _refracted = nil;
  _hiddenMask = nil;
  _slowFrames = 0;
}

- (UIView *)tabArtwork {
  // Fabric may insert an interop host around RNLiquidGlassView. Only inspect
  // direct siblings on the way up to the explicitly marked tab track.
  UIView *parent = self.superview;
  for (int depth = 0; parent && depth < 6; ++depth, parent = parent.superview) {
    if (![parent.accessibilityIdentifier isEqual:@"liquid-tab-track"]) continue;
    for (UIView *sibling in parent.subviews) {
      if ([sibling.accessibilityIdentifier isEqual:@"liquid-tab-ink"]) return sibling;
    }
    break;
  }
  return nil;
}

// Undo the unequal X/Y animation scales for the cap radius only.
// The silhouette and the sampling boundary then follow the same circle.
- (void)roundCapsule:(CGRect)box {
  if (!_capsule) {
    for (UIView *view = self.superview; view; view = view.superview) {
      if ([view.accessibilityIdentifier isEqual:@"liquid-tab-track"]) break;
      if ([view.accessibilityIdentifier isEqual:@"liquid-tab-indicator"]) {
        _capsule = view;
        break;
      }
    }
  }
  CALayer *layer = _capsule.layer;
  if (!layer || (layer.mask && layer.mask != _capsuleMask) || CGRectIsEmpty(box)) return;
  if (!_capsuleMask) {
    _capsuleMask = [CAShapeLayer layer];
    _outline = [CAShapeLayer layer];
    _outline.fillColor = UIColor.clearColor.CGColor;
    _outline.strokeColor = [UIColor colorWithWhite:1 alpha:.42].CGColor;
    _outline.lineWidth = .7;
    [layer addSublayer:_outline];
  }
  CGRect bounds = layer.bounds;
  UIBezierPath *path = [UIBezierPath bezierPathWithRoundedRect:(CGRect){CGPointZero, box.size}
                                                 cornerRadius:box.size.height / 2];
  [path applyTransform:CGAffineTransformMakeScale(bounds.size.width / box.size.width,
                                                bounds.size.height / box.size.height)];
  _capsuleMask.frame = bounds;
  _capsuleMask.path = path.CGPath;
  layer.mask = _capsuleMask;
  _outline.frame = bounds;
  _outline.path = path.CGPath;
}

// Narrow the frosted base under the lifted lens. This exposes the actual
// moving backdrop to clear glass without capturing the page in a bitmap.
- (void)shapeMaterial:(UIView *)ink lens:(CGRect)box {
  if (!_material) {
    for (UIView *view in ink.superview.superview.subviews) {
      if ([view.accessibilityIdentifier isEqual:@"liquid-tab-material"]) {
        _material = view;
        break;
      }
    }
  }
  UIView *base = _material;
  if (!base || CGRectIsEmpty(base.bounds) || (base.layer.mask && base.layer.mask != _materialMask)) return;
  CGRect lens = [ink convertRect:box toView:base];
  CGFloat h = CGRectGetHeight(base.bounds);
  const CGFloat radius = CGRectGetHeight(lens) / 2;
  const CGFloat lift = MAX(0, radius - h / 2);
  if (lift < .1) {
    if (_materialMask) base.layer.mask = nil;
    _caustic.hidden = YES;
    return;
  }
  // Where the two circular caps cross the top and bottom of the base,
  // the image of the bar edge curves inwards and fades into the caps.
  const CGFloat mid = CGRectGetMidX(lens);
  const CGFloat span = MAX(0, CGRectGetWidth(lens) / 2 - radius);
  const CGFloat reach = span + sqrt(MAX(0, radius * radius - h * h / 4));
  const CGFloat inset = MIN(6.5, lift * .64);
  UIBezierPath *path = [UIBezierPath bezierPathWithRect:base.bounds];
  UIBezierPath *arcs = [UIBezierPath bezierPath];
  for (int side = 0; side < 2; ++side) {
    const CGFloat edge = side ? h : 0;
    const CGFloat y = side ? h - inset : inset;
    UIBezierPath *arc = [UIBezierPath bezierPath];
    [arc moveToPoint:CGPointMake(mid - reach, edge)];
    [arc addCurveToPoint:CGPointMake(mid, y)
           controlPoint1:CGPointMake(mid - reach * .85, y)
           controlPoint2:CGPointMake(mid - reach * .48, y)];
    [arc addCurveToPoint:CGPointMake(mid + reach, edge)
           controlPoint1:CGPointMake(mid + reach * .48, y)
           controlPoint2:CGPointMake(mid + reach * .85, y)];
    [arcs appendPath:arc];
    [arc closePath];
    [path appendPath:arc];
  }
  if (!_caustic) {
    _caustic = [CAGradientLayer layer];
    _causticPath = [CAShapeLayer layer];
    _causticPath.fillColor = UIColor.clearColor.CGColor;
    _causticPath.strokeColor = UIColor.whiteColor.CGColor;
    _causticPath.lineWidth = .65;
    _causticPath.contentsScale = self.window.screen.scale;
    _caustic.mask = _causticPath;
    UIColor *clear = [UIColor colorWithWhite:1 alpha:0];
    UIColor *peak = [UIColor colorWithWhite:1 alpha:.64];
    UIColor *soft = [UIColor colorWithWhite:1 alpha:.20];
    _caustic.colors = @[(id)clear.CGColor, (id)peak.CGColor, (id)soft.CGColor,
                        (id)peak.CGColor, (id)clear.CGColor];
    [base.superview.layer insertSublayer:_caustic above:base.layer];
  }
  _caustic.hidden = NO;
  _caustic.frame = base.frame;
  _caustic.opacity = MIN(1, lift / 9);
  _caustic.startPoint = CGPointMake((mid - reach) / base.bounds.size.width, .5);
  _caustic.endPoint = CGPointMake((mid + reach) / base.bounds.size.width, .5);
  _causticPath.frame = base.bounds;
  _causticPath.path = arcs.CGPath;
  if (!_materialMask) {
    _materialMask = [CAShapeLayer layer];
    _materialMask.fillRule = kCAFillRuleEvenOdd;
  }
  _materialMask.frame = base.bounds;
  _materialMask.path = path.CGPath;
  base.layer.mask = _materialMask;
}

// Split the transparent artwork once per capture. Keep alpha coverage at glyph
// edges, and leave unrelated colours (badges and focus rings) alone.
- (void)prepareTabColours {
  _selected = _source;
  CGFloat r, g, b, a;
  if (![self.tabAccent getRed:&r green:&g blue:&b alpha:&a]) return;
  const float accent[] = {float(b), float(g), float(r)};
  if (![self.tabNeutral getRed:&r green:&g blue:&b alpha:&a]) return;
  const float neutral[] = {float(b), float(g), float(r)};
  for (size_t i = 0; i < _source.size(); i += 4) {
    const int alpha = _source[i + 3];
    if (!alpha) continue;
    bool matchesAccent = true, matchesNeutral = true;
    for (int c = 0; c < 3; ++c) {
      matchesAccent &= std::abs(_source[i + c] - accent[c] * alpha) < 3;
      matchesNeutral &= std::abs(_source[i + c] - neutral[c] * alpha) < 3;
    }
    if (!matchesAccent && !matchesNeutral) continue;
    for (int c = 0; c < 3; ++c) {
      _source[i + c] = uint8_t(neutral[c] * alpha + .5f);
      _selected[i + c] = uint8_t(accent[c] * alpha + .5f);
    }
  }
}

- (void)drawLens:(CADisplayLink *)clock {
  CFTimeInterval start = CACurrentMediaTime();
  if ((![_tabLensState hasPrefix:@"drag"] && start >= _lensUntil) ||
      !self.window || UIApplication.sharedApplication.applicationState == UIApplicationStateBackground ||
      UIAccessibilityIsReduceMotionEnabled() || UIAccessibilityIsReduceTransparencyEnabled()) {
    [self stopLens];
    return;
  }
  UIView *ink = _ink ?: [self tabArtwork];
  if (!ink || ink.window != self.window || (ink.layer.mask && ink.layer.mask != _hiddenMask)) {
    [self stopLens];
    return;
  }
  const CGFloat scale = self.window.screen.scale;
  const int width = (int)lround(ink.bounds.size.width * scale);
  const int height = (int)lround(ink.bounds.size.height * scale);
  if (width < 2 || height < 2 || width * (double)height > 900000 || CGRectIsEmpty(self.bounds)) {
    [self stopLens];
    return;
  }
  // Both layers share the tab track. Use the current animated bounds, including stretch.
  CALayer *lensLayer = self.layer.presentationLayer;
  CALayer *inkLayer = ink.layer.presentationLayer;
  CGRect box = lensLayer && inkLayer
      ? [lensLayer convertRect:lensLayer.bounds toLayer:inkLayer]
      : [self convertRect:self.bounds toView:ink];
  if (!CGRectIntersectsRect(box, ink.bounds)) {
    [self stopLens];
    return;
  }

  // With the finger stationary avoid redrawing unchanged pixels on every tick.
  const bool repaint = _sourceWidth != width || _source.size() != (size_t)width * height * 4 ||
                       start < _refreshArtworkUntil;
  if (!repaint && CGRectEqualToRect(_lastBox, box)) return;
  _lastBox = box;
  const size_t bytes = (size_t)width * height * 4;
  CGColorSpaceRef rgb = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef ctx = CGBitmapContextCreate(NULL, width, height, 8, width * 4, rgb,
      (CGBitmapInfo)kCGBitmapByteOrder32Little | (CGBitmapInfo)kCGImageAlphaPremultipliedFirst);
  CGColorSpaceRelease(rgb);
  if (!ctx) { [self stopLens]; return; }
  CGContextTranslateCTM(ctx, 0, height);
  CGContextScaleCTM(ctx, scale, -scale);
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  [self roundCapsule:box];
  [self shapeMaterial:ink lens:box];
  uint8_t *pixels = (uint8_t *)CGBitmapContextGetData(ctx);
  if (repaint) {
    ink.layer.mask = nil;
    [ink.layer renderInContext:ctx];
    _source.resize(bytes);
    _sourceWidth = width;
    memcpy(_source.data(), pixels, bytes);
    [self prepareTabColours];
  }
  memcpy(pixels, _source.data(), bytes);
  RNLiquidRefraction::refract(pixels, _source.data(), width, height,
      CGRectGetMidX(box) * scale, CGRectGetMidY(box) * scale,
      box.size.width * scale * .5, box.size.height * scale * .5, scale, _selected.data());
  CGImageRef frame = CGBitmapContextCreateImage(ctx);
  CGContextRelease(ctx);
  if (frame) {
    if (!_refracted) {
      _ink = ink;
      _hiddenMask = [CALayer layer];
      _refracted = [CALayer layer];
      [ink.superview.layer addSublayer:_refracted];
    }
    _refracted.frame = ink.frame;
    _refracted.contentsScale = scale;
    _refracted.contents = (__bridge id)frame;
    // Mask only the painted pixels, preserving the actual accessible press targets.
    ink.layer.mask = _hiddenMask;
    CGImageRelease(frame);
  }
  [CATransaction commit];
  const CFTimeInterval elapsed = CACurrentMediaTime() - start;
  _slowFrames = elapsed > .008 ? _slowFrames + 1 : 0;
  if (!frame || _slowFrames >= 3) {
    [self stopLens];
  }
}

- (void)layoutSubviews {
  [super layoutSubviews];
  self.backdrop.frame = self.bounds;
  [self updateCornerGeometry];
}
- (void)setDark:(BOOL)dark {
  if (_dark == dark) return;
  _dark = dark;
  [self updateMaterial];
}
- (void)setInteractive:(BOOL)interactive {
  if (_interactive == interactive) return;
  _interactive = interactive;
  [self updateMaterial];
}
- (void)setClear:(BOOL)clear {
  if (_clear == clear) return;
  _clear = clear;
  [self updateMaterial];
}
- (void)setGlassRadius:(CGFloat)glassRadius {
  if (_glassRadius == glassRadius) return;
  _glassRadius = glassRadius;
  [self updateCornerGeometry];
}
- (void)updateCornerGeometry {
  CGFloat maxRadius = MIN(CGRectGetWidth(self.bounds), CGRectGetHeight(self.bounds)) * 0.5;
  CGFloat resolved = self.glassRadius > 0 ? MIN(self.glassRadius, maxRadius > 0 ? maxRadius : self.glassRadius) : 0;
  self.backdrop.layer.cornerRadius = resolved;
}
- (void)updateMaterial {
  if (UIAccessibilityIsReduceTransparencyEnabled()) {
    self.backdrop.effect = nil;
    self.backgroundColor = self.dark ? [UIColor colorWithRed:.153 green:.231 blue:.188 alpha:1] : [UIColor colorWithRed:.894 green:.933 blue:.906 alpha:1];
    return;
  }

  self.backgroundColor = UIColor.clearColor;
  if (@available(iOS 26.0, *)) {
    UIGlassEffectStyle style = self.clear ? UIGlassEffectStyleClear : UIGlassEffectStyleRegular;
    UIGlassEffect *glass = [UIGlassEffect effectWithStyle:style];
    glass.interactive = self.interactive;
    self.backdrop.effect = glass;
  } else {
    UIBlurEffectStyle fallbackStyle = self.clear
      ? (self.dark ? UIBlurEffectStyleSystemThinMaterialDark : UIBlurEffectStyleSystemThinMaterialLight)
      : (self.dark ? UIBlurEffectStyleSystemUltraThinMaterialDark : UIBlurEffectStyleSystemUltraThinMaterialLight);
    self.backdrop.effect = [UIBlurEffect effectWithStyle:fallbackStyle];
  }
}
@end
@interface RNLiquidGlassViewManager : RCTViewManager
@end
@implementation RNLiquidGlassViewManager
RCT_EXPORT_MODULE(RNLiquidGlassView)
RCT_EXPORT_VIEW_PROPERTY(tabLensState, NSString)
RCT_EXPORT_VIEW_PROPERTY(tabAccent, UIColor)
RCT_EXPORT_VIEW_PROPERTY(tabNeutral, UIColor)
RCT_EXPORT_VIEW_PROPERTY(dark, BOOL)
RCT_EXPORT_VIEW_PROPERTY(interactive, BOOL)
RCT_EXPORT_VIEW_PROPERTY(clear, BOOL)
RCT_EXPORT_VIEW_PROPERTY(glassRadius, CGFloat)
+ (BOOL)requiresMainQueueSetup { return YES; }
- (UIView *)view { return [[RNLiquidGlassView alloc] initWithFrame:CGRectZero]; }
@end
