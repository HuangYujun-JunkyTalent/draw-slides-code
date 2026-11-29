// The messages between the extension DrawSlidesCode and its slide plugins, in a file of the fork
// alone, so that the unions of types.d.ts, which upstream extends with its own messages, name them
// in one place each.

/** The actions that the extension sends the slide plugins. */
declare type DrawSlidesCodeAction =
    | SlideTemplatesAction
    | SlideSettingsAction
    | StyleUseAction
    | DeckOutlineAction
    | ExportNumbersAction
    | SelectPageAction
    | SectionPagesAction;

/** The events that the slide plugins send the extension. */
declare type DrawSlidesCodeEvent =
    | DeckColorEditEvent
    | DeckStyleEditEvent
    | SlidePositionEvent
    | ExportNumbersEvent
    | OpenSlideEvent
    | SectionPagesEvent;

/** The pages of the templates of a deck, for insert-slide.plugin.js. */
declare interface SlideTemplatesAction {
    action: "drawSlidesCodeTemplates";
    templates: { name: string; pages: { name: string; xml: string }[] }[];
}

/**
 * The settings of a deck that the slide plugins follow without a reload, as the extension gives
 * them in `window.drawSlidesCodeSettings` and again after a change: the valid colors of
 * `drawSlidesCode.colors` in the order of the setting, the same colors as definitions of MathJax,
 * presets and names of the color picker, the swatches, the list styles and the markers of the
 * menu List style, with each name of a color replaced by its value, the styles of the deck, and the
 * size of the undo history.
 */
declare interface SlideSettingsAction {
    action: "drawSlidesCodeSettings";
    settings: {
        colors: { name: string; value: string }[];
        listStyles: SlideListStyles;
        listMarkers: [string, string][];
        mathDefinitions: string;
        presetColors: string[];
        colorNames: Record<string, string>;
        colorSchemes: {
            title?: string;
            fill?: string;
            stroke?: string;
            gradient?: string;
            font?: string;
        }[][];
        /**
         * The styles of `drawSlidesCode.deckStyles`, each with its kind of geometry, such as `wire`,
         * `rectangle` or `ellipse`, in the order of the setting.
         */
        styles: { kind: string; name: string; style: string }[];
        /** The number of edits that the undo history keeps, from `drawSlidesCode.undoHistorySize`. */
        undoHistorySize: number;
    };
}

/**
 * An edit of the colors of a deck, which `deck-colors-section.plugin.js` sends and the extension
 * writes into `drawSlidesCode.colors`: `set` gives a color, new or not, its value `#RRGGBB`,
 * `rename` gives a color a new name, and `remove` takes a color out.
 */
declare type DeckColorEdit =
    | { operation: "set"; name: string; value: string }
    | { operation: "rename"; name: string; newName: string }
    | { operation: "remove"; name: string };

declare type DeckColorEditEvent = { event: "drawSlidesCodeEditColor" } & DeckColorEdit;

/**
 * An edit of the styles of a deck, which `deck-styles-section.plugin.js` sends and the extension
 * writes into `drawSlidesCode.deckStyles`: `set` gives a style of a kind, new or not, its style
 * string, and the cells linked to a style that exists take the change, `rename` gives a style a
 * new name, and `remove` takes a style out and leaves its keys in the cells linked to it.
 */
declare type DeckStyleEdit =
    | { operation: "set"; kind: string; name: string; style: string }
    | { operation: "rename"; name: string; newName: string }
    | { operation: "remove"; name: string };

declare type DeckStyleEditEvent = { event: "drawSlidesCodeEditStyle" } & DeckStyleEdit;

/**
 * The edit of the cells linked to a style that an edit of the styles makes, which the extension
 * sends to each open drawing of the deck, so that `deck-styles-section.plugin.js` applies it to
 * every page of the drawing, also to a cell linked since the drawing was loaded: `update` writes
 * the change of the style from `before` to `after`, `rename` gives the links the new name, and
 * `remove` takes the links out.
 */
declare interface StyleUseAction {
    action: "drawSlidesCodeStyleUse";
    edit:
        | { operation: "update"; name: string; before: string; after: string }
        | { operation: "rename"; name: string; newName: string }
        | { operation: "remove"; name: string };
}

/** The setting `drawSlidesCode.listStyles`. */
declare interface SlideListStyles {
    itemGap: string;
    bulleted: SlideListLevelStyle[];
    numbered: SlideListLevelStyle[];
}

/** The style of one level of a list, as the setting `drawSlidesCode.listStyles` gives it. */
declare interface SlideListLevelStyle {
    indent: string;
    marker: string;
    color?: string;
    size?: string;
}

/**
 * The deck as saved on disk, which the extension sends each editor of a section file of the deck at
 * the event init of draw.io, and again after a section file is saved, added, renamed, deleted or
 * changed outside VS Code, after a document of a section file is closed, and after a section file
 * gains or loses unsaved changes, whenever the outline differs from the one sent before.
 */
declare interface DeckOutlineAction {
    action: "drawSlidesCodeDeckOutline";
    outline: DeckOutline;
}

declare interface DeckOutline {
    /** Raised at each new outline of the deck, so that a plugin keeps the latest one. */
    version: number;
    /** The section file of the receiving editor, relative to the deck folder, with "/". */
    currentFile: string;
    /**
     * The section files on disk in the order of their section numbers, or the multi-page file of
     * the deck as section 1, each with its pages in the order of their tabs, hidden pages included.
     */
    sections: DeckOutlineSection[];
    /**
     * The section files whose documents in VS Code have unsaved changes, relative to the deck folder,
     * in the order of their section numbers, which `sections` holds as they are on disk.
     */
    unsaved: string[];
    /**
     * The section files that the last build found out of the form of the editor, relative to the
     * deck folder, left out when there is none.
     */
    outOfForm?: string[];
    /** The reason why the deck does not read, such as two section files of one number, while `sections` is empty. */
    problem?: string;
}

declare interface DeckOutlineSection {
    /** The file, relative to the deck folder, with "/". */
    file: string;
    number: number;
    name: string;
    /**
     * The first 12 hexadecimal digits of the SHA-1 of the texts of the `<diagram>` elements of the
     * pages as saved, joined by newlines, which changes with any change of a page on disk.
     */
    revision: string;
    /**
     * Each page with the id of its `<diagram>`, which a page without one lacks, its name, and the
     * ids of the pages that its links lead to, left out when there is none.
     */
    pages: { id?: string; name: string; linkedPages?: string[] }[];
}

/**
 * The place of the current page in the saved deck, which `slide-numbers.plugin.js` sends after a
 * new outline and after a switch of pages, for the status bar of VS Code.
 */
declare interface SlidePositionEvent {
    event: "drawSlidesCodeSlidePosition";
    position: SlidePosition;
}

declare interface SlidePosition {
    /** Whether the saved section file of the drawing holds the current page, by its id. */
    saved: boolean;
    hidden: boolean;
    /** The labels that `%slide%` and `%slides%` take on the page, or null on a page that draws the tokens. */
    slide: string | null;
    slides: string | null;
    backup: boolean;
    /** The place of the page among the shown pages of its slide, from 1, or 0 when the page has no number. */
    step: number;
    steps: number;
    /** The section file of the drawing. */
    section: { number: number; name: string } | null;
    /** The section files with unsaved changes, as the outline names them. */
    unsaved: string[];
    /** The reason why the deck does not read, as the outline gives it. */
    problem?: string;
}

/**
 * The choice of the slide number in an export of the current page that the extension asks for,
 * `choose`, before it sends the action `export`, and the end of that export, `end`, after which
 * the editor draws the numbers again. The phase `arm` sets the choice without a dialog, as the
 * command Convert does with `placeholders`, so that the picture of the converted file holds the
 * tokens that its XML holds.
 */
declare type ExportNumbersAction =
    | { action: "drawSlidesCodeExportNumbers"; phase: "choose" | "end" }
    | { action: "drawSlidesCodeExportNumbers"; phase: "arm"; choice: ExportNumbersChoice };

/**
 * The answer of `slide-numbers.plugin.js` to the phase `choose`: what the export draws in place of
 * `%slide%` and `%slides%`, `none` when the current page draws no number, so that no dialog was
 * shown, or null when the user closed the dialog.
 */
declare interface ExportNumbersEvent {
    event: "drawSlidesCodeExportNumbers";
    choice: ExportNumbersChoice | "none" | null;
}

/** What an export draws in place of the tokens: the numbers, the tokens themselves, or no label. */
declare type ExportNumbersChoice = "numbers" | "placeholders" | "nothing";

/**
 * A page of a section file that the Slides list names, by the id of its `<diagram>`, which a page
 * without one lacks, and by its name, which selects the first page of that name when no page has
 * the id.
 */
declare interface SlidePageTarget {
    pageId?: string;
    pageName: string;
}

/**
 * A click of `slide-navigator.plugin.js` on a row of another section file of the deck, after which
 * the extension reveals or opens the editor of that file and selects the page there.
 */
declare type OpenSlideEvent = {
    event: "drawSlidesCodeOpenSlide";
    /** The section file, relative to the deck folder, with "/", as the outline names it. */
    file: string;
} & SlidePageTarget;

/**
 * The request of `slide-navigator.plugin.js` for the saved pages of rows of another section file
 * that show in the Slides list, whose previews it draws from them.
 */
declare interface SectionPagesEvent {
    event: "drawSlidesCodeSectionPages";
    /** The section file, relative to the deck folder, with "/", as the outline names it. */
    file: string;
    pageIds: string[];
}

/**
 * The saved pages of a section file that `slide-navigator.plugin.js` asked for, each with the text
 * of its `<diagram>` in the file, leaving out the ids that the file does not hold.
 */
declare interface SectionPagesAction {
    action: "drawSlidesCodeSectionPages";
    file: string;
    pages: { id: string; diagram: string }[];
}

/**
 * The page that the editor of a section file selects after a click on its row in the Slides list
 * of another section file. `slide-navigator.plugin.js` keeps the selection until the editor has
 * loaded its file.
 */
declare type SelectPageAction = { action: "drawSlidesCodeSelectPage" } & SlidePageTarget;
