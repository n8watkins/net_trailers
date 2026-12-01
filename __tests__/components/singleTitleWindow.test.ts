/**
 * @jest-environment node
 *
 * The title window (components/modals/Modal.tsx) is mounted once, by the global
 * providers. A page that renders it again stacks a second window on top of the first.
 */

import { glob } from 'glob'
import fs from 'fs'
import path from 'path'

const ROOT = path.resolve(__dirname, '../..')
const IMPORT_RE = /from\s+['"][^'"]*components\/modals\/Modal['"]|from\s+['"]\.\/Modal['"]/

describe('title window', () => {
    it('is imported only by the global providers', () => {
        const files = glob.sync('{app,components,hooks}/**/*.{ts,tsx}', { cwd: ROOT })
        const importers = files
            .filter((file) => IMPORT_RE.test(fs.readFileSync(path.join(ROOT, file), 'utf8')))
            .filter((file) => !file.startsWith('components/modals/'))
            .sort()
        expect(importers).toEqual([])
    })

    it('is rendered by the global providers', () => {
        const source = fs.readFileSync(path.join(ROOT, 'app/providers.tsx'), 'utf8')
        expect(source).toMatch(/import\(['"]\.\.\/components\/modals\/Modal['"]\)/)
        expect(source).toMatch(/<Modal \/>/)
    })
})
