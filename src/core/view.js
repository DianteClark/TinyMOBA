// Canvas sizing for phones: the backing store follows devicePixelRatio
// (capped for speed) and one art pixel maps to `scale` CSS pixels so that a
// fixed number of tiles fits the screen height. Safe-area insets are read
// from CSS env() so HUD and controls avoid the notch and home indicator.

export const View = {
  canvas: null,
  g: null,
  dpr: 1,
  cssW: 0,
  cssH: 0,
  scale: 2,       // CSS px per art px
  px: 2,          // device px per art px
  safe: { l: 0, r: 0, t: 0, b: 0 },
  onResize: [],
};

const TILES_TALL = +(new URLSearchParams(location.search).get('tiles') || 12.5);

export function initView(canvas) {
  View.canvas = canvas;
  View.g = canvas.getContext('2d', { alpha: false });
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;' +
    'padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);' +
    'padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);';
  document.body.appendChild(probe);
  const read = () => {
    const cs = getComputedStyle(probe);
    View.safe = {
      l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0,
      t: parseFloat(cs.paddingTop) || 0, b: parseFloat(cs.paddingBottom) || 0,
    };
  };
  const resize = () => {
    read();
    const w = window.innerWidth, h = window.innerHeight;
    View.cssW = w;
    View.cssH = h;
    View.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * View.dpr);
    canvas.height = Math.round(h * View.dpr);
    View.scale = Math.max(1.4, h / (TILES_TALL * 16));
    View.px = View.scale * View.dpr;
    View.g.imageSmoothingEnabled = false;
    for (const f of View.onResize) f();
  };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  resize();
}

// Width/height of the view in art pixels.
export function viewArt() {
  return { w: View.cssW / View.scale, h: View.cssH / View.scale };
}
