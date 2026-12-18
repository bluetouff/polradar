// Compile the native 1.12 templates offline. Provide the HTML emitted by GoAccess
// with --external-assets and the Hogan compiler bundled in the matching sources.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const [, , htmlPath, compilerPath] = process.argv;
const html = readFileSync(htmlPath, 'utf8');
const sandbox = {};
runInNewContext(readFileSync(compilerPath, 'utf8'), sandbox, { timeout: 5000 });
const templates = Object.fromEntries(
  Array.from(
    html.matchAll(
      /<script id="(tpl-[a-z-]+)" type="text\/template">([\s\S]*?)<\/script>/g,
    ),
    ([, id, source]) => {
      // Only constant upstream source is compiled here. Native values keep the
      // upstream templates and rendering logic. Move inline layout to CSS.
      const template = source
        .replaceAll(
          ' style="--tree-depth: {{level}};"',
          ' data-tree-depth="{{level}}"',
        )
        .replaceAll(' style="width: 2%;"', ' width="2%"')
        .replaceAll(' style="width: 3%;"', ' width="3%"')
        .replaceAll(' style="width:{{colWidth}}"', ' width="{{colWidth}}"')
        .replace(
          'class="drag-handle" style="visibility: hidden;"',
          'class="drag-handle initial-drag-handle"',
        )
        .replaceAll('href="javascript:void(0);"', 'href="#"');
      return [
        id,
        {
          sha256: createHash('sha256').update(source).digest('hex'),
          code: sandbox.Hogan.compile(template, { asString: true }),
        },
      ];
    },
  ),
);
if (Object.keys(templates).length !== 13)
  throw Error('Gabarits GoAccess inattendus');
process.stdout.write(JSON.stringify(templates, null, 2) + '\n');
