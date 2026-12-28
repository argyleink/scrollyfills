const supported = typeof window == 'undefined' ? true : "onscrollend" in window;

if (!supported) {
  // Track if any pointer is active
  let touches = 0;
  const countTouches = e => { touches = e.touches.length };

  // Capture, so pages that stop propagation don't hide touches from us
  window.addEventListener('touchstart', e => {
    countTouches(e);
    // A touch ends on the node it started on, even if that node was removed.
    // composedPath, as e.target is only the host for touches in a shadow root.
    const [target] = e.composedPath();
    target.addEventListener('touchend', countTouches, {passive: true});
    target.addEventListener('touchcancel', countTouches, {passive: true});
  }, {capture: true, passive: true});

  // How many scroll and scrollend listeners each node has, as [bubble, capture].
  let observed = new WeakMap();

  // The pending scrollend of each scroller.
  let timeouts = new WeakMap();

  // Every observed node shares this listener and each scroller has one timeout,
  // so a scroll that several nodes hear still ends in a single scrollend.
  function onScroll({target}) {
    // Scripts can dispatch scroll on window. Count that as a document scroll.
    if (target === window)
      target = document;
    clearTimeout(timeouts.get(target));
    timeouts.set(target, setTimeout(() => {
      if (touches) {
        // if pointer(s) are down, wait longer
        setTimeout(onScroll, 100, {target});
      }
      else {
        // Like scroll, scrollend bubbles from the document but not from elements.
        target.dispatchEvent(new Event('scrollend', {bubbles: target === document}));
      }
    }, 100));
  }

  const isCapture = options =>
    !!(options && typeof options == 'object' ? options.capture : options);

  // Forward and observe calls to a native method.
  function observe(proto, method, handler) {
    let native = proto[method];
    proto[method] = function() {
      let args = Array.prototype.slice.apply(arguments, [0]);
      native.apply(this, args);
      args.unshift(native);
      // this is undefined when window.addEventListener is called without "window."
      handler.apply(this || window, args);
    }
  }
  
  function onAddListener(originalFn, type, handler, options) {
    // Polyfill scrollend event on any element for which the developer listens
    // to 'scrollend' explicitly or 'scroll' (so that adding a scrollend listener
    // from within a scroll listener works). A capture listener also hears the
    // scrollers inside its node, so watch those with a capture listener too.
    if (type != 'scroll' && type != 'scrollend')
      return;

    let capture = isCapture(options);
    let listeners = observed.get(this) || [0, 0];
    observed.set(this, listeners);
    if (!listeners[+capture]++)
      originalFn.apply(this, ['scroll', onScroll, {capture, passive: true}]);
  }

  function onRemoveListener(originalFn, type, handler, options) {
    if (type != 'scroll' && type != 'scrollend')
      return;

    let capture = isCapture(options);
    let listeners = observed.get(this);

    // Mismatched addEventListener / removeEventListener
    // TODO: Should we explicitly track added listeners to prevent this?
    if (!listeners || !listeners[+capture])
      return;

    // Once the last listener is gone, remove ours.
    if (!--listeners[+capture])
      originalFn.apply(this, ['scroll', onScroll, capture]);
  }

  observe(Element.prototype, 'addEventListener', onAddListener);
  observe(window, 'addEventListener', onAddListener);
  observe(document, 'addEventListener', onAddListener);
  observe(Element.prototype, 'removeEventListener', onRemoveListener);
  observe(window, 'removeEventListener', onRemoveListener);
  observe(document, 'removeEventListener', onRemoveListener);
  // TODO: Polyfill onscroll, onscrollend as well?
}
