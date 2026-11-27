// The rules of the names of the pages and of the section files of a deck of the VS Code extension
// yujunhuang.drawslidescode, which number the slides and give each slide its title.
//
// The header of src/deck/deckFiles.ts of the extension explains the names of a deck, and in short:
// a page named point-wise-probability-2 shows step 2 of the slide point-wise-probability, and a
// name that ends in no -<step> is step 1.  Pages that follow one another under one name are one
// slide with one number, also when the steps run on into the next section file.  A page whose name
// ends in -hide takes no number.  A section file whose name contains backup-slides holds backup
// slides, which go on with the numbers and stay out of the total: in a deck of 40 slides and 14
// backup slides, %slide%/%slides% reads 20/40 on a slide of the talk and 41/40-54 on the first
// backup slide.
//
// The build of the extension, src/deck/deckFiles.ts and src/deck/deckAssembly.ts, bundles this file
// through require and numbers the slides of the HTML file and of the PDF with these rules.  The
// plugins of the editor number the slides of the deck with the same rules, so that the editor and
// the built formats give a slide one number and one title.
//
// The extension loads this file before insert-slide.plugin.js, and the script defines the one
// global function slideNameRules, which returns the rules on plain strings and arrays.
//
// Yujun Huang grants an additional permission for this file under section 7 of the GNU General
// Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
function slideNameRules() {
  var STEP = /^(.+)-(\d+)$/;
  var HIDDEN = '-hide';
  var BACKUP = 'backup-slides';
  var SLIDE_TOKEN = '%slide%';
  var SLIDES_TOKEN = '%slides%';

  // The name of the slide that a page shows a step of, and the step, the final number of the name
  // or else 1.
  function splitStep(pageName) {
    var match = STEP.exec(pageName);

    return match != null ? {name: match[1], step: parseInt(match[2], 10)} :
      {name: pageName, step: 1};
  }

  // Whether the page stays out of the deck, its name ending in -hide.
  function isHidden(pageName) {
    return pageName.slice(-HIDDEN.length) == HIDDEN;
  }

  // Whether the section file holds backup slides, its name containing backup-slides.
  function isBackupSection(sectionName) {
    return sectionName.indexOf(BACKUP) >= 0;
  }

  // Whether each page starts a slide, given the slide names of the shown pages of the whole deck in
  // order: its slide name differs from the one of the page before it.
  function slideStarts(slideNames) {
    return slideNames.map(function (name, index) {
      return index == 0 || name != slideNames[index - 1];
    });
  }

  // The slide number of each page, given the slide names of the shown pages of the whole deck in
  // order, and the total with the backup slides.
  function numberSlides(slideNames) {
    var numbers = [];
    var number = 0;

    slideStarts(slideNames).forEach(function (start) {
      number += start ? 1 : 0;
      numbers.push(number);
    });

    return {numbers: numbers, total: number};
  }

  // The number of slides outside the backup sections, given the slide number of each shown page and
  // whether the page is a backup slide, which is the total that the deck shows.
  function mainTotal(numbers, backupFlags) {
    var seen = {};
    var count = 0;

    numbers.forEach(function (number, index) {
      if (!backupFlags[index] && !seen[number]) {
        seen[number] = true;
        count++;
      }
    });

    return count;
  }

  // The texts that %slide% and %slides% take on a slide: its number, and the total, followed on a
  // backup slide by the total with the backup slides.
  function numberLabels(number, total, everything, isBackup) {
    return {slide: String(number), slides: isBackup ? total + '-' + everything : String(total)};
  }

  // The text with %slide% and %slides% replaced by the labels of numberLabels.
  function fillNumbers(text, labels) {
    return text.split(SLIDE_TOKEN).join(labels.slide).split(SLIDES_TOKEN).join(labels.slides);
  }

  // A title read from a slide name or a section name: point-wise-probability becomes
  // Point wise probability.
  function titleOf(name) {
    var words = name.replace(/-/g, ' ').trim();

    return words.slice(0, 1).toUpperCase() + words.slice(1) || name;
  }

  return {
    splitStep: splitStep,
    isHidden: isHidden,
    isBackupSection: isBackupSection,
    slideStarts: slideStarts,
    numberSlides: numberSlides,
    mainTotal: mainTotal,
    numberLabels: numberLabels,
    fillNumbers: fillNumbers,
    titleOf: titleOf
  };
}

// The build of the extension bundles the file through require, while the editor, where module is
// undefined, loads it as a script.
if (typeof module == 'object' && module.exports) {
  module.exports = slideNameRules;
}
