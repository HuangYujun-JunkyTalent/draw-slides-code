// The order and the names of the pages of a section file after a move of a slide, a step or a
// hidden page in the Slides list, or after an operation of the menu of a row, with the warnings
// that the change would give, for the VS Code extension yujunhuang.drawslidescode.
//
// A slide is a run of pages under one slide name, as slide-name-rules.js reads the names, and its
// row in the Slides list carries its first page, its later steps and the hidden pages between
// them.  A change gives the moved pages the slide name of their new place, and renames each shown
// page of a slide whose pages or whose order of pages it changes to <slide name>-<step>, with the
// place of the page among the shown pages of its slide as the step.  A page keeps its name when
// the name already gives that slide name and that step, such as plot for step 1 of plot.  A hidden
// page keeps its name, so it stays out of the deck wherever it goes.  The pages of the other
// section files keep their names, because a change writes the section file of the drawing alone.
//
// The script numbers the deck before and after the change with numberDeck of slide-name-rules.js,
// and warns when the change makes a slide name disappear, joins two slides of one name, adds a
// name that starts two slides or a slide whose steps do not run 1, 2, 3, leaves the pages of a
// slide in another section file under the old slide name, or removes or hides a page that a link
// leads to.  The checks of the names compare the slide names and not the slide numbers, which a
// move shifts.  An operation on the slide or the step of a row leaves the slide name of that row
// out of the names that disappear or join, because the user removes, hides or renames that slide
// on purpose.  In a drawing without an outline, such as a template, or whose outline holds a problem,
// a change keeps the names of the pages it moves, copies or removes, and it checks the links
// alone.  The operations that rename pages give no change there.
//
// The script touches no object of draw.io.  It defines the one global function slideMoves, which
// takes the rules of slideNameRules() and returns the functions below.  Each function takes a deck,
// an object with these keys:
//
//   sections   the section files in the order of their numbers, each with its name, such as
//              2-results, its file, and its pages in order, each with its id and its name.  The
//              section of the drawing holds the pages of the drawing, and the others their pages
//              as saved.
//   current    the index of the section of the drawing
//   plain      true in a drawing without an outline or whose outline holds a problem, which is one
//              section of the pages of the drawing
//   outOfForm  true while the section file of the drawing is out of the form of the editor
//   links      the links to the pages of the drawing, each with target, the id of the page it
//              leads to, page, the name of the page that holds it, file, the file of that page or
//              null for a page of the drawing, and pageId, the id of that page of the drawing
//
// A function of a change returns null when the change does not apply to the row or changes
// nothing, and otherwise an object with these keys:
//
//   pages      the pages of the drawing after the change, in order, each with its id, or null for
//              a new page, its name, and copyOf, the id of the page it copies, or layout, the name
//              of the layout of a template it copies
//   moves      the moves of consecutive pages before the renames, each {start, end, index}, as
//              movePages of draw.io takes them, with index the final index of the first page
//   copies     the new pages, each with the index that it takes in pages, its name, and copyOf or
//              layout, inserted in that order after the moves
//   removals   the ids of the pages that the change removes
//   renames    the pages of the drawing whose name changes, each with its id, from and name
//   select     the page to show after the change, as {id} for a page of the drawing or {index} for
//              a new page, or null
//   warnings   the warnings, each with kind, text and asks, which is false for a line that only
//              accompanies the others, such as the one on a file out of form
//   asks       whether a warning asks, so that the change waits for a dialog
//
// The VS Code extension yujunhuang.drawslidescode loads this file from its own folder
// drawio-custom-plugins/slides/ after slide-name-rules.js and before slide-navigator.plugin.js, as
// SLIDE_PLUGIN_USERS of src/DrawioClient/deckSession.ts lists them.
//
// Yujun Huang grants an additional permission for this file under section 7 of the GNU General
// Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
function slideMoves(nameRules) {
  var rules = nameRules || slideNameRules();
  // The id of a new page until draw.io gives it one.
  var NEW_PAGE = '\u0000new-page-';

  function drawingPages(deck) {
    return deck.sections[deck.current].pages;
  }

  function indexOfId(pages, id) {
    for (var index = 0; index < pages.length; index++) {
      if (pages[index].id == id) {
        return index;
      }
    }

    return -1;
  }

  function fileName(section) {
    return String(section.file != null ? section.file : section.name).split('/').pop();
  }

  // a, a and b, or a, b and c.
  function listed(words) {
    return words.length < 2 ? words.join('') :
      words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
  }

  function quoted(text) {
    return JSON.stringify(text);
  }

  // The pages of the deck with the pages of the drawing given, numbered by numberDeck.  Each entry
  // holds a key that names the page before and after a change, its section, whether it is a page
  // of the drawing, its id and its name, and the numbers of numberDeck.
  function survey(deck, pages) {
    var sections = deck.sections.map(function (section, index) {
      return {name: section.name || '', pages: index == deck.current ? pages : section.pages};
    });
    var numbered = rules.numberDeck(sections);
    var all = [];

    numbered.sections.forEach(function (section, sectionIndex) {
      section.pages.forEach(function (page, pageIndex) {
        var drawing = sectionIndex == deck.current;

        all.push({
          key: drawing ? 'id:' + page.id : sectionIndex + '#' + pageIndex,
          section: sectionIndex,
          drawing: drawing,
          id: page.id,
          name: page.name,
          slideName: page.slideName,
          step: page.step,
          hidden: page.hidden,
          number: page.number,
          starts: page.starts,
          stepIndex: page.stepIndex
        });
      });
    });

    return {
      all: all,
      drawing: all.filter(function (entry) {
        return entry.drawing;
      }),
      shown: all.filter(function (entry) {
        return !entry.hidden;
      })
    };
  }

  // The shown pages of each slide of a survey, by slide number.
  function slidesOf(view) {
    var slides = {};

    view.shown.forEach(function (entry) {
      (slides[entry.number] = slides[entry.number] || []).push(entry);
    });

    return slides;
  }

  // The keys of the entries in order, as one text.
  function keysOf(entries) {
    return entries.map(function (entry) {
      return entry.key;
    }).join('\n');
  }

  // The number of slides that start under each slide name.
  function slideCounts(view) {
    var counts = Object.create(null);

    view.shown.forEach(function (entry) {
      if (entry.starts) {
        counts[entry.slideName] = (counts[entry.slideName] || 0) + 1;
      }
    });

    return counts;
  }

  // What the row of a page of the drawing moves: a slide carries its first page through its last
  // step in the drawing, the hidden pages between them included, and a step or a hidden page
  // carries its own page.  The result holds the kind of the row, slide, step or hidden, the first
  // and the last index of its pages, its slide name and the place of the page in its slide.
  function blockOf(deck, id) {
    var pages = drawingPages(deck);
    var index = indexOfId(pages, id);

    if (index < 0) {
      return null;
    }

    var view = survey(deck, pages);
    var entry = view.drawing[index];
    var block = {
      kind: entry.hidden ? 'hidden' : entry.starts ? 'slide' : 'step',
      start: index,
      end: index,
      slideName: entry.slideName,
      step: entry.step,
      stepIndex: entry.stepIndex
    };

    if (block.kind == 'slide') {
      view.drawing.forEach(function (other, otherIndex) {
        if (!other.hidden && other.number == entry.number) {
          block.end = otherIndex;
        }
      });
    }

    return block;
  }

  // The shown page of the drawing nearest before the index, or null.
  function shownBefore(view, index) {
    for (var before = index - 1; before >= 0; before--) {
      if (!view.drawing[before].hidden) {
        return view.drawing[before];
      }
    }

    return null;
  }

  // The shown page of the drawing at the index or nearest after it, or null.
  function shownFrom(view, index) {
    for (var after = index; after < view.drawing.length; after++) {
      if (!view.drawing[after].hidden) {
        return view.drawing[after];
      }
    }

    return null;
  }

  // A slide name that no page of the deck has, from the slide name given: plot gives plot-new,
  // or plot-new2 and the next free number when a page of the deck has the slide name plot-new.
  function newSlideName(deck, slideName) {
    var taken = Object.create(null);

    deck.sections.forEach(function (section) {
      section.pages.forEach(function (page) {
        taken[rules.splitStep(rules.shownName(page.name)).name] = true;
      });
    });

    for (var count = 1; ; count++) {
      var name = slideName + '-new' + (count == 1 ? '' : count);

      if (!(name in taken)) {
        return name;
      }
    }
  }

  // The page name with another slide name, keeping the step and the -hide of the name: plot-2-hide
  // gives curve-2-hide.  A name without a step gets the step 1 when the new slide name ends in
  // digits, so that results-2024 stays the slide name.
  function withSlideName(pageName, slideName) {
    var shown = rules.shownName(pageName);
    var split = rules.splitStep(shown);
    var name = split.name != shown ? slideName + shown.slice(split.name.length) :
      rules.splitStep(slideName).name != slideName ? slideName + '-1' : slideName;

    return rules.isHidden(pageName) ? rules.hiddenName(name) : name;
  }

  // The warnings of a change, from the surveys before and after it.  The options name the slide
  // names to leave out of the names that disappear or join, the ids of the pages that stay a slide
  // of their own, and the ids of the removed pages.
  function warningsOf(deck, before, after, options) {
    var warnings = [];
    var seen = {};

    function add(kind, key, text, asks) {
      if (!seen[kind + '\u0000' + key]) {
        seen[kind + '\u0000' + key] = true;
        warnings.push({kind: kind, text: text, asks: asks !== false});
      }
    }

    var shownAfter = Object.create(null);

    after.drawing.forEach(function (entry) {
      if (!entry.hidden) {
        shownAfter[entry.id] = true;
      }
    });

    if (!deck.plain) {
      var exempt = options.exempt || [];
      var countsBefore = slideCounts(before);
      var countsAfter = slideCounts(after);

      // A slide of its own whose first page or whose next page joins the slide next to it.
      if (options.own != null && options.own.length > 0) {
        var own = Object.create(null);

        options.own.forEach(function (id) {
          own[id] = true;
        });

        var ownShown = after.shown.filter(function (entry) {
          return entry.drawing && own[entry.id];
        });

        if (ownShown.length > 0) {
          var first = ownShown[0];
          var last = ownShown[ownShown.length - 1];
          var next = after.shown[after.shown.indexOf(last) + 1];
          var previous = after.shown[after.shown.indexOf(first) - 1];

          if (!first.starts && previous != null) {
            add('joins', first.slideName, 'The slide ' + quoted(first.slideName) +
              ' joins the slide of the same name before it.');
          }

          if (next != null && !next.starts) {
            add('joins', next.slideName, 'The slide ' + quoted(next.slideName) +
              ' joins the slide of the same name after it.');
          }
        }
      }

      Object.keys(countsBefore).forEach(function (name) {
        var count = countsAfter[name] || 0;

        if (exempt.indexOf(name) >= 0 || count >= countsBefore[name]) {
          return;
        }

        if (count == 0) {
          add('disappears', name, 'The slide name ' + quoted(name) + ' disappears from the deck.');
        } else {
          add('joins', name, countsBefore[name] + ' slides named ' + quoted(name) + ' join into ' +
            count + '.');
        }
      });

      var namesBefore = before.shown.map(function (entry) {
        return entry.slideName;
      });
      var namesAfter = after.shown.map(function (entry) {
        return entry.slideName;
      });
      var repeatedBefore = Object.create(null);

      rules.repeatedNames(namesBefore).forEach(function (repeated) {
        repeatedBefore[repeated.name] = true;
      });
      rules.repeatedNames(namesAfter).forEach(function (repeated) {
        if (!repeatedBefore[repeated.name]) {
          add('repeated', repeated.name, 'The name ' + quoted(repeated.name) + ' would start slides ' +
            listed(repeated.numbers.map(String)) + ', which the build counts as different slides.');
        }
      });

      var problemsBefore = {};

      function problemKey(problem) {
        return problem.name + '\u0000' + problem.steps.join(',');
      }

      rules.stepProblems(namesBefore, before.shown.map(function (entry) {
        return entry.step;
      })).forEach(function (problem) {
        problemsBefore[problemKey(problem)] = true;
      });
      rules.stepProblems(namesAfter, after.shown.map(function (entry) {
        return entry.step;
      })).forEach(function (problem) {
        if (!problemsBefore[problemKey(problem)]) {
          add('steps', problemKey(problem), 'Slide ' + problem.number + ', ' + quoted(problem.name) +
            ', would have the steps ' + listed(problem.steps.map(String)) +
            ' in page order, where 1 to ' + problem.steps.length + ' is expected.');
        }
      });

      // A slide that runs on into another section file and loses a page of the drawing leaves its
      // pages in that file under the old slide name.
      var slidesBefore = slidesOf(before);
      var byKey = {};

      after.all.forEach(function (entry) {
        byKey[entry.key] = entry;
      });

      Object.keys(slidesBefore).forEach(function (number) {
        var entries = slidesBefore[number];
        var drawingIds = entries.filter(function (entry) {
          return entry.drawing;
        }).map(function (entry) {
          return entry.id;
        });
        var others = entries.filter(function (entry) {
          return !entry.drawing;
        });

        if (drawingIds.length == 0 || others.length == 0) {
          return;
        }

        var numbersAfter = {};

        others.forEach(function (entry) {
          numbersAfter[byKey[entry.key].number] = true;
        });

        var kept = Object.create(null);

        after.shown.forEach(function (entry) {
          if (entry.drawing && numbersAfter[entry.number]) {
            kept[entry.id] = true;
          }
        });

        // A page that the change removes or hides leaves the slide on purpose, unless the pages of
        // the other file then keep the slide name without a page of the drawing.
        if (drawingIds.every(function (id) {
          return kept[id] || !shownAfter[id];
        }) && Object.keys(kept).length > 0) {
          return;
        }

        var bySection = {};

        others.forEach(function (entry) {
          (bySection[entry.section] = bySection[entry.section] || []).push(entry.name);
        });
        Object.keys(bySection).forEach(function (section) {
          add('runsOn', section + '\u0000' + number, 'The ' +
            (bySection[section].length > 1 ? 'pages ' : 'page ') + listed(bySection[section]) +
            ' of ' + fileName(deck.sections[section]) + ' keep the slide name ' +
            quoted(entries[0].slideName) + '.');
        });
      });
    }

    // A link that leads to a page that the change removes or hides.
    var gone = Object.create(null);
    var removed = Object.create(null);

    before.drawing.forEach(function (entry) {
      if (!entry.hidden && !shownAfter[entry.id]) {
        gone[entry.id] = entry.name;
      }
    });
    (options.removals || []).forEach(function (id) {
      removed[id] = true;
    });
    (deck.links || []).forEach(function (link) {
      if (link.target in gone && !(link.file == null && removed[link.pageId])) {
        add('links', link.target + '\u0000' + link.file + '\u0000' + link.page, 'The page ' +
          quoted(link.page) + (link.file != null ? ' of ' + String(link.file).split('/').pop() : '') +
          ' links to the page ' + quoted(gone[link.target]) + ', which the deck would no longer show.');
      }
    });

    if (deck.outOfForm && warnings.length > 0) {
      add('outOfForm', '', 'The section file is out of the form that the editor writes, so the save ' +
        'writes its other pages in that form too, and an undo leaves them so.', false);
    }

    return warnings;
  }

  // The change from the pages of the drawing after it, each with the name that the change gives
  // it, after the renames of the slides whose pages or order of pages change, with its warnings.
  // The options hold the moves, the removals, the page to select, the slide names left out of the
  // names that disappear or join, and the ids of the pages that stay a slide of their own.
  function settle(deck, proposed, options) {
    var pages = drawingPages(deck);
    var before = survey(deck, pages);
    var names = proposed.map(function (page) {
      return page.name;
    });

    if (!deck.plain) {
      var lists = {};
      var moved = survey(deck, proposed);
      var slidesBefore = slidesOf(before);
      var slidesAfter = slidesOf(moved);
      var changed = {};

      Object.keys(slidesBefore).forEach(function (number) {
        lists[keysOf(slidesBefore[number])] = true;
      });
      Object.keys(slidesAfter).forEach(function (number) {
        if (!lists[keysOf(slidesAfter[number])]) {
          changed[number] = true;
        }
      });
      moved.drawing.forEach(function (entry, index) {
        if (!entry.hidden && changed[entry.number]) {
          var split = rules.splitStep(names[index]);

          if (split.name != entry.slideName || split.step != entry.stepIndex) {
            names[index] = entry.slideName + '-' + entry.stepIndex;
          }
        }
      });
    }

    var settled = proposed.map(function (page, index) {
      var result = {id: page.id != null && page.id.indexOf(NEW_PAGE) == 0 ? null : page.id,
        name: names[index]};

      if (page.copyOf != null) {
        result.copyOf = page.copyOf;
      }

      if (page.layout != null) {
        result.layout = page.layout;
      }

      return result;
    });
    var oldNames = Object.create(null);

    pages.forEach(function (page) {
      oldNames[page.id] = page.name;
    });

    var renames = [];
    var copies = [];

    settled.forEach(function (page, index) {
      if (page.id == null) {
        var copy = {index: index, name: page.name};

        if (page.copyOf != null) {
          copy.copyOf = page.copyOf;
        } else {
          copy.layout = page.layout;
        }

        copies.push(copy);
      } else if (oldNames[page.id] != page.name) {
        renames.push({id: page.id, from: oldNames[page.id], name: page.name});
      }
    });

    var moves = (options.moves || []).filter(function (move) {
      return move.index != move.start;
    });
    var removals = options.removals || [];

    if (moves.length == 0 && copies.length == 0 && removals.length == 0 && renames.length == 0) {
      return null;
    }

    var after = survey(deck, proposed.map(function (page, index) {
      return {id: page.id, name: names[index]};
    }));
    var warnings = warningsOf(deck, before, after, options);

    return {
      pages: settled,
      moves: moves,
      copies: copies,
      removals: removals,
      renames: renames,
      select: options.select || null,
      warnings: warnings,
      asks: warnings.some(function (warning) {
        return warning.asks;
      })
    };
  }

  // The pages of the drawing with the pages from start to end moved so that the first of them is
  // at the index, as movePages of draw.io moves them.
  function movedPages(pages, start, end, index) {
    var moved = pages.slice(start, end + 1);
    var rest = pages.slice(0, start).concat(pages.slice(end + 1));

    return rest.slice(0, index).concat(moved).concat(rest.slice(index));
  }

  function copied(pages) {
    return pages.map(function (page) {
      return {id: page.id, name: page.name};
    });
  }

  // The place of a drop of the row of the page at the gap before the page of that index in the
  // drawing, or after the last page, in the left or the right half of the list, or null where the
  // drop changes nothing.  Over the steps of a slide, the steps of a slide that runs on from the
  // section file before included, the place is a step of that slide in both halves.  Elsewhere
  // the left half gives a slide and the right half a step of the slide above, when the drawing
  // has a slide above.  The place holds the gap, its level, slide or step, the slide name of a
  // step place, whether the drop asks for the name of a new slide, and the label of the line of
  // the place, such as slide or step 3 of Plot.
  function placeAt(deck, id, gap, side) {
    var block = blockOf(deck, id);
    var pages = drawingPages(deck);

    if (block == null || gap < 0 || gap > pages.length || (gap > block.start && gap <= block.end)) {
      return null;
    }

    var view = survey(deck, pages);
    var above = shownBefore(view, gap);
    var below = shownFrom(view, gap);
    var target = null;

    if (!deck.plain) {
      if (below != null && !below.starts) {
        target = below;
      } else if (above != null && side == 'right') {
        target = above;
      }
    }

    var place = {
      gap: gap,
      level: target != null ? 'step' : 'slide',
      slideName: target != null ? target.slideName : null,
      needsName: target == null && block.kind == 'step' && !deck.plain
    };
    var change = drop(deck, id, place, place.needsName ? newSlideName(deck, block.slideName) : null);

    if (change == null) {
      return null;
    }

    if (block.kind == 'hidden') {
      place.label = 'hidden page';
    } else if (target == null) {
      place.label = 'slide';
    } else {
      var landed = survey(deck, change.pages.map(function (page, index) {
        return {id: page.id != null ? page.id : NEW_PAGE + index, name: page.name};
      })).drawing[indexOfId(change.pages, id)];

      place.label = 'step ' + landed.stepIndex + ' of ' + rules.titleOf(landed.slideName);
    }

    return place;
  }

  // The change of a drop of the row of the page at a place of placeAt.  A slide or a step at a
  // step place takes the slide name of that slide, a step at a slide place takes the name given,
  // with the step 1, and a slide at a slide place and a hidden page keep their names.
  function drop(deck, id, place, name) {
    var block = blockOf(deck, id);
    var pages = drawingPages(deck);

    if (block == null || place == null || (place.gap > block.start && place.gap <= block.end)) {
      return null;
    }

    var asStep = place.level == 'step' && !deck.plain;
    var asNewSlide = place.level == 'slide' && block.kind == 'step' && !deck.plain;

    if (asNewSlide && (name == null || name === '')) {
      return null;
    }

    var count = block.end - block.start + 1;
    var index = place.gap <= block.start ? place.gap : place.gap - count;
    var proposed = movedPages(copied(pages), block.start, block.end, index);
    var view = survey(deck, pages);

    var slideName = asStep ? place.slideName : name;

    for (var offset = 0; offset < count; offset++) {
      var entry = view.drawing[block.start + offset];

      if (!entry.hidden && (asStep || asNewSlide) && entry.slideName != slideName) {
        proposed[index + offset].name = slideName + '-1';
      }
    }

    return settle(deck, proposed, {
      moves: [{start: block.start, end: block.end, index: index}],
      select: {id: id},
      own: place.level == 'slide' && block.kind != 'hidden' ?
        pages.slice(block.start, block.end + 1).map(function (page) {
          return page.id;
        }) : null
    });
  }

  // The block of the row when the row is of the kind given, or null.
  function blockOfKind(deck, id, kind) {
    var block = blockOf(deck, id);

    return block != null && block.kind == kind ? block : null;
  }

  function idsOf(pages, start, end) {
    return pages.slice(start, end + 1).map(function (page) {
      return page.id;
    });
  }

  // The removal of the pages from start to end, or null when they are every page of the file,
  // because draw.io gives a file without pages a new page.
  function removal(deck, block, exempt) {
    var pages = drawingPages(deck);

    if (block == null || block.end - block.start + 1 >= pages.length) {
      return null;
    }

    var removals = idsOf(pages, block.start, block.end);
    var proposed = copied(pages);

    proposed.splice(block.start, block.end - block.start + 1);

    return settle(deck, proposed, {removals: removals, exempt: exempt});
  }

  // The pages of the drawing with new pages inserted at the index, each a page of the deck with the
  // id of a new page.
  function withCopies(deck, index, copies) {
    var proposed = copied(drawingPages(deck));
    var ids = [];

    copies.forEach(function (copy, offset) {
      copy.id = NEW_PAGE + offset;
      ids.push(copy.id);
    });
    proposed.splice.apply(proposed, [index, 0].concat(copies));

    return {pages: proposed, ids: ids};
  }

  // Insert slide after: a copy of a layout of a template after the last step of the slide, under a
  // slide name that no page of the deck has.
  function insertSlide(deck, id, layoutName) {
    var block = blockOfKind(deck, id, 'slide');

    if (block == null) {
      return null;
    }

    var name = newSlideName(deck, rules.splitStep(layoutName).name) + '-1';
    var inserted = withCopies(deck, block.end + 1, [{name: name, layout: layoutName}]);

    return settle(deck, inserted.pages, {select: {index: block.end + 1}, own: inserted.ids});
  }

  // Duplicate slide: a copy of each page of the slide after its last step, under a slide name that
  // no page of the deck has, so that the copy is a slide of its own.  A hidden page of the slide
  // name of the slide takes the new slide name, and another hidden page keeps its name.
  function duplicateSlide(deck, id) {
    var block = blockOfKind(deck, id, 'slide');

    if (block == null) {
      return null;
    }

    var pages = drawingPages(deck);
    var base = newSlideName(deck, block.slideName);
    var copies = pages.slice(block.start, block.end + 1).map(function (page) {
      var split = rules.splitStep(rules.shownName(page.name));
      var keeps = rules.isHidden(page.name) && split.name != block.slideName;

      return {name: keeps ? page.name : withSlideName(page.name, base), copyOf: page.id};
    });
    var inserted = withCopies(deck, block.end + 1, copies);

    return settle(deck, inserted.pages, {select: {index: block.end + 1}, own: inserted.ids});
  }

  // Rename slide: each shown page of the slide, and each hidden page between them of the slide
  // name of the slide, takes the new slide name, keeping its step and its -hide.  A hidden page of
  // another slide name keeps its name.
  function renameSlide(deck, id, name) {
    var block = blockOfKind(deck, id, 'slide');

    if (block == null || deck.plain || name == null || name === '' || name == block.slideName) {
      return null;
    }

    var pages = drawingPages(deck);
    var proposed = copied(pages);
    var own = [];

    for (var index = block.start; index <= block.end; index++) {
      var pageName = pages[index].name;

      if (rules.splitStep(rules.shownName(pageName)).name == block.slideName) {
        proposed[index].name = withSlideName(pageName, name);
      }

      if (!rules.isHidden(pageName)) {
        own.push(pages[index].id);
      }
    }

    return settle(deck, proposed, {exempt: [block.slideName], own: own});
  }

  // The pages of the drawing with -hide appended to each shown page from start to end.
  function withHidden(deck, start, end) {
    var proposed = copied(drawingPages(deck));

    for (var index = start; index <= end; index++) {
      proposed[index].name = rules.hiddenName(proposed[index].name);
    }

    return proposed;
  }

  // Hide slide: -hide after the name of each shown page of the slide.
  function hideSlide(deck, id) {
    var block = blockOfKind(deck, id, 'slide');

    return block == null || deck.plain ? null :
      settle(deck, withHidden(deck, block.start, block.end), {exempt: [block.slideName]});
  }

  // Move up: the slide before the slide above it in the drawing, without renames, or null at the
  // first slide of the drawing or below the steps of a slide that runs on from the file before.
  function moveSlideUp(deck, id) {
    var block = blockOfKind(deck, id, 'slide');

    if (block == null) {
      return null;
    }

    var pages = drawingPages(deck);
    var view = survey(deck, pages);
    var above = shownBefore(view, block.start);
    var head = above == null ? -1 : view.drawing.findIndex(function (entry) {
      return !entry.hidden && entry.number == above.number && entry.starts;
    });

    if (head < 0) {
      return null;
    }

    return settle(deck, movedPages(copied(pages), block.start, block.end, head), {
      moves: [{start: block.start, end: block.end, index: head}],
      select: {id: id},
      own: idsOf(pages, block.start, block.end)
    });
  }

  // Move down: the slide after the slide below it in the drawing, without renames, or null at the
  // last slide of the drawing.
  function moveSlideDown(deck, id) {
    var block = blockOfKind(deck, id, 'slide');

    if (block == null) {
      return null;
    }

    var pages = drawingPages(deck);
    var view = survey(deck, pages);
    var below = shownFrom(view, block.end + 1);

    if (below == null) {
      return null;
    }

    var last = block.end;

    view.drawing.forEach(function (entry, index) {
      if (!entry.hidden && entry.number == below.number) {
        last = index;
      }
    });

    var index = last - (block.end - block.start);

    return settle(deck, movedPages(copied(pages), block.start, block.end, index), {
      moves: [{start: block.start, end: block.end, index: index}],
      select: {id: id},
      own: idsOf(pages, block.start, block.end)
    });
  }

  // Make steps of the slide before: the drop of the slide at the step place after the last step of
  // the slide above it in the drawing, or null without one.
  function makeStepsOfSlideBefore(deck, id) {
    var block = blockOfKind(deck, id, 'slide');

    if (block == null || deck.plain) {
      return null;
    }

    var above = shownBefore(survey(deck, drawingPages(deck)), block.start);

    return above == null ? null :
      drop(deck, id, {gap: block.start, level: 'step', slideName: above.slideName}, null);
  }

  // Delete slide: the removal of the pages of the slide, or null when they are every page of the
  // file.
  function deleteSlide(deck, id) {
    var block = blockOfKind(deck, id, 'slide');

    return block == null ? null : removal(deck, block, [block.slideName]);
  }

  // Duplicate step: a copy of the step as the next step, which renumbers the later steps.
  function duplicateStep(deck, id) {
    var block = blockOfKind(deck, id, 'step');

    if (block == null || deck.plain) {
      return null;
    }

    var pages = drawingPages(deck);
    var inserted = withCopies(deck, block.start + 1,
      [{name: block.slideName + '-1', copyOf: pages[block.start].id}]);

    return settle(deck, inserted.pages, {select: {index: block.start + 1}});
  }

  // The swap of the step with the shown page of its slide before it, by -1, or after it, by 1, in
  // the drawing, which swaps their steps, or null without one.
  function swapStep(deck, id, direction) {
    var block = blockOfKind(deck, id, 'step');

    if (block == null || deck.plain) {
      return null;
    }

    var pages = drawingPages(deck);
    var view = survey(deck, pages);
    var entry = view.drawing[block.start];
    var other = -1;

    for (var index = block.start + direction; index >= 0 && index < pages.length; index += direction) {
      if (!view.drawing[index].hidden) {
        other = view.drawing[index].number == entry.number ? index : -1;
        break;
      }
    }

    if (other < 0) {
      return null;
    }

    var first = Math.min(block.start, other);
    var second = Math.max(block.start, other);
    var proposed = copied(pages);
    var swapped = proposed[first];

    proposed[first] = proposed[second];
    proposed[second] = swapped;

    return settle(deck, proposed, {
      moves: [{start: second, end: second, index: first}, {start: first + 1, end: first + 1, index: second}],
      select: {id: id}
    });
  }

  // Move step up and Move step down.
  function moveStepUp(deck, id) {
    return swapStep(deck, id, -1);
  }

  function moveStepDown(deck, id) {
    return swapStep(deck, id, 1);
  }

  // Split into a new slide here: the step and the later steps of its slide in the drawing take the
  // new slide name, with the steps 1, 2 and so on, and the hidden pages between them keep their
  // names.
  function splitSlide(deck, id, name) {
    var block = blockOfKind(deck, id, 'step');

    if (block == null || deck.plain || name == null || name === '' || name == block.slideName) {
      return null;
    }

    var pages = drawingPages(deck);
    var view = survey(deck, pages);
    var number = view.drawing[block.start].number;
    var proposed = copied(pages);
    var own = [];

    view.drawing.forEach(function (entry, index) {
      if (index >= block.start && !entry.hidden && entry.number == number) {
        proposed[index].name = name + '-1';
        own.push(entry.id);
      }
    });

    return settle(deck, proposed, {own: own});
  }

  // Hide step: -hide after the name of the step, which renumbers the later steps.
  function hideStep(deck, id) {
    var block = blockOfKind(deck, id, 'step');

    return block == null || deck.plain ? null :
      settle(deck, withHidden(deck, block.start, block.start), {exempt: [block.slideName]});
  }

  // Delete step: the removal of the step, which renumbers the later steps.
  function deleteStep(deck, id) {
    var block = blockOfKind(deck, id, 'step');

    return block == null ? null : removal(deck, block, [block.slideName]);
  }

  // Show page: the name of the hidden page without -hide, which renumbers the shown pages of the
  // slide that the page joins, so that Hide step followed by Show page gives the names back.
  function showPage(deck, id) {
    var block = blockOfKind(deck, id, 'hidden');

    if (block == null || deck.plain) {
      return null;
    }

    var pages = drawingPages(deck);
    var proposed = copied(pages);

    proposed[block.start].name = rules.shownName(pages[block.start].name);

    return settle(deck, proposed, {});
  }

  // Duplicate page: a copy of the hidden page after it, hidden under a slide name that no page of
  // the deck has.
  function duplicatePage(deck, id) {
    var block = blockOfKind(deck, id, 'hidden');

    if (block == null) {
      return null;
    }

    var pages = drawingPages(deck);
    var inserted = withCopies(deck, block.start + 1, [{
      name: withSlideName(pages[block.start].name, newSlideName(deck, block.slideName)),
      copyOf: pages[block.start].id
    }]);

    return settle(deck, inserted.pages, {select: {index: block.start + 1}});
  }

  // Delete page: the removal of the hidden page.
  function deletePage(deck, id) {
    return removal(deck, blockOfKind(deck, id, 'hidden'), []);
  }

  return {
    blockOf: blockOf,
    placeAt: placeAt,
    drop: drop,
    newSlideName: newSlideName,
    insertSlide: insertSlide,
    duplicateSlide: duplicateSlide,
    renameSlide: renameSlide,
    hideSlide: hideSlide,
    moveSlideUp: moveSlideUp,
    moveSlideDown: moveSlideDown,
    makeStepsOfSlideBefore: makeStepsOfSlideBefore,
    deleteSlide: deleteSlide,
    duplicateStep: duplicateStep,
    moveStepUp: moveStepUp,
    moveStepDown: moveStepDown,
    splitSlide: splitSlide,
    hideStep: hideStep,
    deleteStep: deleteStep,
    showPage: showPage,
    duplicatePage: duplicatePage,
    deletePage: deletePage
  };
}

// The tests of Node.js load the file through require, while the editor, where module is
// undefined, loads it as a script.
if (typeof module == 'object' && module.exports) {
  module.exports = slideMoves;
}
