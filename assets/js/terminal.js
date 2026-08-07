// Front-page terminal (see _includes/terminal.liquid).
//
// Updates are rendered inline from data Jekyll embeds in #terminal-data.
// Publications and people navigate to their normal pages.

(function () {
  const root = document.getElementById("terminal");
  const out = document.getElementById("terminal-out");
  const input = document.getElementById("terminal-input");
  const form = document.getElementById("terminal-form");
  const cursor = document.getElementById("terminal-cursor");
  const status = document.getElementById("terminal-status");
  const fallback = document.getElementById("terminal-fallback");
  const dataEl = document.getElementById("terminal-data");
  if (!root || !out || !input || !dataEl) return;

  let data;
  try {
    data = JSON.parse(dataEl.textContent);
  } catch (e) {
    return; // leave the fallback content in place
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The about copy lives in the page markdown; read it before hiding it.
  const aboutParas = Array.from(document.querySelectorAll("#terminal-about p"))
    .map((p) => p.textContent.trim())
    .filter(Boolean);

  fallback.hidden = true;
  root.classList.add("is-live");

  const STATUSES = [
    "Percolating",
    "Finagling",
    "Collating marginalia",
    "Disambiguating authors",
    "Tokenizing the archive",
    "Chasing a footnote",
    "Reconciling dates",
    "Deduplicating scans",
    "Cross-referencing ledgers",
    "Interrogating metadata",
    "Second-guessing the OCR",
  ];
  const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // ---- printing -------------------------------------------------------------

  function line(text, cls) {
    const el = document.createElement("div");
    el.className = "term-line" + (cls ? " " + cls : "");
    el.textContent = text == null ? "" : text;
    out.appendChild(el);
    return el;
  }

  function blank() {
    line("");
  }

  // parts: [text, className, href?] — a line can mix emphasis, and any part
  // can be a link
  function richLine(parts) {
    const el = document.createElement("div");
    el.className = "term-line";
    parts.forEach(([text, cls, href]) => {
      const s = document.createElement(href ? "a" : "span");
      if (href) {
        s.href = href;
        if (/^https?:/i.test(href)) {
          s.rel = "external noopener";
          s.target = "_blank";
        }
      }
      if (cls) s.className = cls;
      s.textContent = text;
      el.appendChild(s);
    });
    out.appendChild(el);
    return el;
  }

  function linkLine(text, href, cls) {
    const el = document.createElement("div");
    el.className = "term-line" + (cls ? " " + cls : "");
    const a = document.createElement("a");
    a.href = href;
    a.textContent = text;
    el.appendChild(a);
    out.appendChild(el);
    return el;
  }

  function echo(cmd) {
    const el = document.createElement("div");
    el.className = "term-line term-echo";
    const p = document.createElement("span");
    p.className = "term-user";
    p.textContent = "visitor@achl:~$";
    el.append(p, " " + cmd);
    out.appendChild(el);
  }

  function scrollDown() {
    const scroller = document.getElementById("terminal-scroll");
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  // Wrap prose to a column so it reads like terminal output rather than a
  // single long line.
  function wrap(text, width) {
    const words = text.split(/\s+/);
    const lines = [];
    let cur = "";
    for (const w of words) {
      if ((cur + " " + w).trim().length > width) {
        if (cur) lines.push(cur);
        cur = w;
      } else {
        cur = (cur ? cur + " " : "") + w;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  // Measure the real character width rather than guessing: a wrap width that
  // overshoots makes the browser re-wrap, which breaks the hanging indents.
  let colsCache = null;
  function COLS() {
    if (colsCache) return colsCache;
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
    probe.textContent = "0".repeat(50);
    out.appendChild(probe);
    const charWidth = probe.getBoundingClientRect().width / 50;
    probe.remove();
    const avail = out.getBoundingClientRect().width;
    colsCache = charWidth > 0 ? Math.max(24, Math.floor(avail / charWidth) - 1) : 60;
    return colsCache;
  }

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      colsCache = null;
    }, 150);
  });

  // ---- the status line ------------------------------------------------------
  //
  // Always running, whether or not a command is in flight: idle is when it is
  // most worth reading. Commands borrow it briefly, then it goes back to idle.

  let statusLabel = pick(STATUSES);
  let frame = 0;
  let idleTimer = null;

  function paintStatus() {
    if (!status) return;
    status.textContent = (reduceMotion ? "" : FRAMES[frame] + " ") + statusLabel + "…";
  }

  function newLabel() {
    let next = statusLabel;
    while (next === statusLabel && STATUSES.length > 1) next = pick(STATUSES);
    statusLabel = next;
    paintStatus();
  }

  function startStatus() {
    paintStatus();
    if (!reduceMotion) {
      setInterval(() => {
        frame = (frame + 1) % FRAMES.length;
        paintStatus();
      }, 90);
    }
    idleTimer = setInterval(newLabel, 3400);
  }

  // Hold a label for the duration of a command so the line reads as if it is
  // doing the work, then hand it back to the idle rotation.
  function working(done) {
    if (reduceMotion) {
      done();
      return;
    }
    clearInterval(idleTimer);
    newLabel();
    setTimeout(() => {
      done();
      scrollDown();
      idleTimer = setInterval(newLabel, 3400);
    }, 420 + Math.random() * 320);
  }

  // ---- commands -------------------------------------------------------------

  const COMMANDS = {
    help() {
      line("Available commands", "term-dim");
      blank();
      const rows = [
        ["about", "what the lab does", null],
        ["updates [n]", "list every post, or just the last n", data.counts.updates],
        ["open <n>", "read post number n", null],
        ["publications", "a selection of the lab's work", null],
        ["people", "researchers and visitors", data.counts.people],
        ["clear", "clear the screen", null],
      ];
      const width = Math.max(...rows.map((r) => r[0].length)) + 4;
      const longest = Math.max(...rows.map((r) => r[1].length));
      // Two columns only if they genuinely fit; otherwise the browser re-wraps
      // and the alignment the padding buys is lost anyway.
      const twoColumn = COLS() >= width + longest + 8;

      rows.forEach(([name, desc, count]) => {
        const tail = count != null ? "  (" + count + ")" : "";
        if (twoColumn) {
          const parts = [
            ["  ", null],
            [name.padEnd(width), "term-cmd"],
            [desc, "term-dim"],
          ];
          if (tail) parts.push([tail, "term-faint"]);
          richLine(parts);
        } else {
          richLine([["  ", null], [name, "term-cmd"]]);
          const lines = wrap(desc + tail, COLS() - 6);
          lines.forEach((l) => richLine([["      ", null], [l, "term-dim"]]));
        }
      });
      blank();
      line("Tab completes, ↑/↓ recalls history.", "term-dim");
    },

    about() {
      aboutParas.forEach((p, i) => {
        if (i) blank();
        wrap(p, COLS()).forEach((l) => line(l));
      });
    },

    updates(arg) {
      if (!data.news.length) {
        line("No updates yet.", "term-dim");
        return;
      }

      // `updates` lists everything; `updates 10` lists the ten most recent.
      // Numbering still matches `open <n>`, since the newest post is always 1.
      let list = data.news;
      if (arg && arg.trim()) {
        const want = parseInt(arg, 10);
        if (!want || want < 1) {
          line("usage: updates [n]   (n = how many of the most recent)", "term-err");
          return;
        }
        list = data.news.slice(0, want);
      }

      const cols = COLS();
      list.forEach((n, i) => {
        const tag = "  [" + (i + 1) + "]  ";

        // On a narrow screen the date and title will not share a line, so the
        // title moves under it rather than being re-wrapped by the browser.
        if (cols < 58) {
          richLine([[tag, "term-dim"], [n.date, "term-dim"]]);
          wrap(n.title, cols - 6).forEach((l) =>
            richLine([["      ", null], [l, "term-strong"]]),
          );
          return;
        }

        const prefix = tag + n.date + "  ";
        const titleLines = wrap(n.title, cols - prefix.length);
        richLine([[prefix, "term-dim"], [titleLines[0], "term-strong"]]);
        titleLines.slice(1).forEach((l) =>
          richLine([[" ".repeat(prefix.length), null], [l, "term-strong"]]),
        );
      });
      blank();
      if (list.length < data.news.length) {
        richLine([
          ["showing " + list.length + " of " + data.news.length + " — ", "term-dim"],
          ["updates", "term-cmd"],
          [" for all", "term-dim"],
        ]);
      }
      richLine([["open <n>", "term-cmd"], [" to read one.", "term-dim"]]);
    },

    open(arg) {
      const n = parseInt(arg, 10);
      if (!n || n < 1 || n > data.news.length) {
        line("usage: open <n>   (1–" + data.news.length + ")", "term-err");
        return;
      }
      const item = data.news[n - 1];
      wrap(item.title, COLS()).forEach((l) => line(l, "term-strong"));
      line(item.date, "term-dim");

      // Byline directly under the title. Lab members are picked out by matching
      // the people list, so it follows the lab rather than needing maintenance.
      if (item.authors && item.authors.length) {
        // The people list carries titles ("Dr. Vincent Kuitenbrouwer") that a
        // paper's byline does not, so compare on the bare name.
        const bare = (s) =>
          s
            .toLowerCase()
            .replace(/\b(prof|dr|drs|mr|ir|mrs|ms)\b\.?/g, "")
            .replace(/[^a-zÀ-ɏ]+/g, " ")
            .trim();
        const labNames = new Set(
          (data.people || [])
            .flatMap((g) => g.members.map((m) => m.name))
            .filter(Boolean)
            .map(bare),
        );
        const byline = (a) => [
          [a.name, labNames.has(bare(a.name)) ? "term-cmd" : "term-strong"],
          a.affiliation ? [" (" + a.affiliation + ")", "term-faint"] : null,
        ].filter(Boolean);

        // A byline with affiliations runs long; on a narrow screen give each
        // author their own line rather than letting the browser re-wrap it.
        const oneLine = item.authors
          .map((a) => a.name + (a.affiliation ? " (" + a.affiliation + ")" : ""))
          .join(" · ");

        if (oneLine.length <= COLS()) {
          const parts = [];
          item.authors.forEach((a, i) => {
            if (i) parts.push([" · ", "term-faint"]);
            byline(a).forEach((p) => parts.push(p));
          });
          richLine(parts);
        } else {
          item.authors.forEach((a) => richLine(byline(a)));
        }
      }

      blank();

      // The post is rendered by Jekyll, images and all, so it is shown whole
      // rather than truncated with a link off to the old page.
      const post = document.createElement("div");
      post.className = "term-post";
      post.innerHTML = item.html;
      out.appendChild(post);
    },

    publications() {
      if (!data.publicationsHtml) {
        line("No publications listed yet.", "term-dim");
        return;
      }
      const box = document.createElement("div");
      box.className = "term-pubs";
      box.innerHTML = data.publicationsHtml;
      out.appendChild(box);
    },

    people() {
      if (!data.people || !data.people.length) {
        line("No one listed yet.", "term-dim");
        return;
      }
      const cols = COLS();
      const named = data.people.map((g) => g.members.filter((m) => m.name));
      const widest = Math.max(...named.flat().map((m) => m.name.length));
      const nameCol = widest + 4;

      // Two columns only where the description still has room to breathe;
      // otherwise the description sits under the name.
      const inline = cols - nameCol - 2 >= 24;

      // "2023" for a single year, "2019–2025" for a span, "since 2024" if only
      // a start is known. Someone with an `until` has moved on, so nobody has
      // to be re-filed into a "former members" group by hand.
      const span = (m) => {
        const f = String(m.from || "").trim();
        const u = String(m.until || "").trim();
        if (f && u) return f === u ? f : f + "–" + u;
        if (u) return "until " + u;
        if (f) return "since " + f;
        return "";
      };

      data.people.forEach((group, gi) => {
        if (gi) blank();
        line(group.role, "term-dim");

        // current members first, past members after, each keeping their order
        const ordered = [
          ...group.members.filter((m) => !m.until),
          ...group.members.filter((m) => m.until),
        ];

        ordered.forEach((m) => {
          if (!m.name) return;
          // Orange means "you can act on this", so only linked names get it.
          const nameClass = m.url ? "term-cmd" : "term-strong";
          const years = span(m);
          const tail = m.description
            ? m.description + (years ? " (" + years + ")" : "")
            : years;

          if (!tail) {
            richLine([["  ", null], [m.name, nameClass, m.url || null]]);
            return;
          }

          if (inline) {
            const descLines = wrap(tail, cols - nameCol - 2);
            richLine([
              ["  ", null],
              [m.name, nameClass, m.url || null],
              [" ".repeat(nameCol - 2 - m.name.length), null],
              [descLines[0], "term-dim"],
            ]);
            descLines.slice(1).forEach((l) =>
              richLine([[" ".repeat(nameCol), null], [l, "term-dim"]]),
            );
          } else {
            richLine([["  ", null], [m.name, nameClass, m.url || null]]);
            wrap(tail, cols - 6).forEach((l) =>
              richLine([["      ", null], [l, "term-dim"]]),
            );
          }
        });
      });
    },

    clear() {
      out.textContent = "";
      // A bare screen hides every command, so reset to the boot state instead.
      COMMANDS.help();
      blank();
    },
  };

  const NAMES = Object.keys(COMMANDS);

  // ---- easter egg -----------------------------------------------------------
  // Asking the field to define itself does not go well.

  const DH_QUESTION = /^\s*(what\s+is\s+)?(dh|digital\s+humanities)\s*\??\s*$/i;

  const GARBAGE = "▓▒░█▄▀╳╱╲┼╬§¤×÷¬±∎⌁⍰";
  function noise(n) {
    let s = "";
    for (let i = 0; i < n; i++) s += GARBAGE[Math.floor(Math.random() * GARBAGE.length)];
    return s;
  }

  function crash() {
    const script = [
      [0, () => line("parsing “digital humanities”…", "term-dim")],
      [260, () => line("W: 47 competing definitions detected", "term-err")],
      [420, () => line("W: definitions mutually incompatible", "term-err")],
      [560, () => line("E: ontology not found", "term-err")],
      [680, () => line("E: cannot reconcile method with critique", "term-err")],
      [820, () => line(noise(46), "term-err")],
      [900, () => line(noise(52), "term-err")],
      [980, () => line("PANIC: epistemology unavailable at 0x" + noise(4), "term-err")],
      [1060, () => line(noise(38), "term-err")],
      [1140, () => line("SEGMENTATION FAULT (core dumped)", "term-err")],
    ];
    script.forEach(([at, fn]) => setTimeout(() => { fn(); scrollDown(); }, at));

    if (!reduceMotion) {
      setTimeout(() => root.classList.add("is-glitching"), 800);
      setTimeout(() => root.classList.remove("is-glitching"), 2100);
    }

    setTimeout(() => {
      blank();
      line("… recovered.", "term-dim");
      blank();
      line("Nobody knows. That is more or less the point.");
      blank();
      richLine([["try: ", "term-dim"], ["about", "term-cmd"]]);
      blank();
      scrollDown();
    }, 2300);
  }

  function run(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return;

    echo(trimmed);

    if (DH_QUESTION.test(trimmed)) {
      crash();
      return;
    }

    const [name, ...rest] = trimmed.split(/\s+/);
    const fn = COMMANDS[name.toLowerCase()];

    if (!fn) {
      line("command not found: " + name, "term-err");
      line("try: help", "term-dim");
      blank();
      scrollDown();
      return;
    }

    if (name.toLowerCase() === "clear") {
      fn();
      return;
    }

    working(() => {
      fn(rest.join(" "));
      blank();
      scrollDown();
    });
  }

  // ---- history + completion -------------------------------------------------

  const history = [];
  let histPos = -1;

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!history.length) return;
      histPos = histPos < 0 ? history.length - 1 : Math.max(0, histPos - 1);
      input.value = history[histPos];
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (histPos < 0) return;
      histPos++;
      if (histPos >= history.length) {
        histPos = -1;
        input.value = "";
      } else {
        input.value = history[histPos];
      }
    } else if (e.key === "Tab") {
      e.preventDefault();
      const partial = input.value.trim().toLowerCase();
      if (!partial) return;
      const hits = NAMES.filter((n) => n.indexOf(partial) === 0);
      if (hits.length === 1) {
        input.value = hits[0] + " ";
      } else if (hits.length > 1) {
        echo(input.value.trim());
        line(hits.join("   "), "term-dim");
        blank();
        scrollDown();
      }
    }
  });

  // The always-visible recent list. These are real links, so a modified click
  // (new tab) and no-JS both still reach the post's own page; a plain click
  // opens it in the terminal instead.
  document.querySelectorAll(".term-recent-item").forEach((link) => {
    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const n = link.dataset.index;
      if (!n) return;
      e.preventDefault();
      const cmd = "open " + n;
      history.push(cmd);
      histPos = -1;
      run(cmd);
      input.focus();
    });
  });

  // Docked command bar. A command taking an argument is placed in the prompt
  // rather than run, so the visitor can supply the number.
  document.querySelectorAll(".term-bar-cmd").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cmd = btn.dataset.cmd;
      if (!cmd) return;
      if (cmd.indexOf("<") !== -1) {
        input.value = cmd.split("<")[0];
        input.focus();
        return;
      }
      history.push(cmd);
      histPos = -1;
      run(cmd);
      input.focus();
    });
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = input.value;
    if (value.trim()) {
      history.push(value.trim());
      histPos = -1;
    }
    input.value = "";
    run(value);
  });

  // ---- focus ----------------------------------------------------------------

  function syncCursor() {
    if (cursor) cursor.classList.toggle("is-hidden", document.activeElement === input);
  }
  input.addEventListener("focus", syncCursor);
  input.addEventListener("blur", syncCursor);
  syncCursor();

  // Clicking anywhere in the terminal focuses the prompt, unless the visitor
  // is selecting text or following a link.
  root.addEventListener("mousedown", (e) => {
    if (e.target.tagName === "A" || e.target.tagName === "BUTTON") return;
    if (window.getSelection().toString()) return;
    if (e.target !== input) {
      e.preventDefault();
      input.focus();
    }
  });

  // ---- boot -----------------------------------------------------------------

  function boot() {
    startStatus();
    if (reduceMotion) {
      COMMANDS.help();
      blank();
      return;
    }
    setTimeout(() => {
      COMMANDS.help();
      blank();
      scrollDown();
    }, 700);
  }

  boot();
  if (window.matchMedia("(min-width: 700px)").matches) input.focus();
})();
