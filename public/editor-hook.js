/**
 * Digicraft Visual Editor Hook
 * digicraft-editor-hook: 16
 *
 * Injected into preview apps. Dormant by default — activates when parent
 * frame sends 'editor:enable' via postMessage. Handles element selection,
 * hover highlights, multi-select (Shift+click, drag a box), drag (reorder
 * inside flex/grid), resize and in-place text editing. Never mutates
 * app DOM or styles except for temporary previews (styles from the parent,
 * text the user typed), which 'editor:clear-preview' undoes.
 *
 * Also takes the project card's snapshot when the parent sends
 * 'snapshot:capture' (see Card Snapshot below).
 *
 * The version line above is read by lib/services/visual-editor-migrate.ts:
 * bump it whenever this file changes so existing projects get the new copy.
 */

(function () {
  "use strict";

  // ─── State ──────────────────────────────────────────────────────────────────
  let active = false;
  let selectedEl = null;
  // Elements selected besides selectedEl (Shift+click, box): a change in the
  // panel applies to all of them.
  let extraSelected = [];
  let marquee = null;
  let marqueeEl = null;
  let suppressClick = false;
  let hoveredEl = null;
  let dragState = null;
  let resizeState = null;
  let handles = [];
  let ghostEl = null;
  let dropIndicatorEl = null;
  let previewStyles = new Map();
  // xpath → { nodes, values }: an element's text nodes and their text before
  // the user edited it, to put back on 'editor:clear-preview'.
  let previewTexts = new Map();
  let editState = null;
  // Origin of the page that turned editing on. Element data (classes, text)
  // only ever goes back there, never to "*".
  let parentOrigin = null;

  const IGNORED_TAGS = new Set([
    "HTML", "BODY", "SCRIPT", "STYLE", "LINK", "META", "HEAD", "NOSCRIPT",
  ]);
  const MIN_ELEMENT_SIZE = 8;
  const HANDLE_SIZE = 8;

  // ─── Utility: XPath ─────────────────────────────────────────────────────────

  function getXPath(el) {
    if (!el || el.nodeType !== 1) return "";
    var parts = [];
    var current = el;
    while (current && current.nodeType === 1) {
      var index = 1;
      var sibling = current.previousElementSibling;
      while (sibling) {
        if (sibling.tagName === current.tagName) index++;
        sibling = sibling.previousElementSibling;
      }
      var tagName = current.tagName.toLowerCase();
      var hasMultiple =
        current.parentElement &&
        Array.from(current.parentElement.children).filter(
          function (c) { return c.tagName === current.tagName; }
        ).length > 1;
      parts.unshift(hasMultiple ? tagName + "[" + index + "]" : tagName);
      current = current.parentElement;
    }
    return "/" + parts.join("/");
  }

  // ─── Utility: Element Data ──────────────────────────────────────────────────

  // ─── Utility: Source Location ───────────────────────────────────────────────
  // Previews compiled with the source loader tag each element with the JSX
  // that wrote it: data-dc-src="app/page.tsx:42:7".

  function getSource(el) {
    var src = el.getAttribute("data-dc-src") || "";
    if (!src) return { src: "", occurrences: 1, shared: false };
    // One line of JSX inside .map() renders many elements, and a component
    // file renders wherever it is used: editing it edits all of them.
    var occurrences = document.querySelectorAll('[data-dc-src="' + src + '"]').length;
    return { src: src, occurrences: occurrences, shared: src.indexOf("components/") === 0 };
  }

  /**
   * The React key of the list item `el` belongs to (data-dc-key, written by
   * the source loader), or null outside a keyed list.
   */
  function itemKey(el) {
    var item = el.closest("[data-dc-key]");
    return item ? item.getAttribute("data-dc-key") : null;
  }

  /** Every copy of `el` (same JSX line), in page order. */
  function copiesOf(el) {
    var src = el.getAttribute("data-dc-src");
    return src ? Array.from(document.querySelectorAll('[data-dc-src="' + src + '"]')) : [el];
  }

  /** The data-dc-src of every tagged ancestor: where on the page `el` sits. */
  function placeOf(el) {
    var out = [];
    for (var n = el.parentElement; n; n = n.parentElement) {
      var src = n.getAttribute("data-dc-src");
      if (src) out.push(src);
    }
    return out.join(" ");
  }

  /**
   * True when the copies are one piece of JSX shown in different places (a
   * logo in the header and in the mobile menu, a small component used
   * twice), not items of a list: no two sit in the same place. The source
   * can't tell them apart, so a change is for all of them.
   */
  function isReused(copies) {
    if (copies.length < 2) return false;
    var seen = {};
    for (var i = 0; i < copies.length; i++) {
      var place = placeOf(copies[i]);
      if (seen[place]) return false;
      seen[place] = true;
    }
    return true;
  }

  /** `el` and, when it is shown in several places, its other copies. */
  function reusedCopiesOf(el) {
    var copies = copiesOf(el);
    return isReused(copies) ? copies : [el];
  }

  /** Visible text with JSX's whitespace rules: runs collapse to one space. */
  function normalizeText(text) {
    return (text || "").replace(/\s+/g, " ").trim();
  }

  /** Text-only elements (no child elements) can be edited in place. */
  function isTextEditable(el) {
    return el.children.length === 0 && normalizeText(el.textContent) !== "";
  }

  function getElementData(el) {
    var computed = window.getComputedStyle(el);
    var rect = el.getBoundingClientRect();
    var source = getSource(el);
    var textEditable = isTextEditable(el);
    var copies = source.occurrences > 1 ? copiesOf(el) : [el];
    var reused = isReused(copies);
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || "",
      classes: Array.from(el.classList),
      xpath: getXPath(el),
      src: source.src,
      occurrences: source.occurrences,
      shared: source.shared,
      key: itemKey(el),
      // The keys of all copies: the editor can only target some of them
      // when each has one. Copies in different places are never targeted.
      copyKeys: source.occurrences > 1 && !reused ? copies.map(itemKey) : [],
      reused: reused,
      // Copies not on screen (a closed menu, a mobile-only header).
      hiddenCopies: reused
        ? copies.filter(function (c) {
            return c !== el && c.getClientRects().length === 0;
          }).length
        : 0,
      textEditable: textEditable,
      text: textEditable ? normalizeText(el.textContent) : "",
      computedStyles: {
        color: computed.color,
        backgroundColor: computed.backgroundColor,
        fontSize: computed.fontSize,
        fontWeight: computed.fontWeight,
        padding: computed.padding,
        paddingTop: computed.paddingTop,
        paddingRight: computed.paddingRight,
        paddingBottom: computed.paddingBottom,
        paddingLeft: computed.paddingLeft,
        margin: computed.margin,
        marginTop: computed.marginTop,
        marginRight: computed.marginRight,
        marginBottom: computed.marginBottom,
        marginLeft: computed.marginLeft,
        width: rect.width + "px",
        height: rect.height + "px",
        borderRadius: computed.borderRadius,
        borderWidth: computed.borderWidth,
        borderColor: computed.borderColor,
        display: computed.display,
        flexDirection: computed.flexDirection,
        gap: computed.gap,
        justifyContent: computed.justifyContent,
        alignItems: computed.alignItems,
        opacity: computed.opacity,
        textAlign: computed.textAlign,
        lineHeight: computed.lineHeight,
        letterSpacing: computed.letterSpacing,
      },
      boundingRect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      },
    };
  }

  // ─── Utility: Resolve XPath ─────────────────────────────────────────────────

  function resolveXPath(xpath) {
    try {
      var result = document.evaluate(
        xpath,
        document,
        null,
        XPathResult.FIRST_ORDERED_NODE_TYPE,
        null
      );
      return result.singleNodeValue;
    } catch (e) {
      return null;
    }
  }

  // ─── Utility: Send to Parent ────────────────────────────────────────────────

  function send(data) {
    if (!parentOrigin) return;
    try {
      window.parent.postMessage(data, parentOrigin);
    } catch (_err) {
      // Opaque ("null") origin: nobody to answer.
    }
  }

  // ─── Utility: Should Ignore ─────────────────────────────────────────────────

  function shouldIgnore(el) {
    if (!el || el.nodeType !== 1) return true;
    if (IGNORED_TAGS.has(el.tagName)) return true;
    var rect = el.getBoundingClientRect();
    if (rect.width < MIN_ELEMENT_SIZE || rect.height < MIN_ELEMENT_SIZE) return true;
    if (el.dataset && el.dataset.editorOverlay) return true;
    return false;
  }

  // ─── Highlight ──────────────────────────────────────────────────────────────

  // Outlines are derived from state, never stacked: an element's own
  // outline is saved the first time the editor touches it and put back as
  // soon as it is neither hovered nor picked, and for every element when
  // editing ends. (Saving "the outline before" on each change kept a hover
  // outline as the original, and it stayed on the page after editing.)
  var OUTLINE_SELECTED = "2px solid #6366f1";
  var OUTLINE_PICKED = "2px dashed #6366f1";
  var OUTLINE_HOVER = "2px solid rgba(99, 102, 241, 0.5)";
  var ownOutline = new Map();

  function paint(el) {
    if (!el) return;
    if (!ownOutline.has(el)) ownOutline.set(el, el.style.outline);
    var outline =
      el === selectedEl ? OUTLINE_SELECTED
        : extraSelected.indexOf(el) !== -1 ? OUTLINE_PICKED
          : el === hoveredEl ? OUTLINE_HOVER
            : null;
    if (outline) {
      el.style.outline = outline;
    } else {
      el.style.outline = ownOutline.get(el);
      ownOutline.delete(el);
    }
  }

  function restoreOutlines() {
    ownOutline.forEach(function (outline, el) {
      el.style.outline = outline;
    });
    ownOutline.clear();
  }

  function setHoverHighlight(el) {
    var previous = hoveredEl;
    hoveredEl = el;
    paint(previous);
    paint(el);
  }

  function selection() {
    return selectedEl ? [selectedEl].concat(extraSelected) : [];
  }

  function setExtraSelection(list) {
    var previous = extraSelected;
    extraSelected = list.filter(function (el) { return el && el !== selectedEl; });
    previous.forEach(paint);
    extraSelected.forEach(paint);
    // Resize and drag act on one element: no handles while several are picked.
    removeHandles();
    if (selectedEl && extraSelected.length === 0) createHandles(selectedEl);
    holdHover();
  }

  function describeSelected(el) {
    return {
      xpath: getXPath(el),
      src: el.getAttribute("data-dc-src") || "",
      key: itemKey(el),
      tag: el.tagName.toLowerCase(),
      id: el.id || "",
      classes: Array.from(el.classList),
      text: normalizeText(el.textContent).slice(0, 40),
    };
  }

  function sendSelection() {
    if (!selectedEl) {
      send({ type: "editor:deselected" });
      return;
    }
    var data = getElementData(selectedEl);
    data.selection = selection().map(describeSelected);
    // Which page of the app the element is on: a change made here can only
    // be checked against this page.
    data.path = location.pathname;
    send({ type: "editor:selected", data: data });
  }

  function setSelectionHighlight(el) {
    var previous = selectedEl;
    removeHandles();
    selectedEl = el;
    paint(previous);
    if (el) {
      paint(el);
      createHandles(el);
    }
    holdHover();
  }

  // ─── Resize Handles ─────────────────────────────────────────────────────────

  function createHandles(el) {
    removeHandles();
    // Hover look: only styles are edited, nothing is moved or resized.
    if (hoverMode) return;
    var rect = el.getBoundingClientRect();
    var positions = [
      { cursor: "nw-resize", x: rect.left, y: rect.top },
      { cursor: "n-resize", x: rect.left + rect.width / 2, y: rect.top },
      { cursor: "ne-resize", x: rect.right, y: rect.top },
      { cursor: "e-resize", x: rect.right, y: rect.top + rect.height / 2 },
      { cursor: "se-resize", x: rect.right, y: rect.bottom },
      { cursor: "s-resize", x: rect.left + rect.width / 2, y: rect.bottom },
      { cursor: "sw-resize", x: rect.left, y: rect.bottom },
      { cursor: "w-resize", x: rect.left, y: rect.top + rect.height / 2 },
    ];
    positions.forEach(function (pos) {
      var h = document.createElement("div");
      h.dataset.editorOverlay = "true";
      h.style.cssText =
        "position:fixed;z-index:2147483647;width:" +
        HANDLE_SIZE + "px;height:" + HANDLE_SIZE +
        "px;background:#6366f1;border:1px solid white;border-radius:1px;cursor:" +
        pos.cursor + ";pointer-events:auto;";
      h.style.left = (pos.x - HANDLE_SIZE / 2) + "px";
      h.style.top = (pos.y - HANDLE_SIZE / 2) + "px";
      h.addEventListener("mousedown", function (e) {
        e.preventDefault();
        e.stopPropagation();
        startResize(pos.cursor, e);
      });
      document.body.appendChild(h);
      handles.push(h);
    });
  }

  function removeHandles() {
    handles.forEach(function (h) {
      if (h.parentNode) h.parentNode.removeChild(h);
    });
    handles = [];
  }

  // ─── Resize Logic ──────────────────────────────────────────────────────────

  function startResize(cursor, e) {
    if (!selectedEl) return;
    var rect = selectedEl.getBoundingClientRect();
    resizeState = {
      handle: cursor,
      startX: e.clientX,
      startY: e.clientY,
      startW: rect.width,
      startH: rect.height,
      startLeft: rect.left,
      startTop: rect.top,
      origWidth: selectedEl.style.width,
      origHeight: selectedEl.style.height,
    };
  }

  function onResizeMove(e) {
    if (!resizeState || !selectedEl) return;
    var dx = e.clientX - resizeState.startX;
    var dy = e.clientY - resizeState.startY;
    var newW = resizeState.startW;
    var newH = resizeState.startH;
    var h = resizeState.handle;

    if (h.includes("e")) newW = resizeState.startW + dx;
    if (h.includes("w")) newW = resizeState.startW - dx;
    if (h.includes("s")) newH = resizeState.startH + dy;
    if (h.includes("n")) newH = resizeState.startH - dy;

    newW = Math.max(20, newW);
    newH = Math.max(20, newH);

    // Apply live size preview on the element itself
    selectedEl.style.width = Math.round(newW) + "px";
    selectedEl.style.height = Math.round(newH) + "px";

    removeHandles();
    paint(selectedEl);
    createHandles(selectedEl);
    resizeState._currentW = newW;
    resizeState._currentH = newH;
  }

  function endResize() {
    if (!resizeState || !selectedEl) {
      resizeState = null;
      return;
    }
    var newW = resizeState._currentW || resizeState.startW;
    var newH = resizeState._currentH || resizeState.startH;
    if (newW !== resizeState.startW || newH !== resizeState.startH) {
      // Keep the new size on screen as a preview, remembering what the
      // inline style was so clearing the preview restores it.
      var xpath = getXPath(selectedEl);
      if (!previewStyles.has(xpath)) previewStyles.set(xpath, new Map());
      var kept = previewStyles.get(xpath);
      if (!kept.has("width")) kept.set("width", resizeState.origWidth);
      if (!kept.has("height")) kept.set("height", resizeState.origHeight);
      send({
        type: "editor:resized",
        xpath: getXPath(selectedEl),
        newWidth: Math.round(newW) + "px",
        newHeight: Math.round(newH) + "px",
        oldWidth: Math.round(resizeState.startW) + "px",
        oldHeight: Math.round(resizeState.startH) + "px",
      });
    } else {
      // No change — restore original size
      selectedEl.style.width = "";
      selectedEl.style.height = "";
    }
    resizeState = null;
    if (selectedEl) createHandles(selectedEl);
  }

  // ─── Reorder (drag inside a flex/grid container) ───────────────────────────
  // Dropping among siblings means "put it there", not "nudge it 20px", so
  // inside flex and grid containers a drag reports a new place in the order.
  // The DOM is never moved: React owns it. A bar shows where it would land.

  function reorderContext(el) {
    var container = el.parentElement;
    if (!container || IGNORED_TAGS.has(container.tagName)) return null;
    var cs = window.getComputedStyle(container);
    var flex = cs.display.indexOf("flex") !== -1;
    var grid = cs.display.indexOf("grid") !== -1;
    if (!flex && !grid) return null;
    var siblings = Array.from(container.children).filter(function (c) {
      return c !== el && !shouldIgnore(c);
    });
    if (siblings.length === 0) return null;
    var axis = grid ? "grid" : cs.flexDirection.indexOf("column") === 0 ? "y" : "x";
    return { container: container, siblings: siblings, axis: axis, target: null, placement: null };
  }

  function dropTarget(ctx, x, y) {
    var best = null;
    var bestDist = Infinity;
    ctx.siblings.forEach(function (sib) {
      var r = sib.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      var dist = inside ? -1 : Math.hypot(x - cx, y - cy);
      if (dist < bestDist) { bestDist = dist; best = { el: sib, rect: r, cx: cx, cy: cy }; }
    });
    if (!best) return null;
    var r = best.rect;
    var useX = ctx.axis === "x" || (ctx.axis === "grid" && y >= r.top && y <= r.bottom);
    var placement = (useX ? x < best.cx : y < best.cy) ? "before" : "after";
    return { el: best.el, rect: r, placement: placement, vertical: useX };
  }

  /** True when dropping there would leave the order as it is. */
  function isNoopDrop(el, target, placement) {
    var kids = Array.from(el.parentElement.children);
    var from = kids.indexOf(el);
    var to = kids.indexOf(target);
    return placement === "before" ? to === from + 1 : to === from - 1;
  }

  function showDropIndicator(drop) {
    if (!dropIndicatorEl) {
      dropIndicatorEl = document.createElement("div");
      dropIndicatorEl.dataset.editorOverlay = "true";
      dropIndicatorEl.style.cssText =
        "position:fixed;z-index:2147483647;background:#6366f1;border-radius:2px;pointer-events:none;";
      document.body.appendChild(dropIndicatorEl);
    }
    var r = drop.rect;
    var s = dropIndicatorEl.style;
    if (drop.vertical) {
      s.left = (drop.placement === "before" ? r.left - 2 : r.right - 1) + "px";
      s.top = r.top + "px";
      s.width = "3px";
      s.height = r.height + "px";
    } else {
      s.left = r.left + "px";
      s.top = (drop.placement === "before" ? r.top - 2 : r.bottom - 1) + "px";
      s.width = r.width + "px";
      s.height = "3px";
    }
  }

  function removeDropIndicator() {
    if (dropIndicatorEl && dropIndicatorEl.parentNode) dropIndicatorEl.parentNode.removeChild(dropIndicatorEl);
    dropIndicatorEl = null;
  }

  function describeForReorder(el) {
    return {
      xpath: getXPath(el),
      src: el.getAttribute("data-dc-src") || "",
      tag: el.tagName.toLowerCase(),
      id: el.id || "",
      classes: Array.from(el.classList),
      text: normalizeText(el.textContent).slice(0, 40),
    };
  }

  // ─── Drag Logic ─────────────────────────────────────────────────────────────

  function startDrag(e) {
    if (!selectedEl || resizeState) return;
    var rect = selectedEl.getBoundingClientRect();
    ghostEl = document.createElement("div");
    ghostEl.dataset.editorOverlay = "true";
    ghostEl.style.cssText =
      "position:fixed;z-index:2147483646;border:2px dashed #6366f1;background:rgba(99,102,241,0.08);pointer-events:none;border-radius:4px;";
    ghostEl.style.left = rect.left + "px";
    ghostEl.style.top = rect.top + "px";
    ghostEl.style.width = rect.width + "px";
    ghostEl.style.height = rect.height + "px";
    document.body.appendChild(ghostEl);

    dragState = {
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      reorder: reorderContext(selectedEl),
    };
  }

  function onDragMove(e) {
    if (!dragState || !ghostEl) return;
    requestAnimationFrame(function () {
      if (!dragState || !ghostEl) return;
      var dx = e.clientX - dragState.startX;
      var dy = e.clientY - dragState.startY;
      ghostEl.style.left = (dragState.originX + dx) + "px";
      ghostEl.style.top = (dragState.originY + dy) + "px";
      var ctx = dragState.reorder;
      if (!ctx) return;
      var drop = dropTarget(ctx, e.clientX, e.clientY);
      if (drop && !isNoopDrop(selectedEl, drop.el, drop.placement)) {
        ctx.target = drop.el;
        ctx.placement = drop.placement;
        showDropIndicator(drop);
      } else {
        ctx.target = null;
        removeDropIndicator();
      }
    });
  }

  function endDrag(e) {
    if (!dragState || !selectedEl) {
      dragState = null;
      if (ghostEl && ghostEl.parentNode) ghostEl.parentNode.removeChild(ghostEl);
      ghostEl = null;
      return;
    }
    var dx = e.clientX - dragState.startX;
    var dy = e.clientY - dragState.startY;
    var ctx = dragState.reorder;
    removeDropIndicator();
    if (ctx) {
      if (ctx.target) {
        var moved = describeForReorder(selectedEl);
        send({
          type: "editor:reordered",
          path: location.pathname,
          xpath: moved.xpath,
          src: moved.src,
          element: moved,
          target: describeForReorder(ctx.target),
          placement: ctx.placement,
        });
      }
    } else if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      var rect = selectedEl.getBoundingClientRect();
      send({
        type: "editor:moved",
        xpath: getXPath(selectedEl),
        deltaX: Math.round(dx),
        deltaY: Math.round(dy),
        newRect: {
          x: Math.round(rect.x + dx),
          y: Math.round(rect.y + dy),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
      });
    }
    if (ghostEl && ghostEl.parentNode) ghostEl.parentNode.removeChild(ghostEl);
    ghostEl = null;
    dragState = null;
  }

  // ─── Text Editing ───────────────────────────────────────────────────────────
  // The element's own text nodes are what React updates on the next render,
  // so whatever the browser does to the DOM while editing, the same nodes are
  // put back afterwards and only their text changes.

  function setTextPreview(nodes, text) {
    var first = true;
    nodes.forEach(function (n) {
      if (n.nodeType !== 3) return;
      n.nodeValue = first ? text : "";
      first = false;
    });
  }

  var plaintextOnly = null;

  /** "plaintext-only" (no pasted markup) where the browser has it. */
  function editableMode() {
    if (plaintextOnly === null) {
      try {
        var probe = document.createElement("div");
        probe.contentEditable = "plaintext-only";
        plaintextOnly = probe.contentEditable === "plaintext-only";
      } catch (_err) {
        plaintextOnly = false;
      }
    }
    return plaintextOnly ? "plaintext-only" : "true";
  }

  function startTextEdit(el) {
    if (editState || !isTextEditable(el)) return;
    var nodes = Array.prototype.slice.call(el.childNodes);
    editState = {
      el: el,
      xpath: getXPath(el),
      nodes: nodes,
      values: nodes.map(function (n) { return n.nodeValue; }),
      startText: normalizeText(el.textContent),
      prevEditable: el.getAttribute("contenteditable"),
    };
    removeHandles();
    el.setAttribute("contenteditable", editableMode());
    el.addEventListener("keydown", onEditKeyDown, true);
    el.addEventListener("blur", onEditBlur, true);
    el.focus();
    var range = document.createRange();
    range.selectNodeContents(el);
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function finishTextEdit(commit) {
    var st = editState;
    if (!st) return;
    editState = null;
    var el = st.el;
    var typed = normalizeText(el.textContent);
    el.removeEventListener("keydown", onEditKeyDown, true);
    el.removeEventListener("blur", onEditBlur, true);
    if (st.prevEditable === null) el.removeAttribute("contenteditable");
    else el.setAttribute("contenteditable", st.prevEditable);
    while (el.firstChild) el.removeChild(el.firstChild);
    st.nodes.forEach(function (n) { el.appendChild(n); });
    var selection = window.getSelection();
    if (selection) selection.removeAllRanges();

    if (!commit || typed === "" || typed === st.startText) {
      st.nodes.forEach(function (n, i) { n.nodeValue = st.values[i]; });
    } else {
      // The first edit of an element remembers what the source still says.
      if (!previewTexts.has(st.xpath)) {
        previewTexts.set(st.xpath, { nodes: st.nodes, values: st.values });
      }
      var original = previewTexts.get(st.xpath);
      setTextPreview(st.nodes, typed);
      var source = getSource(el);
      send({
        type: "editor:text-edited",
        path: location.pathname,
        xpath: st.xpath,
        src: source.src,
        occurrences: source.occurrences,
        shared: source.shared,
        tag: el.tagName.toLowerCase(),
        id: el.id || "",
        classes: Array.from(el.classList),
        oldText: normalizeText(original.values.filter(function (v, i) {
          return original.nodes[i].nodeType === 3;
        }).join("")),
        newText: typed,
      });
    }
    if (selectedEl === el) createHandles(el);
  }

  function onEditKeyDown(e) {
    // Keys typed into the text are the editor's, not the app's shortcuts.
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault(); // single-line edits only
      if (!e.shiftKey) finishTextEdit(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finishTextEdit(false);
    }
  }

  function onEditBlur() {
    finishTextEdit(true);
  }

  function isInsideEdit(target) {
    return !!editState && editState.el.contains(target);
  }

  function previewText(xpath, text) {
    var el = resolveXPath(xpath);
    if (!el || el.nodeType !== 1 || !isTextEditable(el)) return;
    var nodes = Array.prototype.slice.call(el.childNodes);
    if (!previewTexts.has(xpath)) {
      previewTexts.set(xpath, { nodes: nodes, values: nodes.map(function (n) { return n.nodeValue; }) });
    }
    setTextPreview(nodes, text);
  }

  function clearPreviewTexts(keep) {
    previewTexts.forEach(function (entry, xpath) {
      if (keep.indexOf(xpath) !== -1) return; // now in the source: React shows it
      entry.nodes.forEach(function (n, i) { n.nodeValue = entry.values[i]; });
    });
    previewTexts.clear();
  }

  // ─── Box selection ──────────────────────────────────────────────────────────
  // Press on the page (not on the selected element) and drag: every element
  // fully inside the box is selected, outermost ones only. Shift adds to the
  // current selection.

  var MARQUEE_THRESHOLD = 6;

  function marqueeRect(m) {
    return {
      left: Math.min(m.x, m.x2),
      top: Math.min(m.y, m.y2),
      right: Math.max(m.x, m.x2),
      bottom: Math.max(m.y, m.y2),
    };
  }

  function drawMarquee() {
    if (!marqueeEl) {
      marqueeEl = document.createElement("div");
      marqueeEl.dataset.editorOverlay = "true";
      marqueeEl.style.cssText =
        "position:fixed;z-index:2147483647;border:1px solid #6366f1;background:rgba(99,102,241,0.1);pointer-events:none;";
      document.body.appendChild(marqueeEl);
    }
    var r = marqueeRect(marquee);
    marqueeEl.style.left = r.left + "px";
    marqueeEl.style.top = r.top + "px";
    marqueeEl.style.width = r.right - r.left + "px";
    marqueeEl.style.height = r.bottom - r.top + "px";
  }

  function removeMarquee() {
    if (marqueeEl && marqueeEl.parentNode) marqueeEl.parentNode.removeChild(marqueeEl);
    marqueeEl = null;
    document.body.style.userSelect = "";
  }

  function elementsInMarquee() {
    var r = marqueeRect(marquee);
    // Tagged elements are the ones Apply can write; without tags, any.
    var selector = document.querySelector("[data-dc-src]") ? "[data-dc-src]" : "body *";
    var inside = Array.from(document.querySelectorAll(selector)).filter(function (el) {
      if (shouldIgnore(el)) return false;
      var b = el.getBoundingClientRect();
      return b.left >= r.left && b.right <= r.right && b.top >= r.top && b.bottom <= r.bottom;
    });
    return inside.filter(function (el) {
      return !inside.some(function (other) { return other !== el && other.contains(el); });
    });
  }

  function endMarquee() {
    var picks = elementsInMarquee();
    var add = marquee.shift && selectedEl;
    removeMarquee();
    marquee = null;
    var sel = window.getSelection();
    if (sel) sel.removeAllRanges();
    // The click that follows this mouseup is part of the drag, not a pick.
    suppressClick = true;
    if (picks.length === 0) return;
    if (add) {
      setExtraSelection(extraSelected.concat(picks.filter(function (el) { return extraSelected.indexOf(el) === -1; })));
    } else {
      setSelectionHighlight(picks[0]);
      setExtraSelection(picks.slice(1));
    }
    sendSelection();
  }

  // ─── Event Handlers ─────────────────────────────────────────────────────────

  function onMouseMove(e) {
    if (editState) return;
    if (resizeState) { onResizeMove(e); return; }
    if (dragState) { onDragMove(e); return; }
    if (marquee) {
      marquee.x2 = e.clientX;
      marquee.y2 = e.clientY;
      if (!marquee.active && Math.hypot(marquee.x2 - marquee.x, marquee.y2 - marquee.y) > MARQUEE_THRESHOLD) {
        marquee.active = true;
        document.body.style.userSelect = "none";
        setHoverHighlight(null);
      }
      if (marquee.active) {
        drawMarquee();
        return;
      }
    }
    var el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && !shouldIgnore(el)) {
      setHoverHighlight(el);
    } else {
      setHoverHighlight(null);
    }
  }

  function onClick(e) {
    if (resizeState || dragState) return;
    e.preventDefault();
    e.stopPropagation();
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (isInsideEdit(e.target)) return; // placing the caret
    var el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && !shouldIgnore(el)) {
      if (e.shiftKey && selectedEl && el !== selectedEl) {
        // Shift+click adds or removes one element.
        var at = extraSelected.indexOf(el);
        setExtraSelection(at === -1 ? extraSelected.concat([el]) : extraSelected.filter(function (x) { return x !== el; }));
      } else {
        setExtraSelection([]);
        setSelectionHighlight(el);
      }
    } else {
      setExtraSelection([]);
      setSelectionHighlight(null);
    }
    sendSelection();
  }

  function onDblClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (selectedEl && selectedEl.contains(e.target) && isTextEditable(selectedEl)) {
      startTextEdit(selectedEl);
    }
  }

  function onMouseDown(e) {
    if (resizeState || isInsideEdit(e.target) || e.button !== 0) return;
    if (selectedEl && e.target === selectedEl && extraSelected.length === 0 && !hoverMode) {
      e.preventDefault();
      startDrag(e);
      return;
    }
    marquee = { x: e.clientX, y: e.clientY, x2: e.clientX, y2: e.clientY, shift: e.shiftKey, active: false };
  }

  function onMouseUp(e) {
    if (resizeState) { endResize(); return; }
    if (dragState) { endDrag(e); return; }
    if (marquee) {
      if (marquee.active) endMarquee();
      else marquee = null;
    }
  }

  // ─── Activate / Deactivate ─────────────────────────────────────────────────

  // Resize handles are fixed-position: put them back on the element when
  // the page scrolls or the frame resizes.
  var handlesFrame = 0;
  function onViewportChange() {
    if (!selectedEl || extraSelected.length || resizeState || dragState || editState || handlesFrame) return;
    handlesFrame = requestAnimationFrame(function () {
      handlesFrame = 0;
      if (selectedEl && !extraSelected.length) createHandles(selectedEl);
    });
  }

  function activate() {
    if (active) return;
    active = true;
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    document.addEventListener("mousemove", onMouseMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("dblclick", onDblClick, true);
    document.addEventListener("mousedown", onMouseDown, true);
    document.addEventListener("mouseup", onMouseUp, true);
    document.body.style.cursor = "crosshair";
  }

  function deactivate() {
    if (!active) return;
    active = false;
    finishTextEdit(false);
    window.removeEventListener("scroll", onViewportChange, true);
    window.removeEventListener("resize", onViewportChange);
    document.removeEventListener("mousemove", onMouseMove, true);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("dblclick", onDblClick, true);
    document.removeEventListener("mousedown", onMouseDown, true);
    document.removeEventListener("mouseup", onMouseUp, true);
    setHoverHighlight(null);
    setExtraSelection([]);
    setSelectionHighlight(null);
    removeHandles();
    removeMarquee();
    marquee = null;
    suppressClick = false;
    if (ghostEl && ghostEl.parentNode) ghostEl.parentNode.removeChild(ghostEl);
    ghostEl = null;
    removeDropIndicator();
    dragState = null;
    resizeState = null;
    setHoverMode(false);
    clearAllPreviewStyles();
    clearPreviewTexts([]);
    restoreOutlines();
    document.body.style.cursor = "";
  }

  // ─── Hover Look ─────────────────────────────────────────────────────────────
  // The bar's Hover switch holds the picked elements in their :hover look,
  // with their ancestors as a real pointer would (group-hover). Every :hover
  // rule of the page is mirrored with [data-dc-hover] in place of :hover.
  // Hover previews are rules too, so they show only in that look: held, or
  // under the pointer.

  var HOVER_ATTR = "data-dc-hover";
  var PREVIEW_ID_ATTR = "data-dc-hp";
  var hoverMode = false;
  var hoverSettling = 0;
  var hoverSheet = null;
  var hoverHeld = [];
  // xpath → Map(property → value): hover changes not saved yet.
  var hoverPreviews = new Map();
  var nextPreviewId = 1;
  var cssObserver = null;
  var cssFrame = 0;

  function mirrorHoverRules(rules, out) {
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      if (rule.selectorText !== undefined) {
        if (rule.selectorText.indexOf(":hover") !== -1) {
          out.push(rule.selectorText.replace(/:hover/g, "[" + HOVER_ATTR + "]") + "{" + rule.style.cssText + "}");
        }
      } else if (rule.styleSheet) {
        // @import: the imported sheet's rules.
        try {
          mirrorHoverRules(rule.styleSheet.cssRules, out);
        } catch (_err) {
          // Another origin's stylesheet.
        }
      } else if (rule.cssRules) {
        var inner = [];
        mirrorHoverRules(rule.cssRules, inner);
        if (inner.length === 0) continue;
        // Keep @media (hover: hover) and @supports; other groups (layers)
        // are unwrapped.
        if (rule.media) out.push("@media " + rule.media.mediaText + "{" + inner.join("") + "}");
        else if (rule.conditionText !== undefined) out.push("@supports " + rule.conditionText + "{" + inner.join("") + "}");
        else out.push(inner.join(""));
      }
    }
  }

  function cssName(property) {
    return property.replace(/[A-Z]/g, function (c) { return "-" + c.toLowerCase(); });
  }

  function hoverPreviewRules() {
    var out = [];
    hoverPreviews.forEach(function (props, xpath) {
      var el = resolveXPath(xpath);
      if (!el || props.size === 0) return;
      var id = el.getAttribute(PREVIEW_ID_ATTR);
      if (!id) {
        id = String(nextPreviewId++);
        el.setAttribute(PREVIEW_ID_ATTR, id);
      }
      var decls = [];
      props.forEach(function (value, property) {
        decls.push(cssName(property) + ":" + value + " !important");
      });
      var sel = "[" + PREVIEW_ID_ATTR + '="' + id + '"]';
      out.push(sel + "[" + HOVER_ATTR + "]," + sel + ":hover{" + decls.join(";") + "}");
    });
    return out;
  }

  /** (Re)write the hover stylesheet: mirrored rules while needed, then previews. */
  function renderHoverSheet() {
    var rules = [];
    if (hoverMode || hoverSettling > 0) {
      Array.from(document.styleSheets).forEach(function (sheet) {
        if (hoverSheet && sheet.ownerNode === hoverSheet) return;
        try {
          mirrorHoverRules(sheet.cssRules, rules);
        } catch (_err) {
          // Another origin's stylesheet: its rules can't be read.
        }
      });
    }
    rules = rules.concat(hoverPreviewRules());
    if (rules.length === 0) {
      if (hoverSheet && hoverSheet.parentNode) hoverSheet.parentNode.removeChild(hoverSheet);
      hoverSheet = null;
      return;
    }
    if (!hoverSheet) {
      hoverSheet = document.createElement("style");
      hoverSheet.setAttribute("data-editor-overlay", "true");
    }
    // Last in <head>: wins over the page's own rules of the same weight.
    if (hoverSheet.parentNode !== document.head || hoverSheet.nextSibling) document.head.appendChild(hoverSheet);
    hoverSheet.textContent = rules.join("\n");
  }

  /** The picked elements and their ancestors carry the hover attribute (in Hover mode). */
  function holdHover() {
    hoverHeld.forEach(function (el) { el.removeAttribute(HOVER_ATTR); });
    hoverHeld = [];
    if (!hoverMode) return;
    selection().forEach(function (el) {
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        if (hoverHeld.indexOf(n) !== -1) break;
        n.setAttribute(HOVER_ATTR, "");
        hoverHeld.push(n);
      }
    });
  }

  /** `el`'s hover look for `property`, measured in one task (no paint in between). */
  function hoverLook(el, property) {
    var added = [];
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (!n.hasAttribute(HOVER_ATTR)) {
        n.setAttribute(HOVER_ATTR, "");
        added.push(n);
      }
    }
    var value = window.getComputedStyle(el)[property];
    added.forEach(function (n) { n.removeAttribute(HOVER_ATTR); });
    return value;
  }

  // The page's CSS changes (hot reload after a save): mirror it again.
  function onCssChanged(records) {
    var ours = records && records.every(function (r) {
      return hoverSheet && (r.target === hoverSheet || hoverSheet.contains(r.target) ||
        Array.prototype.indexOf.call(r.addedNodes || [], hoverSheet) !== -1);
    });
    if (ours || cssFrame) return;
    cssFrame = requestAnimationFrame(function () {
      cssFrame = 0;
      renderHoverSheet();
    });
  }
  function onSheetLoaded(e) {
    if (e.target && e.target.tagName === "LINK") onCssChanged(null);
  }

  function setHoverMode(on) {
    if (hoverMode === !!on) return;
    hoverMode = !!on;
    if (hoverMode) {
      removeHandles();
      if (typeof MutationObserver !== "undefined") {
        cssObserver = new MutationObserver(onCssChanged);
        cssObserver.observe(document.head, { childList: true, subtree: true, characterData: true });
      }
      document.addEventListener("load", onSheetLoaded, true);
    } else {
      if (cssObserver) cssObserver.disconnect();
      cssObserver = null;
      document.removeEventListener("load", onSheetLoaded, true);
      if (selectedEl && extraSelected.length === 0) createHandles(selectedEl);
    }
    renderHoverSheet();
    holdHover();
  }

  function applyHoverPreview(xpath, property, value) {
    var el = resolveXPath(xpath);
    // A value that could break out of its declaration is not a colour or size.
    if (!el || /[{};<>]/.test(String(value))) return;
    reusedCopiesOf(el).forEach(function (copy) {
      var at = copy === el ? xpath : getXPath(copy);
      if (!hoverPreviews.has(at)) hoverPreviews.set(at, new Map());
      hoverPreviews.get(at).set(property, value);
    });
    renderHoverSheet();
  }

  /** Like settlePreviews, for a hover change: let go once the page's hover look matches. */
  function settleHoverPreview(xpath, report) {
    var props = hoverPreviews.get(xpath);
    var el = resolveXPath(xpath);
    if (!props || !el) {
      hoverPreviews.delete(xpath);
      return;
    }
    hoverSettling++;
    renderHoverSheet();
    var pending = [];
    props.forEach(function (value, property) {
      pending.push({ property: property, value: value, expected: hoverLook(el, property) });
    });
    var started = Date.now();
    (function check() {
      var target = resolveXPath(xpath) || el;
      var giveUp = Date.now() - started >= SETTLE_MAX_MS;
      if (giveUp && pending.length > 0 && report) {
        send({
          type: "editor:settle-timeout",
          xpath: xpath,
          properties: pending.map(function (p) { return p.property; }),
        });
      }
      var current = hoverPreviews.get(xpath) || new Map();
      pending.forEach(function (p) { current.delete(p.property); });
      renderHoverSheet();
      pending = pending.filter(function (p) {
        return !giveUp && hoverLook(target, p.property) !== p.expected;
      });
      pending.forEach(function (p) { current.set(p.property, p.value); });
      if (current.size > 0) hoverPreviews.set(xpath, current);
      else hoverPreviews.delete(xpath);
      if (pending.length > 0) {
        renderHoverSheet();
        setTimeout(check, SETTLE_POLL_MS);
      } else {
        hoverSettling--;
        renderHoverSheet();
      }
    })();
  }

  function clearHoverPreviews() {
    hoverPreviews.clear();
    Array.from(document.querySelectorAll("[" + PREVIEW_ID_ATTR + "]")).forEach(function (el) {
      el.removeAttribute(PREVIEW_ID_ATTR);
    });
    renderHoverSheet();
  }

  // ─── Preview Styles ─────────────────────────────────────────────────────────

  function applyPreviewStyle(xpath, property, value, state) {
    if (state === "hover") {
      applyHoverPreview(xpath, property, value);
      return;
    }
    var el = resolveXPath(xpath);
    if (!el) return;
    // Shown in several places: saving changes every copy, so show it on all.
    reusedCopiesOf(el).forEach(function (copy) {
      var at = copy === el ? xpath : getXPath(copy);
      if (!previewStyles.has(at)) {
        previewStyles.set(at, new Map());
      }
      var elStyles = previewStyles.get(at);
      if (!elStyles.has(property)) {
        elStyles.set(property, copy.style[property]);
      }
      copy.style[property] = value;
    });
  }

  // After a save, the hot reload brings the new classes; the inline preview
  // comes off once the page shows the same style without it (or after
  // SETTLE_MAX_MS), so it never flashes back to the old look while the
  // reload is still on its way (slow on Fargate: sync + compile).
  var SETTLE_POLL_MS = 200;
  var SETTLE_MAX_MS = 10000;

  /** True when `el` shows `expected` for `property` with its inline value set to `original`. */
  function showsWithout(el, property, original, expected) {
    var preview = el.style[property];
    el.style[property] = original;
    var shown = window.getComputedStyle(el)[property];
    // Same task, no paint in between: putting the preview back can't flicker.
    if (shown !== expected) el.style[property] = preview;
    return shown === expected;
  }

  /**
   * Changes to these elements are now in the source: let go of their
   * previews. Text is simply forgotten (React renders the same text next);
   * inline styles come off as the reloaded page shows them.
   */
  function settlePreviews(xpaths) {
    // A change shown on every copy of an element comes off every copy.
    var copies = [];
    xpaths.forEach(function (xpath) {
      var el = resolveXPath(xpath);
      if (!el) return;
      reusedCopiesOf(el).forEach(function (copy) {
        if (copy !== el) copies.push(getXPath(copy));
      });
    });
    xpaths.concat(copies).forEach(function (xpath, i) {
      var report = i < xpaths.length;
      if (hoverPreviews.has(xpath)) settleHoverPreview(xpath, report);
      previewTexts.delete(xpath);
      var props = previewStyles.get(xpath);
      if (!props) return;
      previewStyles.delete(xpath);
      var el = resolveXPath(xpath);
      if (!el) return;
      // What the preview looks like now: what the saved classes must produce.
      var pending = [];
      props.forEach(function (original, property) {
        pending.push({ property: property, original: original, expected: window.getComputedStyle(el)[property] });
      });
      var started = Date.now();
      (function check() {
        var target = resolveXPath(xpath) || el;
        var giveUp = Date.now() - started >= SETTLE_MAX_MS;
        if (giveUp && pending.length > 0 && report) {
          // The saved change never showed up in this preview: tell the page,
          // so it isn't mistaken for a revert.
          send({
            type: "editor:settle-timeout",
            xpath: xpath,
            properties: pending.map(function (p) { return p.property; }),
          });
        }
        pending = pending.filter(function (p) {
          if (giveUp) {
            target.style[p.property] = p.original;
            return false;
          }
          return !showsWithout(target, p.property, p.original, p.expected);
        });
        if (pending.length > 0) setTimeout(check, SETTLE_POLL_MS);
      })();
    });
  }

  function clearAllPreviewStyles() {
    clearHoverPreviews();
    previewStyles.forEach(function (props, xpath) {
      var el = resolveXPath(xpath);
      if (!el) return;
      props.forEach(function (original, property) {
        el.style[property] = original;
      });
    });
    previewStyles.clear();
  }

  // ─── Card Snapshot ──────────────────────────────────────────────────────────
  // Digicraft asks for one when the project card's picture is out of date.
  // It runs here, in the user's browser, so the server never needs a
  // headless browser. The library (public/digicraft-snapshot.js) loads on the
  // first request only, so previews that are never asked pay nothing.

  var SNAPSHOT_LIB = "/digicraft-snapshot.js";
  var SNAPSHOT_WIDTH = 640; // card image width, px
  var SNAPSHOT_ASPECT = 2; // width / height of the top of the page we keep
  var SNAPSHOT_MIN_VIEWPORT = 900; // narrower previews (mobile mode) are skipped
  var snapshotLib = null;
  var snapshotBusy = false;
  // Before drawing, the page must have stopped changing (hot reload applying
  // the change, client fetches, entrance animations) for this long ...
  var SNAPSHOT_QUIET_MS = 700;
  // ... but never wait longer than this (a ticking clock never goes quiet).
  var SNAPSHOT_SETTLE_MAX_MS = 4000;

  /** Resolves once fonts are loaded and the DOM has been quiet, or at the cap. */
  function settlePage() {
    return new Promise(function (resolve) {
      var start = Date.now();
      var lastChange = start;
      var observer = new MutationObserver(function () {
        lastChange = Date.now();
      });
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
      var fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
      var fontsDone = false;
      fontsReady.then(function () {
        fontsDone = true;
      });
      (function check() {
        var now = Date.now();
        var quiet = now - lastChange >= SNAPSHOT_QUIET_MS;
        if ((quiet && fontsDone) || now - start >= SNAPSHOT_SETTLE_MAX_MS) {
          observer.disconnect();
          resolve();
          return;
        }
        setTimeout(check, 100);
      })();
    });
  }

  function loadSnapshotLib() {
    if (window.modernScreenshot) return Promise.resolve(window.modernScreenshot);
    if (snapshotLib) return snapshotLib;
    snapshotLib = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = SNAPSHOT_LIB;
      script.async = true;
      script.onload = function () {
        if (window.modernScreenshot) resolve(window.modernScreenshot);
        else reject(new Error("snapshot library did not load"));
      };
      script.onerror = function () {
        snapshotLib = null;
        reject(new Error("snapshot library failed to load"));
      };
      document.head.appendChild(script);
    });
    return snapshotLib;
  }

  function pageBackground() {
    var els = [document.body, document.documentElement];
    for (var i = 0; i < els.length; i++) {
      if (!els[i]) continue;
      var color = getComputedStyle(els[i]).backgroundColor;
      if (color && color !== "transparent" && color !== "rgba(0, 0, 0, 0)") return color;
    }
    return "#ffffff";
  }

  function captureSnapshot(reply) {
    if (snapshotBusy) return;
    if (active) {
      reply({ type: "snapshot:skipped", reason: "editing" });
      return;
    }
    var width = document.documentElement.clientWidth;
    if (width < SNAPSHOT_MIN_VIEWPORT) {
      reply({ type: "snapshot:skipped", reason: "narrow" });
      return;
    }
    var height = Math.round(width / SNAPSHOT_ASPECT);
    var scrollY = window.scrollY || 0;
    snapshotBusy = true;
    Promise.all([loadSnapshotLib(), settlePage()])
      .then(function (results) {
        var lib = results[0];
        return lib.domToBlob(document.documentElement, {
          type: "image/jpeg",
          quality: 0.8,
          width: width,
          height: height,
          scale: SNAPSHOT_WIDTH / width,
          backgroundColor: pageBackground(),
          timeout: 8000,
          // Only the top of the page ends up in the picture: skipping what
          // starts below it keeps long pages cheap to clone.
          filter: function (node) {
            if (node.nodeType !== 1) return true;
            if (node.dataset && node.dataset.editorOverlay) return false;
            return node.getBoundingClientRect().top + scrollY < height;
          },
        });
      })
      .then(function (blob) {
        reply({ type: "snapshot:result", blob: blob, width: SNAPSHOT_WIDTH });
      })
      .catch(function (err) {
        reply({ type: "snapshot:failed", message: String((err && err.message) || err) });
      })
      .then(function () {
        snapshotBusy = false;
      });
  }

  // ─── Message Handler ────────────────────────────────────────────────────────

  function onMessage(e) {
    var msg = e.data;
    if (!msg || typeof msg.type !== "string") return;
    // Only the page embedding the preview may drive the editor.
    if (msg.type.indexOf("editor:") === 0 && e.source !== window.parent) return;
    switch (msg.type) {
      case "editor:enable":
        parentOrigin = e.origin;
        activate();
        break;
      case "editor:disable":
        deactivate();
        break;
      case "editor:preview-style":
        if (active && msg.xpath && msg.property && msg.value !== undefined) {
          applyPreviewStyle(msg.xpath, msg.property, msg.value, msg.state);
        }
        break;
      case "editor:hover-state":
        // The bar's Normal / Hover switch: the panel then shows (and edits)
        // the hover look.
        if (active) {
          setHoverMode(!!msg.on);
          if (selectedEl) sendSelection();
        }
        break;
      case "editor:preview-text":
        // Show queued text again (undo/redo rebuilds the preview from the queue).
        if (active && msg.xpath && typeof msg.text === "string") previewText(msg.xpath, msg.text);
        break;
      case "editor:clear-preview":
        // `keepText`: xpaths whose text edit was just written to the source.
        finishTextEdit(false);
        clearAllPreviewStyles();
        clearPreviewTexts(Array.isArray(msg.keepText) ? msg.keepText : []);
        break;
      case "editor:select-similar":
        // Every copy of the selected element (same JSX line).
        if (active && selectedEl) {
          setExtraSelection(copiesOf(selectedEl));
          sendSelection();
        }
        break;
      case "editor:deselect":
        // The page saved and dropped its selection: drop the outline too.
        if (active) {
          setExtraSelection([]);
          setSelectionHighlight(null);
        }
        break;
      case "preview:where":
        // The page reloads the preview: which page of the app is it on?
        if (e.source !== window.parent) return;
        try {
          e.source.postMessage({ type: "preview:here", id: msg.id, path: location.pathname + location.search + location.hash }, e.origin);
        } catch (_err) {
          // Opaque ("null") origin: nobody to answer.
        }
        break;
      case "editor:locate":
        // Before saving, the page looks every queued element up again: its
        // source line may have moved (agent edits, earlier saves) and this
        // may not be the page it was picked on. It gets what's there now,
        // to check it's still the same element.
        if (Array.isArray(msg.xpaths)) {
          var found = {};
          msg.xpaths.forEach(function (xpath) {
            var el = resolveXPath(xpath);
            if (!el || el.nodeType !== 1) return;
            var source = getSource(el);
            var copies = source.occurrences > 1 ? copiesOf(el) : [el];
            found[xpath] = {
              src: source.src,
              occurrences: source.occurrences,
              shared: source.shared,
              key: itemKey(el),
              copyKeys: source.occurrences > 1 && !isReused(copies) ? copies.map(itemKey) : [],
              tag: el.tagName.toLowerCase(),
              classes: Array.from(el.classList),
            };
          });
          send({ type: "editor:located", id: msg.id, sources: found, path: location.pathname });
        }
        break;
      case "editor:settle-preview":
        if (Array.isArray(msg.xpaths)) settlePreviews(msg.xpaths);
        break;
      case "snapshot:capture":
        // Only the page embedding the preview may ask, and only it gets the
        // picture back (never "*": the image is the user's page).
        if (e.source !== window.parent) return;
        captureSnapshot(function (data) {
          try {
            e.source.postMessage(data, e.origin);
          } catch (_err) {
            // Opaque ("null") origin: nobody to answer.
          }
        });
        break;
    }
  }

  // ─── Init ───────────────────────────────────────────────────────────────────

  window.addEventListener("message", onMessage);
  // Carries nothing about the page, and the parent's origin isn't known yet.
  if (window.parent !== window) {
    window.parent.postMessage({ type: "editor:ready" }, "*");
    // Keyboard shortcuts typed while the preview has focus never reach the
    // page around it: pass the editor's on (only the action, no keys typed).
    document.addEventListener(
      "keydown",
      function (e) {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        var key = (e.key || "").toLowerCase();
        var target = e.target;
        var typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || ""));
        var action = null;
        if (key === "e" && !e.shiftKey) action = "toggle-edit";
        else if (active && !editState && !typing) {
          if (key === "z") action = e.shiftKey ? "redo" : "undo";
          else if (key === "y") action = "redo";
        }
        if (!action) return;
        e.preventDefault();
        e.stopPropagation();
        window.parent.postMessage({ type: "preview:shortcut", action: action }, "*");
      },
      true,
    );
    // Presses inside the preview never reach the page around it, and focus
    // doesn't always move here (a press whose default is prevented keeps it
    // out), so say it: the page closes its open menus. Carries nothing.
    document.addEventListener(
      "pointerdown",
      function () {
        window.parent.postMessage({ type: "preview:pointerdown" }, "*");
      },
      true,
    );
  }
})();
