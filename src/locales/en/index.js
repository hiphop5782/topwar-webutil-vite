// One chunk per language: i18n.js loads only the language being shown.
export default import.meta.glob('./*.json', { eager: true, import: 'default' });
