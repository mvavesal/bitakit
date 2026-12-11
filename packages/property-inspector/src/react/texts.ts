// The Inspector's own words (German is the reference, English the same keys). A host passes its own `translate` for the
// labels of its descriptors; keys it does not know fall back to these, and an unknown key shows itself.

export type InspectorSay = (key: string, args?: Record<string, string | number>) => string;

const de: Record<string, string> = {
  'inspector.reset': 'Auf Standard zurücksetzen',
  'inspector.resetValue': '{label} auf Standard zurücksetzen',
  'inspector.clear': '{label} leeren',
  'inspector.origin.default': 'Standard',
  'inspector.origin.value': 'Geändert',
  'inspector.origin.inherited': 'Geerbt',
  'inspector.origin.defaultOf': 'Standardwert: {value}',
  'inspector.readOnly': 'Nur lesbar',
  'inspector.editor.pinned-missing':
    'Der festgelegte Editor „{role}“ ist nicht installiert. Der Wert bleibt erhalten und ist nur lesbar.',
  'inspector.editor.ambiguous':
    'Mehrere Plugins ersetzen den Editor „{role}“. Die App muss einen davon wählen.',
  'inspector.editor.none': 'Für diesen Wert gibt es keinen passenden Editor.',
  'inspector.back': 'Zurück zu {label}',
  'inspector.path': 'Auswahl',
  'inspector.open': '{label} öffnen',
  'inspector.items': '{count} Einträge',
  'inspector.itemsOne': '1 Eintrag',
  'inspector.itemsNone': 'Noch keine Einträge',
  'inspector.add': 'Hinzufügen',
  'inspector.remove': '{label} entfernen',
  'inspector.moveUp': '{label} nach oben',
  'inspector.moveDown': '{label} nach unten',
  'inspector.search': 'Suchen',
  'inspector.noMatch': 'Keine Treffer für „{query}“.',
  'inspector.unnamed': 'Ohne Namen',
  'inspector.missing': 'Dieses Element gibt es nicht mehr.',
  'inspector.loading': 'Wird geladen …',
  'inspector.validating': 'Wird geprüft …',
  'inspector.sectionIssues': '{count} Probleme in diesem Bereich',
  'inspector.sectionIssue': '1 Problem in diesem Bereich',
  'inspector.yes': 'Ja',
  'inspector.no': 'Nein',
  'inspector.none': 'Keine Angabe',
  'inspector.choose': 'Auswählen …',
  'inspector.incompleteNumber': 'Noch keine gültige Zahl – der bisherige Wert bleibt.',
  'inspector.unknownData': 'Weitere gespeicherte Angaben',
  'inspector.unknownDataHelp':
    'Diese Werte gehören zu keiner sichtbaren Eigenschaft, etwa von einem abgeschalteten Plugin. Sie bleiben beim Speichern erhalten.',
  'inspector.issue.required': 'Bitte ausfüllen.',
  'inspector.issue.null': 'Darf nicht leer sein.',
  'inspector.issue.empty':
    'Leerer Text ist nicht erlaubt. Lass das Feld weg oder gib mindestens etwas ein.',
  'inspector.issue.type': 'Falscher Wert für diese Eigenschaft.',
  'inspector.issue.minLength': 'Mindestens {min} Zeichen (jetzt {count}).',
  'inspector.issue.maxLength': 'Höchstens {max} Zeichen (jetzt {count}).',
  'inspector.issue.enum': 'Dieser Wert ist nicht zur Auswahl.',
  'inspector.issue.pattern': 'Das Format passt nicht.',
  'inspector.issue.format.date': 'Bitte als JJJJ-MM-TT angeben.',
  'inspector.issue.format.email': 'Bitte eine E-Mail-Adresse angeben.',
  'inspector.issue.format.url': 'Bitte eine Webadresse mit http:// oder https:// angeben.',
  'inspector.issue.format.color': 'Bitte eine Farbe wie #1a2b3c angeben.',
  'inspector.issue.integer': 'Nur ganze Zahlen.',
  'inspector.issue.minimum': 'Mindestens {min}.',
  'inspector.issue.maximum': 'Höchstens {max}.',
  'inspector.issue.decimal': 'Bitte eine Zahl angeben.',
  'inspector.issue.scale': 'Höchstens {scale} Nachkommastellen.',
  'inspector.issue.minItems': 'Mindestens {min} Einträge.',
  'inspector.issue.maxItems': 'Höchstens {max} Einträge.',
  'inspector.issue.identity': 'Ein Eintrag hat keine eindeutige Kennung.',
  'inspector.issue.unique': 'Dieser Name kommt {count}-mal vor. Namen müssen eindeutig sein.',
  'inspector.issue.ordered': 'Der untere Wert ({lower}) liegt über dem oberen ({upper}).',
  'inspector.issue.validator.missing':
    'Die Prüfung „{validator}“ ist nicht installiert. Speichern ist gesperrt, bis sie wieder verfügbar ist.',
  'inspector.issue.validator.params': 'Die Prüfung „{validator}“ ist falsch eingerichtet.',
  'inspector.issue.validator.failed': 'Die Prüfung „{validator}“ ist fehlgeschlagen.',
  'inspector.issue.valueType.missing':
    'Der Werttyp „{valueType}“ ist nicht installiert. Der Wert bleibt erhalten und ist nur lesbar.',
  'inspector.issue.default.invalid': 'Der Standardwert verletzt die eigenen Regeln.',
  'inspector.note.emptyRemoved': 'Leerer Text wird beim Speichern weggelassen.',
  'inspector.note.rounded': 'Wird beim Speichern auf {to} gerundet.',
};
const en: Record<string, string> = {
  'inspector.reset': 'Reset to default',
  'inspector.resetValue': 'Reset {label} to default',
  'inspector.clear': 'Clear {label}',
  'inspector.origin.default': 'Default',
  'inspector.origin.value': 'Changed',
  'inspector.origin.inherited': 'Inherited',
  'inspector.origin.defaultOf': 'Default value: {value}',
  'inspector.readOnly': 'Read only',
  'inspector.editor.pinned-missing':
    'The required editor “{role}” is not installed. The value is kept and read only.',
  'inspector.editor.ambiguous':
    'Several plugins replace the editor “{role}”. The app has to choose one.',
  'inspector.editor.none': 'There is no editor for this value.',
  'inspector.back': 'Back to {label}',
  'inspector.path': 'Selection',
  'inspector.open': 'Open {label}',
  'inspector.items': '{count} items',
  'inspector.itemsOne': '1 item',
  'inspector.itemsNone': 'No items yet',
  'inspector.add': 'Add',
  'inspector.remove': 'Remove {label}',
  'inspector.moveUp': 'Move {label} up',
  'inspector.moveDown': 'Move {label} down',
  'inspector.search': 'Search',
  'inspector.noMatch': 'Nothing matches “{query}”.',
  'inspector.unnamed': 'Unnamed',
  'inspector.missing': 'This item no longer exists.',
  'inspector.loading': 'Loading …',
  'inspector.validating': 'Checking …',
  'inspector.sectionIssues': '{count} problems in this section',
  'inspector.sectionIssue': '1 problem in this section',
  'inspector.yes': 'Yes',
  'inspector.no': 'No',
  'inspector.none': 'Not set',
  'inspector.choose': 'Choose …',
  'inspector.incompleteNumber': 'Not a valid number yet – the previous value stays.',
  'inspector.unknownData': 'Other stored values',
  'inspector.unknownDataHelp':
    'These values belong to no visible property, for example of a disabled plugin. Saving keeps them.',
  'inspector.issue.required': 'Please fill this in.',
  'inspector.issue.null': 'May not be empty.',
  'inspector.issue.empty': 'Empty text is not allowed. Leave the property out or enter something.',
  'inspector.issue.type': 'Wrong kind of value for this property.',
  'inspector.issue.minLength': 'At least {min} characters (now {count}).',
  'inspector.issue.maxLength': 'At most {max} characters (now {count}).',
  'inspector.issue.enum': 'This value is not one of the choices.',
  'inspector.issue.pattern': 'The format does not match.',
  'inspector.issue.format.date': 'Please use YYYY-MM-DD.',
  'inspector.issue.format.email': 'Please enter an email address.',
  'inspector.issue.format.url': 'Please enter a web address with http:// or https://.',
  'inspector.issue.format.color': 'Please enter a colour like #1a2b3c.',
  'inspector.issue.integer': 'Whole numbers only.',
  'inspector.issue.minimum': 'At least {min}.',
  'inspector.issue.maximum': 'At most {max}.',
  'inspector.issue.decimal': 'Please enter a number.',
  'inspector.issue.scale': 'At most {scale} decimal places.',
  'inspector.issue.minItems': 'At least {min} items.',
  'inspector.issue.maxItems': 'At most {max} items.',
  'inspector.issue.identity': 'An item has no unique identity.',
  'inspector.issue.unique': 'This name occurs {count} times. Names must be unique.',
  'inspector.issue.ordered': 'The lower value ({lower}) is above the upper one ({upper}).',
  'inspector.issue.validator.missing':
    'The check “{validator}” is not installed. Saving stays blocked until it is available again.',
  'inspector.issue.validator.params': 'The check “{validator}” is set up wrongly.',
  'inspector.issue.validator.failed': 'The check “{validator}” failed.',
  'inspector.issue.valueType.missing':
    'The value type “{valueType}” is not installed. The value is kept and read only.',
  'inspector.issue.default.invalid': 'The default value breaks its own rules.',
  'inspector.note.emptyRemoved': 'Empty text is left out when saving.',
  'inspector.note.rounded': 'Will be rounded to {to} when saving.',
};
export const inspectorTexts = { de, en } as const;

const fill = (text: string, args?: Record<string, string | number>) =>
  args
    ? text.replace(/\{(\w+)\}/g, (all, name: string) => (name in args ? String(args[name]) : all))
    : text;
/** The host's words first (a key it returns unchanged counts as unknown), then the Inspector's own, then the key. */
export function inspectorSay(locale: string, host?: InspectorSay): InspectorSay {
  const own = locale.startsWith('en') ? en : de;
  return (key, args) => {
    const hosted = host?.(key, args);
    if (hosted !== undefined && hosted !== key) return hosted;
    const text = own[key] ?? de[key];
    return text === undefined ? key : fill(text, args);
  };
}
