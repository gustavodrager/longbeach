import fs from 'node:fs/promises'
import path from 'node:path'

// The logo files are byte copies of the official brand kit (marketing/marca, option E3b).
// This script only places the official symbol on the cream app-icon tile; it never redraws it.
const publicDir = path.resolve(import.meta.dirname, '../frontend/public')
const symbol = await fs.readFile(path.join(publicDir, 'prototype-assets/logo-symbol.svg'), 'utf8')
const small = await fs.readFile(path.join(publicDir, 'prototype-assets/logo-symbol-small.svg'), 'utf8')
const parts = source => [source.match(/viewBox="([^"]+)"/)[1], source.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')]
const cream = '#F5EBDF'
const icon = (size, radius, source = symbol) => {
  const [viewBox, body] = parts(source)
  const offset = (512 - size) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img"><title>Long Beach Arena</title><rect width="512" height="512"${radius ? ` rx="${radius}"` : ''} fill="${cream}"/><svg x="${offset}" y="${offset}" width="${size}" height="${size}" viewBox="${viewBox}">${body}</svg></svg>\n`
}
const files = {
  // On a tile so the dark ball stays visible on a dark browser tab.
  'icons/favicon.svg': icon(448, 112, small),
  'icons/icon.svg': icon(400, 112),
  // Smaller, so the whole ball stays inside the maskable safe circle.
  'icons/icon-maskable.svg': icon(360, 0),
}
await Promise.all(Object.entries(files).map(([name, content]) => fs.writeFile(path.join(publicDir, name), content)))
console.log(`Generated ${Object.keys(files).length} app icons from the official symbol.`)
