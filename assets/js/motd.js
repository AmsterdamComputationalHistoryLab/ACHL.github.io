// Terminal masthead behaviour (see _includes/motd.liquid).
//
// Idle: a spinner cycles through status lines, so the prompt looks like a live
// session rather than a screenshot.
// Hover/focus a command: the status line is replaced by that command's hint,
// typed out character by character.

(function () {
  const typed = document.getElementById("motd-typed");
  const cursor = document.getElementById("motd-cursor");
  if (!typed) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

  const STATUSES = [
    "Percolating",
    "Finagling",
    "Collating marginalia",
    "Disambiguating authors",
    "Tokenizing the archive",
    "Chasing a footnote",
    "Reconciling dates",
    "Deduplicating scans",
    "Vectorizing woodcuts",
    "Cross-referencing ledgers",
    "Interrogating metadata",
    "Untangling handwriting",
    "Second-guessing the OCR",
    "Consulting the index",
  ];

  let statusTimer = null;
  let spinTimer = null;
  let typeTimer = null;
  let frame = 0;
  let order = [];

  // Shuffle so repeat visits do not open on the same word, without needing
  // to persist anything between loads.
  function reshuffle() {
    order = STATUSES.map((s, i) => [Math.random(), i])
      .sort((a, b) => a[0] - b[0])
      .map(([, i]) => STATUSES[i]);
  }
  reshuffle();

  let statusIndex = 0;
  function nextStatus() {
    if (statusIndex >= order.length) {
      reshuffle();
      statusIndex = 0;
    }
    return order[statusIndex++];
  }

  function clearTimers() {
    clearInterval(statusTimer);
    clearInterval(spinTimer);
    clearInterval(typeTimer);
    statusTimer = spinTimer = typeTimer = null;
  }

  function showCursor(on) {
    if (cursor) cursor.style.display = on ? "" : "none";
  }

  // ---- idle -----------------------------------------------------------------

  function renderStatus(text) {
    typed.textContent = (reduceMotion ? "" : FRAMES[frame] + " ") + text + "…";
  }

  function startIdle() {
    clearTimers();
    showCursor(false);

    let current = nextStatus();
    renderStatus(current);

    if (!reduceMotion) {
      spinTimer = setInterval(() => {
        frame = (frame + 1) % FRAMES.length;
        renderStatus(current);
      }, 90);
    }

    statusTimer = setInterval(() => {
      current = nextStatus();
      renderStatus(current);
    }, 3400);
  }

  // ---- command hints --------------------------------------------------------

  function typeHint(text) {
    clearTimers();
    showCursor(true);

    if (reduceMotion) {
      typed.textContent = text;
      return;
    }

    let i = 0;
    typed.textContent = "";
    typeTimer = setInterval(() => {
      if (i >= text.length) {
        clearInterval(typeTimer);
        typeTimer = null;
        return;
      }
      typed.textContent += text[i++];
    }, 22);
  }

  document.querySelectorAll(".motd-nav a").forEach((link) => {
    const hint = " cd " + link.textContent.trim() + "   # " + (link.dataset.hint || "");
    link.addEventListener("mouseenter", () => typeHint(hint));
    link.addEventListener("focus", () => typeHint(hint));
    link.addEventListener("mouseleave", startIdle);
    link.addEventListener("blur", startIdle);
  });

  // Stop animating while the tab is hidden.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearTimers();
    else startIdle();
  });

  startIdle();
})();
