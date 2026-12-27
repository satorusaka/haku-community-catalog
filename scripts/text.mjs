// Text from authors and submitters, shown on GitHub as plain text: no links, pictures, mentions or closed issues.
const oneLine = text => String(text).replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, 300)

export const plain = text => oneLine(text).replace(/[\\`*_{}[\]()<>#+!|~&-]/g, '\\$&').replace(/@/g, '@\u200b').replace(/:\/\//g, ':\u200b//').replace(/www\./gi, 'www\u200b.')
export const code = text => '`' + oneLine(text).replaceAll('`', '\'') + '`'
