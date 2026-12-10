// The order and the names of the pages of a section file after a move of a slide, a step or a
// hidden page in the Slides list, or after an operation of the menu of a row, with the warnings
// that the change would give, for the VS Code extension yujunhuang.drawslidescode.  The functions
// whose names end in Rows give the same changes for a selection of several rows, from the page ids
// of the rows, and the change of one row is then the change of that row alone.
//
// A slide is a run of pages under one slide name, as slide-name-rules.js reads the names, and its
// row in the Slides list carries its first page, its later steps, the hidden pages between them and
// the hidden pages of its slide name after its last step.  The row of the first page of a hidden
// slide carries the hidden pages of its slide name right after it, which the list indents under it,
// and the row of another hidden page carries its own page.  A change gives the moved pages the
// slide name of their new place, and renames each shown page of a slide whose pages or whose order
// of pages it changes to <slide name>-<step>, with the place of the page among the shown pages of
// its slide as the step.  A page keeps its name when the name already gives that slide name and
// that step, such as plot for step 1 of plot.  A hidden page keeps its -hide, so it stays out of
// the deck wherever it goes.  It keeps its name as well, apart from a hidden page of the slide name
// of a slide whose shown pages take another slide name, which takes that slide name with its step
// and its -hide, as plot-3-hide gives graph-3-hide, so that it stays with the slide.  The pages of
// the other section files keep their names, because a change writes the section file of the drawing
// alone.
//
// The script numbers the deck before and after the change with numberDeck of slide-name-rules.js,
// and warns when the change makes a slide name disappear, joins two slides of one name, adds a
// name that starts two slides or a slide whose steps do not run 1, 2, 3, leaves the pages of a
// slide in a later section file under the old slide name, or removes or hides a page that a link
// leads to.  A link counts while the page that holds it stays in the deck.  The checks of the
// names compare the slide names and not the slide numbers, which a move shifts.  An operation on
// the slide or the step of a row leaves the slide name of that row out of the names that disappear
// or join, because the user removes, hides or renames that slide on purpose.  In a drawing without
// an outline, such as a template, or whose outline holds a problem, a change keeps the names of the
// pages it moves, copies or removes, and it checks the links alone.  The operations that rename
// pages give no change there.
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
//   warnings   the warnings, each with kind and text
//   asks       whether the change gives a warning, so that the change waits for a dialog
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
  // step in the drawing, the hidden pages between them included, and the hidden pages of its slide
  // name right after its last step, which the Slides list indents under it.  The first page of a
  // hidden slide, a hidden page that the list does not indent, carries the hidden pages of its
  // slide name right after it, which the list indents under it.  A step or another hidden page
  // carries its own page.  The result holds the kind of the row, slide, step or hidden, the first
  // and the last index of its pages, and its slide name, and for a hidden row whether the list
  // indents it, which makes its items those of a hidden step.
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
      slideName: entry.slideName
    };

    if (block.kind == 'slide') {
      view.drawing.forEach(function (other, otherIndex) {
        if (!other.hidden && other.number == entry.number) {
          block.end = otherIndex;
        }
      });
    }

    if (block.kind == 'hidden') {
      block.indented = isIndentedHidden(view, index);
    }

    if (block.kind == 'slide' || (block.kind == 'hidden' && !block.indented)) {
      while (block.end + 1 < view.drawing.length && view.drawing[block.end + 1].hidden &&
          view.drawing[block.end + 1].slideName == entry.slideName) {
        block.end++;
      }
    }

    return block;
  }

  // Whether the Slides list indents the hidden page of the index of the drawing as a step, as
  // rowGroups of slide-navigator.plugin.js does: after a page of its slide name, or before a shown
  // step of a slide.
  function isIndentedHidden(view, index) {
    var entry = view.drawing[index];

    if (index > 0 && view.drawing[index - 1].slideName == entry.slideName) {
      return true;
    }

    for (var next = view.all.indexOf(entry) + 1; next < view.all.length; next++) {
      if (!view.all[next].hidden) {
        return !view.all[next].starts;
      }
    }

    return false;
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

  function warning(kind, key, text) {
    return {kind: kind, key: key, text: text};
  }

  // The ids of the shown pages of the drawing in a survey, as the keys of an object.
  function shownIdsOf(view) {
    var ids = Object.create(null);

    view.drawing.forEach(function (entry) {
      if (!entry.hidden) {
        ids[entry.id] = true;
      }
    });

    return ids;
  }

  // A slide of its own, the pages of the ids given, whose first page or whose next page joins the
  // slide next to it.
  function joinWarnings(after, ownIds) {
    if (ownIds == null || ownIds.length == 0) {
      return [];
    }

    var own = Object.create(null);

    ownIds.forEach(function (id) {
      own[id] = true;
    });

    var ownShown = after.shown.filter(function (entry) {
      return entry.drawing && own[entry.id];
    });

    if (ownShown.length == 0) {
      return [];
    }

    var first = ownShown[0];
    var last = ownShown[ownShown.length - 1];
    var next = after.shown[after.shown.indexOf(last) + 1];
    var previous = after.shown[after.shown.indexOf(first) - 1];
    var found = [];

    if (!first.starts && previous != null) {
      found.push(warning('joins', first.slideName, 'The slide ' + quoted(first.slideName) +
        ' joins the slide of the same name before it.'));
    }

    if (next != null && !next.starts) {
      found.push(warning('joins', next.slideName, 'The slide ' + quoted(next.slideName) +
        ' joins the slide of the same name after it.'));
    }

    return found;
  }

  // A slide name that disappears, or whose slides join into fewer, apart from the names exempt.
  function countWarnings(before, after, exempt) {
    var countsBefore = slideCounts(before);
    var countsAfter = slideCounts(after);
    var found = [];

    Object.keys(countsBefore).forEach(function (name) {
      var count = countsAfter[name] || 0;

      if (exempt.indexOf(name) >= 0 || count >= countsBefore[name]) {
        return;
      }

      if (count == 0) {
        found.push(warning('disappears', name, 'The slide name ' + quoted(name) +
          ' disappears from the deck.'));
      } else {
        found.push(warning('joins', name, countsBefore[name] + ' slides named ' + quoted(name) +
          ' join into ' + count + '.'));
      }
    });

    return found;
  }

  function slideNamesOf(view) {
    return view.shown.map(function (entry) {
      return entry.slideName;
    });
  }

  // A name that starts two slides after the change and did not before.
  function repeatedNameWarnings(before, after) {
    var repeatedBefore = Object.create(null);

    rules.repeatedNames(slideNamesOf(before)).forEach(function (repeated) {
      repeatedBefore[repeated.name] = true;
    });

    return rules.repeatedNames(slideNamesOf(after)).filter(function (repeated) {
      return !repeatedBefore[repeated.name];
    }).map(function (repeated) {
      return warning('repeated', repeated.name, 'The name ' + quoted(repeated.name) +
        ' would start slides ' + listed(repeated.numbers.map(String)) +
        ', which the build counts as different slides.');
    });
  }

  // A slide whose steps do not run 1, 2, 3 after the change and did before.
  function stepWarnings(before, after) {
    function problemKey(problem) {
      return problem.name + '\u0000' + problem.steps.join(',');
    }

    function problemsOf(view) {
      return rules.stepProblems(slideNamesOf(view), view.shown.map(function (entry) {
        return entry.step;
      }));
    }

    var problemsBefore = Object.create(null);

    problemsOf(before).forEach(function (problem) {
      problemsBefore[problemKey(problem)] = true;
    });

    return problemsOf(after).filter(function (problem) {
      return !problemsBefore[problemKey(problem)];
    }).map(function (problem) {
      return warning('steps', problemKey(problem), 'Slide ' + problem.number + ', ' +
        quoted(problem.name) + ', would have the steps ' + listed(problem.steps.map(String)) +
        ' in the order of the list, where 1 to ' + problem.steps.length + ' is expected.');
    });
  }

  // A slide that runs on into another section file and loses a page of the drawing, which leaves
  // its pages in that file under the old slide name.  The pages of other files that all come before
  // the pages of the drawing still start the slide, so they keep it whole.
  function runOnWarnings(deck, before, after, shownAfter) {
    var slidesBefore = slidesOf(before);
    var byKey = {};
    var found = [];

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

      var firstOfDrawing = entries.findIndex(function (entry) {
        return entry.drawing;
      });

      if (drawingIds.length == 0 || others.length == 0 ||
        entries.indexOf(others[others.length - 1]) < firstOfDrawing) {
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
        var several = bySection[section].length > 1;

        found.push(warning('runsOn', section + '\u0000' + number, 'The ' +
          (several ? 'slides ' : 'slide ') + listed(bySection[section]) + ' of ' +
          fileName(deck.sections[section]) + (several ? ' keep' : ' keeps') + ' the slide name ' +
          quoted(entries[0].slideName) + '.'));
      });
    });

    return found;
  }

  // A link that leads to a page that the change removes or hides, from a page that the deck still
  // shows after the change.
  function linkWarnings(deck, before, shownAfter) {
    var gone = Object.create(null);

    before.drawing.forEach(function (entry) {
      if (!entry.hidden && !shownAfter[entry.id]) {
        gone[entry.id] = entry.name;
      }
    });

    return (deck.links || []).filter(function (link) {
      return link.target in gone && (link.file != null || shownAfter[link.pageId]);
    }).map(function (link) {
      return warning('links', link.target + '\u0000' + link.file + '\u0000' + link.page, 'The slide ' +
        quoted(link.page) + (link.file != null ? ' of ' + String(link.file).split('/').pop() : '') +
        ' links to the slide ' + quoted(gone[link.target]) + ', which the deck would no longer show.');
    });
  }

  // The warnings of a change, from the surveys before and after it, each once by its kind and its
  // key.  The options name the slide names to leave out of the names that disappear or join, and
  // the ids of the pages that stay a slide of their own.
  function warningsOf(deck, before, after, options) {
    var shownAfter = shownIdsOf(after);
    var found = deck.plain ? [] : [].concat(
      joinWarnings(after, options.own),
      countWarnings(before, after, options.exempt || []),
      repeatedNameWarnings(before, after),
      stepWarnings(before, after),
      runOnWarnings(deck, before, after, shownAfter)
    );
    var seen = Object.create(null);
    var warnings = [];

    found.concat(linkWarnings(deck, before, shownAfter)).forEach(function (each) {
      if (!seen[each.kind + '\u0000' + each.key]) {
        seen[each.kind + '\u0000' + each.key] = true;
        warnings.push({kind: each.kind, text: each.text});
      }
    });

    return warnings;
  }

  // The names of the proposed pages after the renames of the slides whose pages or order of pages
  // change: each shown page of such a slide takes <slide name>-<step>, unless its name already
  // gives that slide name and that step.
  function renamedNames(deck, before, proposed) {
    var names = proposed.map(function (page) {
      return page.name;
    });

    if (deck.plain) {
      return names;
    }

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

    return names;
  }

  // The pages of a change, each with its id, or null for a new page, its name, and copyOf or
  // layout for a new page.
  function settledPages(proposed, names) {
    return proposed.map(function (page, index) {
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
  }

  // The new pages and the new names that take the pages of the drawing to the settled pages.
  function copiesAndRenames(pages, settled) {
    var oldNames = Object.create(null);
    var copies = [];
    var renames = [];

    pages.forEach(function (page) {
      oldNames[page.id] = page.name;
    });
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

    return {copies: copies, renames: renames};
  }

  // The change from the pages of the drawing after it, each with the name that the change gives
  // it, after the renames of the slides whose pages or order of pages change, with its warnings.
  // The options hold the moves, the removals, the page to select, the slide names left out of the
  // names that disappear or join, and the ids of the pages that stay a slide of their own.
  function settle(deck, proposed, options) {
    var pages = drawingPages(deck);
    var before = survey(deck, pages);
    var names = renamedNames(deck, before, proposed);
    var settled = settledPages(proposed, names);
    var edits = copiesAndRenames(pages, settled);
    var moves = (options.moves || []).filter(function (move) {
      return move.index != move.start;
    });
    var removals = options.removals || [];

    if (moves.length == 0 && edits.copies.length == 0 && removals.length == 0 &&
      edits.renames.length == 0) {
      return null;
    }

    var after = survey(deck, proposed.map(function (page, index) {
      return {id: page.id, name: names[index]};
    }));
    var warnings = warningsOf(deck, before, after, options);

    return {
      pages: settled,
      moves: moves,
      copies: edits.copies,
      removals: removals,
      renames: edits.renames,
      select: options.select || null,
      warnings: warnings,
      asks: warnings.length > 0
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
  // step place, whether the drop asks for the name of a new slide, the label of the line of the
  // place, such as slide after Intro, new slide after Plot or step 3 of Plot, and for a step place
  // slideIds, the ids of the shown pages of the slide that the drop joins.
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

    // A gap before the hidden pages of the slide name of the slide above, which the slide carries
    // after its last step, lies inside that slide, so both halves drop the row as a step there.
    var isInsideSlide = above != null && gap < view.drawing.length;

    for (var inside = view.drawing.indexOf(above) + 1; isInsideSlide && inside <= gap; inside++) {
      isInsideSlide = view.drawing[inside].hidden && view.drawing[inside].slideName == above.slideName;
    }

    if (!deck.plain) {
      if (below != null && !below.starts) {
        target = below;
      } else if (above != null && (side == 'right' || isInsideSlide)) {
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

    // The title of the slide of the shown page above the gap, the dragged pages left out.
    var afterTitle = null;

    for (var before = gap - 1; before >= 0 && afterTitle == null; before--) {
      if ((before < block.start || before > block.end) && !view.drawing[before].hidden) {
        afterTitle = rules.titleOf(view.drawing[before].slideName);
      }
    }

    if (block.kind == 'hidden') {
      place.label = afterTitle != null ? 'hidden slide after ' + afterTitle : 'hidden slide first';
    } else if (target == null) {
      place.label = (place.needsName ? 'new slide' : 'slide') +
        (afterTitle != null ? ' after ' + afterTitle : ', first');
    } else {
      var landed = survey(deck, change.pages.map(function (page, index) {
        return {id: page.id != null ? page.id : NEW_PAGE + index, name: page.name};
      })).drawing[indexOfId(change.pages, id)];

      place.label = 'step ' + landed.stepIndex + ' of ' + rules.titleOf(landed.slideName);
      place.slideIds = slideIdsAround(view, indexOfId(pages, target.id));
    }

    return place;
  }

  // The ids of the shown pages of the drawing of the slide that holds the page of the index: from
  // its first page to the page before the next slide.
  function slideIdsAround(view, index) {
    var start = index;

    while (start > 0 && !(view.drawing[start].starts && !view.drawing[start].hidden)) {
      start--;
    }

    var ids = [];

    for (var at = start; at < view.drawing.length; at++) {
      var entry = view.drawing[at];

      if (at > start && entry.starts && !entry.hidden) {
        break;
      }

      if (!entry.hidden) {
        ids.push(entry.id);
      }
    }

    return ids;
  }

  // The change of a drop of the row of the page at a place of placeAt.  A slide or a step at a
  // step place takes the slide name of that slide, a step at a slide place takes the name given,
  // with the step 1, and a slide at a slide place and a hidden page keep their names.  The hidden
  // pages of the slide name of a slide at a step place take the slide name of that slide, keeping
  // their step and their -hide, as Rename slide gives them.  The slide
  // names of exempt, such as the name that an item of the menu renames on purpose, give no warning
  // when they disappear.
  function drop(deck, id, place, name, exempt) {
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
      } else if (entry.hidden && asStep && block.kind == 'slide' &&
          entry.slideName == block.slideName && block.slideName != slideName) {
        proposed[index + offset].name = withSlideName(pages[block.start + offset].name, slideName);
      }
    }

    return settle(deck, proposed, {
      moves: [{start: block.start, end: block.end, index: index}],
      select: {id: id},
      exempt: exempt || [],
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
    var withIds = copies.map(function (copy, offset) {
      return {id: NEW_PAGE + offset, name: copy.name, copyOf: copy.copyOf, layout: copy.layout};
    });

    proposed.splice.apply(proposed, [index, 0].concat(withIds));

    return {pages: proposed, ids: withIds.map(function (copy) {
      return copy.id;
    })};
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
  // name of the slide takes the new slide name, and a hidden page of another slide name takes a
  // slide name that no page of the deck has, as Duplicate page names a copy, so that no two pages
  // share a name.
  function duplicateSlide(deck, id) {
    var block = blockOfKind(deck, id, 'slide');

    if (block == null) {
      return null;
    }

    var pages = drawingPages(deck);
    var base = newSlideName(deck, block.slideName);
    var copies = pages.slice(block.start, block.end + 1).map(function (page) {
      var split = rules.splitStep(rules.shownName(page.name));
      var other = rules.isHidden(page.name) && split.name != block.slideName;

      return {name: withSlideName(page.name, other ? newSlideName(deck, split.name) : base),
        copyOf: page.id};
    });
    var inserted = withCopies(deck, block.end + 1, copies);

    return settle(deck, inserted.pages, {select: {index: block.end + 1}, own: inserted.ids});
  }

  // The id of the first page of the slide of the shown page of the id, in the drawing, or null for a
  // slide that starts in the section file before or for a hidden page.
  function slideStartOf(deck, id) {
    var pages = drawingPages(deck);
    var index = indexOfId(pages, id);

    if (index < 0) {
      return null;
    }

    var view = survey(deck, pages);
    var entry = view.drawing[index];

    if (entry.hidden) {
      return null;
    }

    for (var before = index; before >= 0; before--) {
      var other = view.drawing[before];

      if (!other.hidden && other.number == entry.number && other.starts) {
        return pages[before].id;
      }
    }

    return null;
  }

  // Rename slide: the slide of the page of the id, the first page of the slide or one of its steps.
  // Each shown page of the slide, and each hidden page of the slide name of the slide between them
  // or after its last step, takes the new slide name, keeping its step and its -hide.  A hidden page
  // of another slide name keeps its name.
  function renameSlide(deck, id, name) {
    var block = blockOfKind(deck, slideStartOf(deck, id), 'slide');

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

  // Move down: the slide after the slide below it in the drawing, its hidden last steps included,
  // without renames, or null at the last slide of the drawing.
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

    if (below.starts) {
      last = blockOf(deck, below.id).end;
    }

    var index = last - (block.end - block.start);

    return settle(deck, movedPages(copied(pages), block.start, block.end, index), {
      moves: [{start: block.start, end: block.end, index: index}],
      select: {id: id},
      own: idsOf(pages, block.start, block.end)
    });
  }

  // Make steps of the slide before: the drop of the slide at the step place after the last step of
  // the slide above it in the drawing, or null without one.  The slide name of the slide is the
  // name that the item renames, so its disappearance gives no warning.
  function makeStepsOfSlideBefore(deck, id) {
    var block = blockOfKind(deck, id, 'slide');

    if (block == null || deck.plain) {
      return null;
    }

    var above = shownBefore(survey(deck, drawingPages(deck)), block.start);

    return above == null ? null :
      drop(deck, id, {gap: block.start, level: 'step', slideName: above.slideName}, null, [block.slideName]);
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
  // new slide name, with the steps 1, 2 and so on.  Each hidden page of the slide name of the slide
  // after the step, between the later steps or after the last step, which the slide carries, takes
  // the new slide name, keeping its step and its -hide.  The other hidden pages keep their names.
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

    var last = block.start;

    view.drawing.forEach(function (entry, index) {
      if (index >= block.start && !entry.hidden && entry.number == number) {
        proposed[index].name = name + '-1';
        own.push(entry.id);
        last = index;
      }
    });

    for (var index = block.start + 1; index < pages.length && (index <= last ||
        (view.drawing[index].hidden && view.drawing[index].slideName == block.slideName)); index++) {
      if (view.drawing[index].hidden && view.drawing[index].slideName == block.slideName) {
        proposed[index].name = withSlideName(pages[index].name, name);
      }
    }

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

  // Show slide or Show step: the names of the pages of the hidden row without -hide, which
  // renumbers the shown pages of the slide that the pages join.  Hide step followed by Show step
  // gives the names back, and so does Hide slide followed by Show slide on a slide without hidden
  // pages, since the names after Hide slide keep no mark of a page that was hidden before.
  function showPage(deck, id) {
    var block = blockOfKind(deck, id, 'hidden');

    if (block == null || deck.plain) {
      return null;
    }

    var pages = drawingPages(deck);
    var proposed = copied(pages);

    for (var index = block.start; index <= block.end; index++) {
      proposed[index].name = rules.shownName(pages[index].name);
    }

    return settle(deck, proposed, {});
  }

  // Duplicate hidden slide or Duplicate hidden step: a copy of the pages of the hidden row after
  // them, hidden under one slide name that no page of the deck has.
  function duplicatePage(deck, id) {
    var block = blockOfKind(deck, id, 'hidden');

    if (block == null) {
      return null;
    }

    var pages = drawingPages(deck);
    var base = newSlideName(deck, block.slideName);
    var copies = pages.slice(block.start, block.end + 1).map(function (page) {
      return {name: withSlideName(page.name, base), copyOf: page.id};
    });
    var inserted = withCopies(deck, block.end + 1, copies);

    return settle(deck, inserted.pages, {select: {index: block.end + 1}});
  }

  // Delete hidden slide or Delete hidden step: the removal of the pages of the hidden row.
  function deletePage(deck, id) {
    return removal(deck, blockOfKind(deck, id, 'hidden'), []);
  }

  // The changes of several rows of a selection of the Slides list.

  // The blocks of the rows of the ids, each with the id of its row, in the order of the drawing.  A
  // row that the block of another row of the ids carries, such as a step of a selected slide, is
  // left out, and so is an id of no page of the drawing.
  function rowBlocks(deck, ids) {
    var blocks = [];

    (ids || []).forEach(function (id) {
      var block = blockOf(deck, id);

      if (block != null) {
        block.id = id;
        blocks.push(block);
      }
    });
    blocks.sort(function (first, second) {
      return first.start - second.start || second.end - first.end;
    });

    return blocks.filter(function (block, index) {
      return !blocks.slice(0, index).some(function (other) {
        return other.start <= block.start && block.end <= other.end;
      });
    });
  }

  // Whether the index of the drawing lies in one of the blocks.
  function isInBlocks(blocks, index) {
    return blocks.some(function (block) {
      return index >= block.start && index <= block.end;
    });
  }

  // The moves of movePages of draw.io that take the pages of the first ids to the order of the
  // second, which hold the same ids: each move brings the longest run of pages that the second
  // order holds next at its place, from the first page that differs.
  function movesBetween(fromIds, toIds) {
    var order = fromIds.slice();
    var found = [];

    for (var index = 0; index < toIds.length; index++) {
      if (order[index] == toIds[index]) {
        continue;
      }

      var start = order.indexOf(toIds[index], index + 1);
      var length = 1;

      while (start + length < order.length && index + length < toIds.length &&
          order[start + length] == toIds[index + length]) {
        length++;
      }

      found.push({start: start, end: start + length - 1, index: index});
      order = movedPages(order, start, start + length - 1, index);
    }

    return found;
  }

  // The deck with other pages of the drawing.
  function withDrawingPages(deck, pages) {
    var sections = deck.sections.slice();

    sections[deck.current] = {name: sections[deck.current].name, file: sections[deck.current].file,
      pages: pages};

    return {sections: sections, current: deck.current, plain: deck.plain, links: deck.links};
  }

  // The slide names of the slides and the steps of the blocks, which an operation on its own rows
  // removes, hides or renames on purpose.
  function ownSlideNames(blocks) {
    return blocks.filter(function (block) {
      return block.kind != 'hidden';
    }).map(function (block) {
      return block.slideName;
    });
  }

  // The place of a drop of the selected rows of the ids at the gap before the page of that index in
  // the drawing, or after the last page, in the left or the right half of the list, as placeAt gives
  // the place of one row.  The pages of the rows are left out of the pages around the gap, so a gap
  // between two selected rows takes the place of the rows next to them.  A selection that holds a
  // step asks for the name of a new slide at a slide place, which every selected step takes.  The
  // label counts the rows, such as 3 rows as slides after Intro or 2 rows as steps of Plot.  The
  // place of one row is the place of placeAt.
  function placeAtRows(deck, ids, gap, side) {
    var blocks = rowBlocks(deck, ids);
    var pages = drawingPages(deck);

    if (blocks.length == 1) {
      return placeAt(deck, blocks[0].id, gap, side);
    }

    if (blocks.length == 0 || gap < 0 || gap > pages.length || blocks.some(function (block) {
      return gap > block.start && gap <= block.end;
    })) {
      return null;
    }

    var view = survey(deck, pages);
    var above = null;
    var below = null;

    for (var before = gap - 1; before >= 0 && above == null; before--) {
      if (!isInBlocks(blocks, before) && !view.drawing[before].hidden) {
        above = view.drawing[before];
      }
    }

    for (var after = gap; after < pages.length && below == null; after++) {
      if (!isInBlocks(blocks, after) && !view.drawing[after].hidden) {
        below = view.drawing[after];
      }
    }

    // A gap before the hidden pages of the slide name of the slide above lies inside that slide:
    // the pages from the slide above to the first page after the gap that no row carries, the
    // pages of the rows left out, are hidden pages of that slide name.
    var isInsideSlide = above != null;
    var reachesPastGap = false;

    for (var inside = view.drawing.indexOf(above) + 1; isInsideSlide && !reachesPastGap &&
        inside < view.drawing.length; inside++) {
      if (!isInBlocks(blocks, inside)) {
        isInsideSlide = view.drawing[inside].hidden && view.drawing[inside].slideName == above.slideName;
        reachesPastGap = inside >= gap;
      }
    }

    isInsideSlide = isInsideSlide && reachesPastGap;

    var target = null;

    if (!deck.plain) {
      if (below != null && !below.starts) {
        target = below;
      } else if (above != null && (side == 'right' || isInsideSlide)) {
        target = above;
      }
    }

    var place = {
      gap: gap,
      level: target != null ? 'step' : 'slide',
      slideName: target != null ? target.slideName : null,
      needsName: target == null && !deck.plain && blocks.some(function (block) {
        return block.kind == 'step';
      })
    };
    var name = place.needsName ? newSlideName(deck, blocks[0].slideName) : null;

    if (dropRows(deck, ids, place, name) == null) {
      return null;
    }

    var count = blocks.length + ' rows';

    if (target != null) {
      place.label = count + ' as steps of ' + rules.titleOf(target.slideName);
      place.slideIds = slideIdsAround(view, indexOfId(pages, target.id));
    } else {
      place.label = count + ' as slides' + (above != null ? ' after ' + rules.titleOf(above.slideName) :
        ', first');
    }

    return place;
  }

  // The change of a drop of the selected rows of the ids at a place of placeAtRows: the pages of the
  // rows, in the order of the drawing, take the place of the gap.  At a step place, each shown page
  // that the rows carry takes the slide name of that slide, and a hidden page of the slide name of a
  // selected slide takes it as well, keeping its step and its -hide.  At a slide place, the slides
  // and the hidden pages keep their names, and each selected step takes the name given, with the
  // step 1.  The change shows the page of the first id.  The drop of one row is the drop of drop.
  function dropRows(deck, ids, place, name) {
    var blocks = rowBlocks(deck, ids);
    var pages = drawingPages(deck);

    if (blocks.length == 1) {
      return drop(deck, blocks[0].id, place, name);
    }

    if (blocks.length == 0 || place == null || blocks.some(function (block) {
      return place.gap > block.start && place.gap <= block.end;
    })) {
      return null;
    }

    var asStep = place.level == 'step' && !deck.plain;
    var hasStep = blocks.some(function (block) {
      return block.kind == 'step';
    });

    if (place.level == 'slide' && hasStep && !deck.plain && (name == null || name === '')) {
      return null;
    }

    var view = survey(deck, pages);
    var proposed = copied(pages);
    var slideName = asStep ? place.slideName : name;
    var own = [];

    blocks.forEach(function (block) {
      for (var index = block.start; index <= block.end; index++) {
        var entry = view.drawing[index];
        var takesName = !deck.plain && !entry.hidden && (asStep || block.kind == 'step');

        if (takesName && entry.slideName != slideName) {
          proposed[index].name = slideName + '-1';
        } else if (entry.hidden && asStep && block.kind == 'slide' &&
            entry.slideName == block.slideName && block.slideName != slideName) {
          proposed[index].name = withSlideName(pages[index].name, slideName);
        }

        if (block.kind != 'hidden') {
          own.push(pages[index].id);
        }
      }
    });

    var moved = proposed.filter(function (page, index) {
      return isInBlocks(blocks, index);
    });
    var rest = proposed.filter(function (page, index) {
      return !isInBlocks(blocks, index);
    });
    var at = rest.filter(function (page) {
      return indexOfId(pages, page.id) < place.gap;
    }).length;
    var ordered = rest.slice(0, at).concat(moved).concat(rest.slice(at));
    var idsOfPages = function (list) {
      return list.map(function (page) {
        return page.id;
      });
    };

    return settle(deck, ordered, {
      moves: movesBetween(idsOfPages(pages), idsOfPages(ordered)),
      select: {id: ids[0]},
      exempt: [],
      own: place.level == 'slide' ? own : null
    });
  }

  // The change of an operation of one row on each block, from the last block to the first, so that
  // each operation leaves the pages of the blocks before it in place.  The operation of a block is
  // the function of change of operations for the kind of the block, slide, step or hidden, or none
  // for a kind it leaves out.  Each operation reads the pages that the operations before it give,
  // so that the names it gives differ from those of their copies, and the change is settled once
  // against the pages of the drawing.  The change shows the first new page, and else the page that
  // the options select.
  function chainedChange(deck, blocks, operations, options) {
    // The id of a new page between two operations, which settle keeps, unlike the id of a new page.
    var CHAINED_PAGE = '\u0000chained-page-';
    var current = deck;
    var copiesOf = Object.create(null);
    var newPages = 0;
    var isChanged = false;

    blocks.slice().reverse().forEach(function (block) {
      var operation = operations[block.kind];
      var change = operation != null ? operation(current, block.id) : null;

      if (change == null) {
        return;
      }

      isChanged = true;
      current = withDrawingPages(current, change.pages.map(function (page) {
        if (page.id != null) {
          return {id: page.id, name: page.name};
        }

        var id = CHAINED_PAGE + newPages++;

        copiesOf[id] = {copyOf: page.copyOf, layout: page.layout};

        return {id: id, name: page.name};
      }));
    });

    if (!isChanged) {
      return null;
    }

    var proposed = drawingPages(current).map(function (page) {
      var copy = copiesOf[page.id];

      return copy != null ? {id: NEW_PAGE + page.id, name: page.name, copyOf: copy.copyOf,
        layout: copy.layout} : {id: page.id, name: page.name};
    });
    var kept = Object.create(null);

    proposed.forEach(function (page) {
      kept[page.id] = true;
    });

    var firstNew = proposed.findIndex(function (page) {
      return page.id.indexOf(NEW_PAGE) == 0;
    });

    return settle(deck, proposed, {
      removals: drawingPages(deck).filter(function (page) {
        return !kept[page.id];
      }).map(function (page) {
        return page.id;
      }),
      select: firstNew >= 0 ? {index: firstNew} : options.select || null,
      exempt: options.exempt || []
    });
  }

  // Duplicate of the selected rows: Duplicate slide, Duplicate step and Duplicate hidden slide or
  // step on each row, so that each copy follows its row.
  function duplicateRows(deck, ids) {
    return chainedChange(deck, rowBlocks(deck, ids),
      {slide: duplicateSlide, step: duplicateStep, hidden: duplicatePage}, {});
  }

  // Hide of the selected rows: -hide after the name of each shown page of the selected slides and
  // steps, and a selected hidden row as it is.
  function hideRows(deck, ids) {
    var blocks = rowBlocks(deck, ids).filter(function (block) {
      return block.kind != 'hidden';
    });

    if (blocks.length == 0 || deck.plain) {
      return null;
    }

    var proposed = copied(drawingPages(deck));

    blocks.forEach(function (block) {
      for (var index = block.start; index <= block.end; index++) {
        proposed[index].name = rules.hiddenName(proposed[index].name);
      }
    });

    return settle(deck, proposed, {exempt: ownSlideNames(blocks)});
  }

  // Show of the selected rows: the names of the pages of each selected hidden row without -hide,
  // and a selected slide or step as it is.
  function showRows(deck, ids) {
    var blocks = rowBlocks(deck, ids).filter(function (block) {
      return block.kind == 'hidden';
    });

    if (blocks.length == 0 || deck.plain) {
      return null;
    }

    var proposed = copied(drawingPages(deck));

    blocks.forEach(function (block) {
      for (var index = block.start; index <= block.end; index++) {
        proposed[index].name = rules.shownName(proposed[index].name);
      }
    });

    return settle(deck, proposed, {});
  }

  // Delete of the selected rows: the removal of the pages of every selected row, or null when they
  // are every page of the file, because draw.io gives a file without pages a new page.
  function deleteRows(deck, ids) {
    var blocks = rowBlocks(deck, ids);
    var pages = drawingPages(deck);

    if (blocks.length == 0) {
      return null;
    }

    var removals = [];
    var proposed = [];

    pages.forEach(function (page, index) {
      if (isInBlocks(blocks, index)) {
        removals.push(page.id);
      } else {
        proposed.push({id: page.id, name: page.name});
      }
    });

    return proposed.length == 0 ? null :
      settle(deck, proposed, {removals: removals, exempt: ownSlideNames(blocks)});
  }

  return {
    blockOf: blockOf,
    placeAt: placeAt,
    drop: drop,
    newSlideName: newSlideName,
    insertSlide: insertSlide,
    duplicateSlide: duplicateSlide,
    renameSlide: renameSlide,
    slideStartOf: slideStartOf,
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
    deletePage: deletePage,
    rowBlocks: rowBlocks,
    placeAtRows: placeAtRows,
    dropRows: dropRows,
    duplicateRows: duplicateRows,
    hideRows: hideRows,
    showRows: showRows,
    deleteRows: deleteRows
  };
}

// The tests of Node.js load the file through require, while the editor, where module is
// undefined, loads it as a script.
if (typeof module == 'object' && module.exports) {
  module.exports = slideMoves;
}
